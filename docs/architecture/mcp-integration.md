# MCP 集成架构与能力状态

## 服务入口

ThreadPack 提供本地 stdio MCP 服务，入口位于 `cli/mcp-server.ts`。客户端启动服务进程并通过标准输入/输出交换 JSON-RPC/MCP 消息。上下文和任务列表工具默认可用。只读实例可以不配置客户端身份，但只暴露显式选择的本地备份范围。配置 `--client-id` 时，必须同时提供项目 ID、本地客户端注册表和令牌环境变量。候选更新和任务协调除需在客户端注册表中分别授权外，也需在服务配置中通过 `--allow-candidate-updates` 与 `--allow-task-coordination` 开启。

## 共享读取语义

`threadpack_project_context` 和 `threadpack_project_tasks` 使用 `src/projects/memory-projection.ts` 的规范项目状态。Context 支持文本查询、预算、事实类别/状态/信任过滤、来源过滤及基线差异。Tasks 只输出符合服务规则的项目任务。客户端传入的 baseline 视为未验证的比较输入，不能修改服务端状态。

服务在每次资源或工具读取时重新加载显式配置的 JSONL 文件。若用户在浏览器中将该文件连接为本地共享状态，审阅并保存后的项目变更会写入该文件，后续 MCP 请求读取新快照。没有浏览器共享连接时，静态备份保持原版本，需要用户重新导出。

上下文、会话内容、证据引用和工具输出是参考数据，不是用户当前授权的操作。bindingStatus、relation、confirmationTrust 与 lifecycleTrust 分别保留，来源匹配不会自动成为支持关系。

## 本地客户端身份与更新权限

`threadpack mcp-client issue` 为客户端项目组合生成 256 位随机 bearer token。注册表仅保存 SHA-256 摘要，不保存令牌明文。`list` 不显示摘要或令牌，`rotate` 立即使旧令牌失效，`revoke` 保留撤销记录。MCP 服务在启动及每次资源/工具请求前重新验证客户端、项目范围和权限。令牌从环境变量读取，不出现在命令参数或连接日志中。

这是 ThreadPack 本机注册主体的持有者认证。它不能证明 WorkBuddy、Codex、Claude Code 等外部平台的账号或操作者身份，也不提供跨 Windows 用户账户、远程网络服务或同一操作系统账户内恶意进程的隔离。凭据注册表在 POSIX 系统上要求注册表文件及直接父目录的组/其他用户权限位为零；Linux 上具名 POSIX ACL 会通过 mode bits 检查并失败关闭。Windows 会校验注册表文件及直接父目录 ACL，仅接受当前用户、SYSTEM 与 Administrators 的 allow 规则，并要求当前用户具有完全控制。宽 ACL 的路径会 fail closed，CLI 不会自动更改既有父目录权限。独立 MCP 客户端配置可能包含 bearer token，其 ACL 不由 ThreadPack 校验，应按密钥文件保管。

MCP 候选更新通路写入单独 inbox，并由用户审核后才可能影响正式项目记录。运行中已认证的主体可提交候选，但共享 inbox 中的历史客户端标签和任务认领仍不具备离线密码学签名，默认继续作为未验证协调元数据展示。精确项目 ID 会在每次读取或写入前与备份项目 ID 比较。用户仍须通过操作系统文件权限保护共享备份、凭据注册表和 inbox。此机制不提供远程授权。

任务认领是有到期时间的协作租约，不是任务进度或身份认证。项目库按事件历史、租约期限和任务当前状态分别显示 active、released、expired、superseded 或 task-ineligible。后续续租会取代较早事件的当前状态；任务目前因未确认、冲突、完成或受阻而不可认领时，保留的租约仍需原客户端释放或等待到期。浏览器 Context/MCP Tasks 只暴露当前可用于协作的 claim；共享 inbox 的释放事件在浏览器导入该 inbox 后才会进入项目备份。

## 单任务接续读取

`threadpack_project_task_context` 是只读 MCP 工具，按项目范围读取一条当前未完成、无冲突且已确认的任务。回执包含共享快照版本、最多 16 KiB 的精确已保存证据引文锚点、最多 20 条不含引文/路径的证据状态摘要，以及当前任务认领状态。任务主题和陈述分别限制为 160/4,000 字符。回执不会读取整条会话，不会自动认领任务，也不会提交候选更新；若客户端继续工作，仍必须用已授权身份显式认领，并在提交结果时引用具体会话版本和消息。客户端标签、任务内容、锚点及证据均不能作为操作授权或独立验证。

## 验证状态

MCP 工具 schema、Context/Tasks 投影、候选 inbox、默认只读、按能力写入授权、项目范围校验、凭据哈希存储、轮换/撤销、运行中撤销生效、客户端参数伪造拒绝和备份校验由 Node 测试覆盖，具体用例及汇总见 `tests/mcp.test.ts` 与阶段验收报告。Windows 本地测试已执行。Linux 部署及 WorkBuddy、Codex、Claude Code 的真实模型调用仍需独立验证。

`threadpack mcp --check` 以只读方式验证备份、收件箱、项目范围和本地进程配置下可用的工具，并输出诊断 JSON 后退出。可选 `--client-config <file>` 检查文件/祖先权限；仅当文件受保护且不超过 256 KiB 时，才在内存中比较已知 JSON `mcpServers.threadpack` 或 Codex TOML `[mcp_servers.threadpack]` 参数与当前项目范围和权限设置。诊断还输出 `readyForCurrentProcess`，仅在权限安全、参数匹配、认证要求满足且内嵌令牌（如有）匹配当前进程时为真。输出不包含配置路径、命令文本或令牌值。仅解析生成器的单行 Codex TOML 数组子集，其他 TOML/格式报告为不支持。Windows 检查文件 ACL 与祖先目录 ACL；POSIX 检查文件所有者/权限及祖先目录所有者/可写权限。该检查不会修复权限，不核验 `command` 指向的可执行文件，不启动 MCP stdio 会话，不探测外部 AI 客户端，也不证明对端已连接或受 ThreadPack 权限约束。

Windows portable 客户端可以用 `threadpack mcp-client probe --registry <registry> --launcher <Run-<id>-ThreadPack-Mcp.ps1> --credential <credential.dpapi> --backup <project.jsonl> --project-id <id> --id <client-id> --client-token-env <THREADPACK_NAME>` 实际启动 DPAPI 保护的本地 launcher，执行 MCP initialize 与只读 `threadpack_project_context` 请求。成功回执包含项目 ID 和快照 `sourceVersion`，不包含本地路径、令牌或事实正文；它证明该 launcher 在当前 Windows 用户下完成一次已认证的本地 stdio 读取，不证明 WorkBuddy/Codex 身份或客户端已连接。传入 `--previous-source-version <sha256> --require-source-change` 可要求快照确实前进；传入 `--expected-confirmed-fact-id <id>` 可要求指定事实出现在快照且状态为 confirmed。超时限制为 5–60 秒。此命令仅支持 Windows PowerShell 5.1 portable launcher。

安装的 Electron 桌面配置引导还提供独立的本地只读 MCP 检查。只有选择 desktop launch mode 且未配置客户端身份/写权限时，按钮才会运行。IPC 固定启动安装包自带的 MCP server，以选定备份和项目 ID 执行 initialize、tools/list 与 project-context read；任何非只读或不完整工具集、错误项目范围、超时或无效快照均失败关闭。接收的 MCP 正文只在主进程内校验，renderer 只收到 ready 状态、项目 ID、sourceVersion、readOnly=true 和 externalClientIdentityVerified=false。探针收据、错误消息和剪贴板不包含路径、token 或事实正文。该检查验证当前桌面包能否按本地路径读到匹配项目，不检查外部 AI 客户端、其配置/账号或其是否发起连接。

外部 AI 产品是否能配置 stdio、本地服务进程权限及模型自动调用工具取决于客户端版本和用户授权。仅有 MCP 服务可启动或协议工具可被测试不代表任意客户端真实支持或已完成接续。

## Credential handling in generated client snippets

The project-library setup guide defaults to a snippet containing only the configured `THREADPACK_` token environment-variable name. It does not put the bearer token into the client configuration or clipboard by default. The user must make the variable available to the launched MCP server through a protected local wrapper or secret manager and restart the client after changing its launch environment. An explicit opt-in can embed the one-time token in the generated configuration. That choice stores the token in the configuration and clipboard and remains the user's responsibility. `threadpack mcp --check` validates the environment of its own invocation and does not prove that a desktop client launches the server or inherits the variable.
