# 手动备份快照一致性契约

状态：**已实现；一次生产 Web 构建/类型检查通过，单次 Chromium 定向测试 1/1、两阶段通过；静态与运行证据独审无剩余 blocker**。事实来源为 [project store](../../src/projects/store.ts) 与 [v9 备份格式](../../src/projects/backup-format.ts)，结果和限制见[阶段报告](../release/phase-reports/ultimate-stage7-backup-snapshot-consistency.md)。本增量不新增 UI、CLI、MCP 方法或备份格式版本。

## 快速开始：现有入口与本轮行为

首次使用者先按[项目记忆指南](../usage/project-memory-review.md)保存项目，并使用既有备份入口。若其他页面在备份期间编辑同一项目，导出会重新构建；连续三次尝试都遇到项目变化时，请等编辑结束后再重试。本轮的浏览器业务验证通过真实 store 执行，未验证生产 UI 的按钮流程。

对接方使用既有 `exportProjectBackup(projectId): Promise<Blob>`，只有完成版本检查的 Blob 才会交给调用者。以下为 store 内部集成的最小调用示例，`projectId` 应来自已创建且可用的项目；它不属于浏览器控制台公开接口。这三个调用已在本轮测试的真实 store 流程中依次执行：

```ts
const blob = await exportProjectBackup(projectId);
const preflight = await preflightProjectBackup(blob);
const restored = await restoreProjectBackup(blob, undefined, preflight.sourceChainHash);
```

成功结果是 NDJSON `Blob`，格式仍为 v9，包含原有记录指纹与最终 manifest chain。`preflight` 与 `restore` 是后续独立调用；导出成功本身不等于已恢复或已独立验证记忆陈述。导入项目仍遵守既有 `untrusted-import` 信任处置。

## 最多三次尝试与错误处理

每次 attempt 按以下顺序进行：

1. 执行独立的 `expireProjectMemoryFacts(projectId)` 到期治理，再捕获当前 `ProjectRecord`。
2. 若项目不存在或处于恢复中，抛出 `This project is unavailable.`。
3. 将捕获的项目传入 `backupLines(projectId, project)`，header 使用该项目记录；sessions、facts、updates、claims、trust 与 revision 仍由各自事务/异步读取。
4. 完整消费生成器，通过 `ReadableStream` 与 `Response(...).blob()` 构建私有 Blob；生成器在 `finally` 关闭，流取消也调用 `iterator.return(undefined)`。
5. 无论构建成功或失败，都重新读取项目。项目已消失/恢复中时抛项目不可用；`updatedAt` 变化时丢弃本次 Blob 或构建错误并重试。
6. stamp 稳定时，成功才返回 Blob，构建错误原样抛出。三次都因项目变化失效时，抛出固定错误。

```text
Project changed while creating the backup. Wait for editing to finish and retry.
```

该字符串是 store 抛出的 `Error.message`，不是新的 HTTP 或 MCP 响应。三次上限约束尝试次数；不表示一定成功，也不约束内存峰值。稳定项目下原有完整性错误不会被统一改写为并发错误。

## 审核中间状态也推进项目 stamp

`reviewProjectUpdateProposal()` 补齐两处 `projects` + `updates` 同事务写入：

| 中间变化 | 同事务要求 |
| --- | --- |
| `pending` → `reviewing` | 检查项目存在且未恢复，写 reviewing/history/audit，同时 `touchProject(project, now)`。 |
| 接受事实后写 `acceptedFactId` | 检查项目可用，保留 reviewing/status/time 守卫，写 acceptedFactId，同时 `touchProject(project)`。 |

因此支持的产品写路径推进项目版本后，导出可在最终检查中发现本次捕获已过期。备份里既有 reviewing 规范化、签名/信任校验与共享连接代次规则不变。这不是横跨全部 stores 的单一数据库事务快照，也不为直接恶意改写 IndexedDB 的同用户攻击者提供隔离。

## 定向验证范围与保证边界

唯一一次 Chromium 测试 **1/1 通过，两个顺序阶段均完成**：

| 阶段 | 已执行的实际 store 操作与结果 |
| --- | --- |
| A：事实读取后发生撤销 | 同 context 两个同源页面、真实 IDB/OPFS。页面 A 在 `listProjectMemory()` 已读取事实行、进入引用 revision 原始正文的完整性摘要时暂停；此时 `backupLines()` 尚未读取 updates。页面 B 调用真实 `revokeAcceptedProjectUpdate()`，得到 fact `revoked` / proposal `revoked`。释放原生摘要后，两次 attempt 仅交付一个 12,340 字节的 Blob，记录与 header stamp 匹配撤销后状态。实际 preflight 验证 manifest，再恢复到独立新项目，保留 revoked 配对、记录数量和 `source_matched` 绑定，信任仍为 `untrusted-import`。 |
| B：三次持续编辑 | 在三次 header 摘要各暂停一次，另一页面各调用一次真实 `updateProject()`。三个 stamp 均推进，第三次后得到固定拒绝，调用者没有收到 Blob。 |

门控只暂停并转发原生 WebCrypto 摘要；不伪造 store 返回值、IDB 数据、stamp 或权限。A 的首次原始正文摘要来自 `listProjectMemory()` → `evidenceReader()` → `readEvidenceRevision()`；后续 revision record chain 摘要只计算该记录的元数据，不是此原始正文匹配。调用者只会收到最终通过检查的 Blob，私有构建期间的资源仍可能随备份大小增长。

一致性判断只覆盖最终 stamp 检查观察到的时间，之后仍可发生新的合法编辑。每次入口的到期治理独立进行，`listProjectMemory()` 也保留既有到期治理，不能声称导出全程零写。没有新增 Blob 大小或进程 RSS 上限；最多三次重建可能增加开销。

稳定损坏、项目删除/恢复中、任意崩溃、两处审核中间 stamp 的逐个并发窗口、原生 picker/外部磁盘授权、生产 UI、外部客户端、跨浏览器/OS、完整套件与长期资源占用均不在本轮两个阶段的运行覆盖内。恢复后的 confirmation/lifecycle trust 是 `inactive` / `legacy-unverified`，不能写成本地认证通过。没有 before-fix runtime reproduction；问题来自源码审查。固定 `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` 包不含本轮源码，未重打包。Stage 7 仍 **IN PROGRESS**，产品仍 **INCOMPLETE**。

本次变更说明：记录捕获项目 header、私有完整 Blob、最多三次 stamp 重试、审核中间写入与实际单次验证；定向 store 通过不升级为生产 UI 或整体产品验收通过。
