# 共享连接代次契约

状态：**已实现，单次 Chromium 定向测试 1/1、四阶段通过**。契约来自 [project store](../../src/projects/store.ts)，执行证据与限制见[阶段报告](../release/phase-reports/ultimate-stage7-shared-connection-generation.md)。本增量处理旧异步操作晚完成时对本地共享连接记录的写回，不新增 UI、CLI 或 MCP 方法。

## 连接替换后的预期行为

一个页面正在同步项目，另一个同源页面断开或替换其共享文件时，旧操作不能重新创建已删除的连接记录，也不能把旧收件箱、读取游标或同步标记覆盖到新连接。一次已经开始的文件 `close()` 可能仍提交旧文件字节；连接记录的防护不撤销该文件操作。

最小对照场景：页面 A 的旧同步已调用 close，测试门在转交真实原生 close 前暂停，页面 B 执行 `disconnectSharedProjectBackup(projectId)`，再释放门调用原生 close。A 随后读取到未连接状态时返回：

```json
{"connected":false,"state":"disconnected"}
```

若 B 在此期间改连新的备份，旧同步完成后返回最近数据库读取中的连接投影，而不是承诺返回旧句柄状态。该返回不是跨所有 await 的线性化快照；替换连接的权限也不会由这个状态回退路径重新核验。

## 内部连接身份与懒升级

`shared` 记录新增两个可选内部字段：

| 字段 | 含义与变化时机 |
| --- | --- |
| `connectionId` | 备份连接代次。每次连接备份文件创建新值；断开删除整条 shared 记录。 |
| `inboxConnectionId` | 当前收件箱代次。连接/替换收件箱时，在仍匹配备份代次的事务内创建新值并将 offset 归零。 |

捕获连接的 `sharedProjectConnection()` 使用 `projects` + `shared` 读写事务。对仍存在、可用且未处于恢复中的项目，为旧连接补齐缺失的备份代次；已有 inbox handle 时也补齐 inbox 代次。此懒升级可以写入 shared 记录，不是纯只读查询；它不复活已删除的 shared 记录。代次不进入公共 `SharedProjectBackupStatus`，不替代文件权限、文件锁、认证或证据信任。

## 同步、收件箱连接与导入边界

| store 入口 | 守卫与提交行为 |
| --- | --- |
| `syncSharedProjectBackup(projectId)` | 捕获备份代次；在权限、导出、打开 writable、写入和 close 等异步边界重新读取连接/项目状态。检测到代次变化或项目不可用时，避免继续旧写入，已打开的 writable 尝试 abort。项目版本改变可触发现有有限重试。 |
| close 后的同步标记提交 | 在 `projects` + `shared` 读写事务中比较当前项目可用性、备份代次和导出前 `updatedAt`。仅合并 `syncedAt`、`syncedProjectUpdatedAt` 到事务内读到的当前 shared 记录；不写回旧捕获记录，不覆盖更新后的 inbox handle、代次或 offset。 |
| `connectSharedProjectInbox(projectId, handle)` | 在文件区别/权限异步检查之后，以捕获的备份代次为条件提交新 inbox handle、新 inbox 代次和 offset 0；项目需仍存在且未恢复。随后按现有入口导入。 |
| `reconnectSharedProjectInbox(projectId)` | 权限操作之后重新比较备份与 inbox 两个代次，再进入导入；不把旧授权结果当作替换连接的提交授权。 |
| `importSharedProjectUpdates(projectId)` | 完成文件读取、解析、指纹和精确证据校验后，在最终 `updates`/`claims`/`projects`/`shared`/`memory` 读写事务先比较双代次与项目可用性，再写候选、任务事件和 offset。过期 reviewing 状态恢复也移入这个守卫之后的同一事务。 |

旧收件箱读取遇到连接变化时，导入抛出：

```text
The shared project connection changed. Retry the operation.
```

这是 store 抛出的 Error，不是新的协议响应。该 guarded import 不应先恢复旧 review 或写入候选/claims/cursor，再发现连接过期。入口最先执行的记忆到期治理 `expireProjectMemoryFacts()` 仍独立运行；连接捕获时的懒升级也有自己的事务。因此不能把过期导入拒绝扩大为整个函数绝无任何数据库写入。

## 保证的边界

代次比较约束数据库提交，不为浏览器文件句柄提供锁，也不阻止授权内的其他页面或进程直接写文件。已在途 close 无法撤销；检查与外部 await 之间仍可能发生变化。最近状态只反映一次最近数据库读取，不能宣称跨 await 线性化或每次都重新验证替换句柄权限。

本轮单次测试使用同一 browser context 的两个同源空白页面、测试专用 store bundle、真实 IndexedDB 和 OPFS 文件。四阶段验证旧连接懒升级/断开不复活、新 inbox/游标/候选不被旧同步覆盖、新备份记录/文件字节不被旧完成覆盖，以及旧 inbox 导入在双代次守卫处拒绝。最后一项比较项目/shared/updates/空 claims，未执行非空有效 task claim 事件；入口到期治理不属于该快照范围。

门控包装器转发真实文件方法，只在调用保存的原生 close 前以 Promise 暂停；它不证明已执行中的原生 close 被取消。业务操作通过 source store bundle 调用，没有执行构建 Web UI 按钮、原生 picker 或外部磁盘授权。完整证据和实际边界见[报告](../release/phase-reports/ultimate-stage7-shared-connection-generation.md)。手动 `exportProjectBackup()` 的跨事务快照一致性仍未在此修复，应作为下一独立入口。固定 `fd84296` 候选包不含本轮源码。

本次变更说明：记录可选代次字段、旧记录懒升级、同步标记比较提交和收件箱双代次导入守卫，并关联实际单次定向证据；Stage 7 与整体产品未完成。
