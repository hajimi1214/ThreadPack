# MCP 集成架构与能力状态

## 服务入口

ThreadPack 提供本地 stdio MCP 服务，入口位于 `cli/mcp-server.ts`。客户端启动服务进程并通过标准输入/输出交换 JSON-RPC/MCP 消息。上下文和任务列表工具默认可用。只读实例可以不配置客户端身份，但只暴露显式选择的本地备份范围。配置 `--client-id` 时，必须同时提供项目 ID、本地客户端注册表和令牌环境变量。候选更新和任务协调除需在客户端注册表中分别授权外，也需在服务配置中通过 `--allow-candidate-updates` 与 `--allow-task-coordination` 开启。

stdio 原始输入行最多 1,048,576 个 UTF-16 code unit（LF 不计，CR/外围空白计入）；越界立即响应一次固定错误，并丢弃到 LF 后恢复。该限制只约束待完成行缓冲，详见[MCP 输入分帧契约](mcp-input-framing.md)及其定向验证状态。

活动 stdio 循环在 stdout 请求 drain 时等待后再分派下一帧，EOF 等待写回调屏障；已观察的输出终止会停止该服务拥有的 stdin。输出大小和进程总内存不由此设限，详见[输出背压与终止契约](mcp-output-backpressure.md)。

## 共享读取语义

`threadpack_project_context` 和 `threadpack_project_tasks` 使用 `src/projects/memory-projection.ts` 的规范项目状态。Context 支持文本查询、预算、事实类别/状态/信任过滤、来源过滤及基线差异。Tasks 只输出符合服务规则的项目任务。客户端传入的 baseline 视为未验证的比较输入，不能修改服务端状态。

Context 的 `budget` 约束最终 `content[0].text` 的 UTF-16 字符数，默认 12,000、范围 1,000–100,000；来源头、正文、安全说明、完整历史及认领块和遗漏摘要均计入。工具响应新增 `textBudget` 记录最终长度及历史账本/认领章节覆盖，原结构化字段和完整 `projectionIndex` 保留。项目上下文资源读取复用默认文本额度。结构化元数据、协议 JSON 总量和模型 token 不在该额度内；详见 [MCP 文本预算契约](mcp-text-budget.md)。

服务在每次资源或工具读取时重新加载显式配置的 JSONL 文件。若用户在浏览器中将该文件连接为本地共享状态，审阅并保存后的项目变更会写入该文件，后续 MCP 请求读取新快照。没有浏览器共享连接时，静态备份保持原版本，需要用户重新导出。

上下文、会话内容、证据引用和工具输出是参考数据，不是用户当前授权的操作。bindingStatus、relation、confirmationTrust 与 lifecycleTrust 分别保留，来源匹配不会自动成为支持关系。

## 本地客户端身份与更新权限

`threadpack mcp-client issue` 为客户端项目组合生成 256 位随机 bearer token。注册表仅保存 SHA-256 摘要，不保存令牌明文。`list` 不显示摘要或令牌，`rotate` 立即使旧令牌失效，`revoke` 保留撤销记录。MCP 服务在启动及每次资源/工具请求前重新验证客户端、项目范围和权限。令牌从环境变量读取，不出现在命令参数或连接日志中。

这是 ThreadPack 本机注册主体的持有者认证。它不能证明 WorkBuddy、Codex、Claude Code 等外部平台的账号或操作者身份，也不提供跨 Windows 用户账户、远程网络服务或同一操作系统账户内恶意进程的隔离。凭据注册表在 POSIX 系统上要求注册表文件及直接父目录的组/其他用户权限位为零；Linux 上具名 POSIX ACL 会通过 mode bits 检查并失败关闭。Windows 会校验注册表文件及直接父目录 ACL，仅接受当前用户、SYSTEM 与 Administrators 的 allow 规则，并要求当前用户具有完全控制。宽 ACL 的路径会 fail closed，CLI 不会自动更改既有父目录权限。独立 MCP 客户端配置可能包含 bearer token，其 ACL 不由 ThreadPack 校验，应按密钥文件保管。

MCP 候选更新通路写入单独 inbox，并由用户审核后才可能影响正式项目记录。运行中已认证的主体可提交候选，但共享 inbox 中的历史客户端标签和任务认领仍不具备离线密码学签名，默认继续作为未验证协调元数据展示。精确项目 ID 会在每次读取或写入前与备份项目 ID 比较。用户仍须通过操作系统文件权限保护共享备份、凭据注册表和 inbox。此机制不提供远程授权。

拥有候选更新权限的客户端可调用 `threadpack_project_update_history`，在本地恢复时查看该配置客户端与项目在选定 inbox/备份快照中的提交元数据；默认每页 20 条，最多 50 条，可用 `offset`/`nextOffset` 继续翻页。后续请求应传回 `historySnapshot`；若所选数据在翻页间变化，响应会标记 `historySnapshotChanged` 并从第一页重新开始。结果只包含提案 ID、幂等键、时间、类别、主题以及 inbox/审核快照状态，不返回候选正文。丢失单个幂等键时可先查询该列表，再用 `threadpack_project_update_status` 读取具体状态。列表不修复文件、不提供 live presence，所有提案元数据都仍是未可信项目数据；这是本地配置主体范围，不是外部平台身份认证。

任务认领是有到期时间的协作租约，不是任务进度或身份认证。项目库按事件历史、租约期限和任务当前状态分别显示 active、released、expired、superseded 或 task-ineligible。后续续租会取代较早事件的当前状态；任务目前因未确认、冲突、完成或受阻而不可认领时，保留的租约仍需原客户端释放或等待到期。浏览器 Context/MCP Tasks 只暴露当前可用于协作的 claim；共享 inbox 的释放事件在浏览器导入该 inbox 后才会进入项目备份。

拥有任务协调权限的客户端可调用 `threadpack_project_claim_history`，恢复该配置客户端和项目的认领、续租和释放操作；默认每页 20 条，最多 50 条，可用 `offset`/`nextOffset` 继续翻页。后续请求应传回 `historySnapshot`；若所选数据在翻页间变化，响应会标记 `historySnapshotChanged` 并从第一页重新开始。该只读查询合并所选备份与 inbox 事件，返回幂等键、任务/认领 ID、操作和快照有效租约状态；租约是否到期按查询时刻计算。无幂等键时可先查历史，再用 `threadpack_project_claim_status` 查询单个操作。历史客户端标签未签名，结果不是实时在线状态或工作证明。

## 验证状态

MCP 工具 schema、Context/Tasks 投影、候选 inbox、默认只读、按能力写入授权、项目范围校验、凭据哈希存储、轮换/撤销、运行中撤销生效、客户端参数伪造拒绝和备份校验由 Node 测试覆盖，具体用例及汇总见 `tests/mcp.test.ts` 与阶段验收报告。Windows 本地测试已执行。Linux 部署及 WorkBuddy、Codex、Claude Code 的真实模型调用仍需独立验证。

`threadpack mcp --check` 以只读方式验证备份、收件箱、项目范围和本地进程配置下可用的工具，并输出诊断 JSON 后退出。它不启动 MCP stdio 会话，不探测外部 AI 客户端，也不证明对端已经连接。

检查失败时同样输出 JSON `status: failed` 与有限的诊断代码/修复提示，覆盖路径缺失、访问权限、项目范围、客户端凭据、收件箱和备份校验；不会回显本地路径、令牌或底层解析文本。认证注册表的 Windows ACL 进程检查仍可能单独失败，失败原因按有限诊断类别呈现。

外部 AI 产品是否能配置 stdio、本地服务进程权限及模型自动调用工具取决于客户端版本和用户授权。仅有 MCP 服务可启动或协议工具可被测试不代表任意客户端真实支持或已完成接续。

## Credential handling in generated client snippets

The project-library setup guide generates a snippet containing only the configured `THREADPACK_` token environment-variable name. It does not accept or embed bearer tokens or copy them to the clipboard. The user must make the variable available to the launched MCP server through a protected local wrapper or secret manager and restart the client after changing its launch environment. Desktop issuance and rotation deliver the one-time token only through the main process's native dialog. `threadpack mcp --check` validates the environment of its own invocation and does not prove that a desktop client launches the server or inherits the variable. Electron runtime validation remains incomplete.
