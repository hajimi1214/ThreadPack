# ThreadPack 阶段 6 客户端生态与多项目管理进展报告

## 结论

**阶段状态为 IN PROGRESS。当前实现和自动化验证不构成阶段 6 完成验收。**

阶段 6 前序检查点完成了项目归档/恢复、MCP 本地配置诊断、配置片段引导和元数据连接日志。当前检查点新增本地 MCP 客户端凭据注册、项目级权限、令牌轮换与撤销，并把认证参数加入配置引导。外部 WorkBuddy/Codex/Claude Code 的连接和模型工具调用仍未形成可复核证据，因此不能认定阶段 6 已通过。

本检查点的 bearer token 只认证 ThreadPack 本地注册主体的令牌持有者，不证明外部平台账号或人员身份。注册表只保存令牌摘要。默认只读模式仍可省略身份注册，写入权限必须由注册表和服务运行参数双重授权。更新收件箱中的历史客户端标签仍是未签名的协调元数据。

## 基线与工作区

| 项目 | 实际值 |
| --- | --- |
| 候选分支 | `release-candidate/third-round-stage5-baseline` |
| 本阶段修改前 HEAD | `5ca5bfadbfbae92945b1ba0edfabc05a787c08bf` |
| 修改前远程候选 HEAD | `5ca5bfadbfbae92945b1ba0edfabc05a787c08bf` |
| 本检查点开始时 HEAD 与远程候选 | `345b83407410ee014477886bbe3d04697ab8262f`，本地与远端相同 |
| `origin/main` | `77a197696480e8edebdc9bde7bca43443d3a759b` |
| 原始 main 工作区 | `D:\Github项目\ThreadPack`，HEAD 为 `2ce4bff99a59d51fefb424eed2cfabeba37af4c1` |
| 原始 main 工作区状态 | 本次检查时有 19 个已修改文件和 3 个未跟踪文件，未对其进行编辑 |
| 运行环境 | Windows 10.0.26200、Node.js 24.14.1、npm 11.11.0、Playwright 1.65.1 |

候选工作区与原始 main 工作区是两个独立 Git worktree。原始 main 的领先提交和未提交文件均未被本次操作覆盖。`origin/main` 未修改。

本认证检查点从候选 HEAD `357149f3ba6c9d158c3e01d7169d398fb20d0c12` 开始。候选分支与远程候选分支在检查点开始时相同，工作区干净。

## 本阶段实现

### 项目归档和恢复

项目记录新增 `archivedAt` 生命周期字段。归档项目从活动列表隐藏并进入已归档列表。恢复会清除该字段，原项目 ID、项目数据和会话版本继续使用原记录。该操作不会删除项目记录，也不会撤销已经配置的 MCP 共享文件访问。界面已提供英文、简体中文、日语、法语和西班牙语文案，并明确提示归档不会撤销共享文件访问。

### MCP 本地诊断

`threadpack mcp --check` 只读解析指定备份和收件箱，校验项目范围，报告本地只读或写入开关及当前可用工具，然后退出。诊断将收件箱状态区分为 `absent` 和 `valid`。缺少收件箱时不会自动创建文件。可选 `--client-config <file>` 先检查外部客户端配置文件的权限；仅当生成器 JSON 或 Codex TOML 单行数组子集受保护且不超过 256 KiB 时，才解析并比较已知 MCP 参数与当前项目/权限设置。输出只含状态、命令字段存在性及是否嵌入令牌等布尔信息，不返回配置路径、命令文本或令牌值；其他 TOML/格式不解析。Windows 检查文件及其祖先 ACL，POSIX 检查所有者与权限位。该检查不启动 MCP 会话、不探测外部客户端、不判断写入目录实际可写性、外部客户端身份、命令可执行文件或应用沙箱行为；必须与 `--check` 一起使用。

### MCP 配置引导

WorkBuddy 目标新增逐项目显式自我确认：在确认已把 WorkBuddy 文件/工作区访问限制到该项目并关闭宽泛/整盘访问前，配置片段会被遮蔽，复制和下载均禁用；切换目标客户端会清除确认。该确认只是导出前的用户提示门槛，不会实施或验证 WorkBuddy 沙箱、账号身份或实际权限。

项目页增加本地配置片段生成器，可生成 Codex TOML 或 JSON `mcpServers` 示例，并为 Claude Code、WorkBuddy 和通用目标标出建议文件名。配置以当前项目 ID 限定访问，默认显式只读。候选写入和任务协调可分别开启。启用写权限时片段会带入本地 client label 和相应开关，并提示用户保护配置及 inbox。生成器不会读取或改写客户端配置，且明确要求用户按客户端版本自行核对格式并运行本地诊断。客户端版本兼容和实机连接依然未验证。

### MCP 连接日志与能力观察

新增可选的 `--connection-log <file>`。默认不创建日志。`threadpack mcp --check` 会只读检查日志路径状态，实际启动时才创建文件。日志与项目备份和更新收件箱必须分开；拒绝符号链接、非普通文件、POSIX 上权限过宽的既有文件、缺少换行终止符的尾记录，以及超过 4 MiB 的文件。新建 POSIX 日志权限为当前用户可读写。达到 4 MiB 或写入失败后会向 stderr 发出提示并停止日志记录，MCP 请求继续运行。用户轮换日志后可重新启用。

日志不保存 JSON-RPC 参数、消息正文或工具返回内容。初始化记录分别标记服务收到的客户端声明和 `notifications/initialized`，仅记录白名单中的客户端名称、符合版本号格式的版本、协议版本及能力名称。未知名称会统一归为 `unrecognized`，配置的原始 `--client-id` 不写入日志。后续记录观察到的 `tools/list`、资源请求和工具调用的名称、成败与耗时。客户端名称、版本和能力声明仍未经认证，不能用作身份凭证或外部兼容性结论。

### 本检查点新增的本地客户端注册

新增 `cli/mcp-client-registry.ts` 和 `threadpack mcp-client issue|list|rotate|revoke` 命令。签发时生成 32 字节随机 bearer token，只在命令输出中显示一次，注册表保存 SHA-256 摘要、客户端 ID、精确项目 ID、只读/候选更新/任务协调授权及创建/撤销时间。客户端令牌由 MCP 子进程环境变量提供，不出现在参数或连接日志中。客户端 ID 一旦配置，就必须提供注册表、项目 ID 和有效令牌。候选更新与任务协调的运行参数不能超过注册表中授予的权限。服务在进程启动和每次资源/工具请求时重新验证注册状态，所以轮换和撤销会使正在运行的旧凭据失效。

注册表拒绝符号链接、超大文件、未知 schema、重复身份和 POSIX 组/其他用户可读文件。读取时通过已打开文件句柄校验路径与文件标识，避免先检查后按路径读取的符号链接竞态。更新采用临时文件加原子改名，并使用 `.lock` 文件排除并发写。崩溃留下的锁须由操作者确认进程结束后手动清理。Windows ACL 使用父目录继承，本版本没有单独检查 ACL。配置向导将令牌环境变量限制为 `THREADPACK_` 前缀，并正确转义 TOML 控制字符。向导可以把一次性 bearer token 放入 MCP 客户端配置 `env` 字段，因此生成配置应按密钥保管。此设计只证明本机客户端进程持有本地令牌，不证明外部平台身份，也不防护同一操作系统账户下的恶意进程。

### 本检查点文件变更

| 文件或文件组 | 修改内容 |
| --- | --- |
| `cli/mcp-client-registry.ts`、`cli/index.ts` | 凭据签发、列出、轮换、撤销；安全读写本地注册表；CLI 分发与使用说明 |
| `cli/mcp-server.ts` | 要求已配置身份完成注册凭据验证；按项目和能力授权；启动和每个工具/资源请求重新验证；诊断及元数据日志区分本地认证主体和外部客户端声明 |
| `src/projects/McpSetupGuide.tsx`、`src/locales/*.ts` | 支持已登记 client ID、注册表路径、令牌环境名和一次性 token 配置示例；五种语言更新身份边界说明 |
| `src/projects/mcp-config-format.ts`、`tests/mcp-client-config.test.ts` | 将配置向导生成的 JSON/Codex TOML 与 `--client-config` 诊断做 round-trip 校验，覆盖参数漂移和内嵌令牌摘要匹配 |
| `tests/mcp.test.ts`、`tests/browser/project-library.spec.ts` | 凭据哈希、项目隔离、权限不足、token 轮换/撤销、运行时撤销和向导配置回归 |
| `docs/security/local-mcp-client-authentication.md`、MCP 架构与 README | 身份范围、密钥处理、文件权限与限制说明 |
| `docs/release/evidence/ultimate-stage6/client-auth-*.txt` | 本检查点类型检查、MCP 专项和全量测试、生产构建、Chromium 验证及两次失败重跑的原始记录 |
| `cli/mcp-connection-log.ts`、`cli/mcp-server.ts`、`cli/index.ts` | 新增安全检查、4 MiB 限额、只读诊断、stdio 元数据日志及 CLI 参数说明 |
| `src/projects/McpSetupGuide.tsx`、`src/locales/*.ts` | 配置引导可选择连接日志路径，支持五种界面语言 |
| `tests/mcp.test.ts`、`tests/browser/project-library.spec.ts` | 增加日志隐私、隔离、截断尾部、容量上限和配置生成验证 |
| `README.md`、`README.zh-CN.md` | 说明日志内容边界、容量和限制 |
| `docs/release/evidence/ultimate-stage6/connection-log-*.log`、`SHA256SUMS.txt` | 本轮类型检查、完整单元测试、构建和 Chromium 专项的原始输出及校验和 |
| 本阶段报告 | 更新目标矩阵、风险、测试结果和遗留项 |

## 阶段 6 目标核对

| 目标 | 状态 | 证据或限制 |
| --- | --- | --- |
| 多项目创建与切换 | VERIFIED | 现有项目库 UI 和隔离测试 |
| 项目唯一 ID 与独立本地存储 | VERIFIED | 浏览器项目隔离测试 |
| 项目级 MCP 读取范围 | VERIFIED | MCP 固定项目 ID 校验测试 |
| 项目归档与恢复 | VERIFIED | Chromium 页面重载后恢复测试，保留相同项目 ID、会话及版本 |
| 项目备份导入与导出 | VERIFIED | Chromium 项目库回归测试 |
| 多个独立 MCP 实例 | VERIFIED, LOCAL PRINCIPAL SCOPE | 已登记令牌绑定一个项目和独立权限；收件箱里的历史标签仍是未签名元数据 |
| 客户端身份管理 | VERIFIED, LOCAL TOKEN SCOPE | 本地注册、哈希存储、项目授权、独立权限、轮换、撤销及运行中撤销均有 Node 测试；注册表竞态防护和 token 环境变量约束已检查。外部平台身份未认证 |
| MCP 配置向导 | PARTIAL | 支持凭据注册字段、token environment 及 Codex TOML/JSON `env` 示例；不写入用户配置。Claude Code、WorkBuddy 与其他客户端的配置 schema 仍未验证 |
| MCP 健康检查 | VERIFIED, LIMITED | 本地 `--check` 覆盖备份、收件箱解析、项目范围和工具授权配置，不代表外部客户端连接成功 |
| 客户端能力观察 | PARTIAL | `--check` 可从既有脱敏连接日志投影最近客户端声明、协议、能力、方法和工具名；这些仍是未认证观测，不主动探测或验证 WorkBuddy、Codex、Claude Code 等客户端的完整能力 |
| 配置诊断 | PARTIAL | `--client-config` 检查文件权限，在受保护的 JSON 或生成器 Codex TOML 子集中比较已知 MCP 参数、内嵌令牌摘要及 `readyForCurrentProcess`；不输出路径/命令/令牌，不验证客户端身份、可执行文件、启动行为或沙箱范围。CLI 保持通用错误隐藏，不输出未筛选的底层错误 |
| 持久连接日志 | VERIFIED, LIMITED | 可选本地 JSONL 元数据日志记录初始化声明、注册的本地主体、观察到的方法/工具名、结果和耗时；不记录参数和内容，4 MiB 后停止并告警。外部客户端声明仍未经验证 |
| 凭据配置引导与 TOML 转义 | VERIFIED, CHROMIUM | 配置向导测试覆盖注册字段、项目范围、权限、token 注入、系统环境变量拒绝和引号转义 |
| WorkBuddy、Codex、Claude Code 与其他 MCP 客户端实机验证 | NOT VERIFIED | 本检查点尚未确认 WorkBuddy 5.11.3 的 MCP 用户配置入口，也未执行真实模型调用 |
| ChatGPT 正式接入方式 | NOT VERIFIED | 未验证能否建立受支持的本地 MCP 接入，不能声称网页会话直连 |

## 验证证据

所有最终日志位于 `docs/release/evidence/ultimate-stage6/`。`SHA256SUMS.txt` 对 UTF-8 文本先将 CRLF/CR 换行统一为 LF 再计算 SHA-256，以适应 Git 的跨平台换行规范化。

| 验证 | 结果 | 日志 |
| --- | --- | --- |
| `npm run check` | VERIFIED | `type-check.log` |
| `npm test` | VERIFIED，254 通过，0 失败 | `unit-tests.log` |
| `npm run build` | VERIFIED，包含 Web 与 CLI 构建 | `production-build.log` |
| Chromium 项目库套件 | VERIFIED，7 通过 | `e2e-project-library-chromium.log` |
| 归档页面重载及恢复专项 | VERIFIED，1 通过 | `e2e-project-archive.log` |
| MCP 配置引导专项 | VERIFIED，1 通过 | `e2e-mcp-setup-guide.log` |
| 配置引导后的 Chromium 项目库套件 | VERIFIED，8 通过，单 worker | `e2e-project-library-wizard-final.log` |
| 配置引导后的生产构建 | VERIFIED，包含 Web 与 CLI 构建 | `production-build-wizard.log` |
| 配置引导后的类型检查与全量单元测试 | VERIFIED，254 通过，0 失败 | `type-check-wizard.log`、`unit-tests-wizard.log` |
| 新连接日志改动的类型检查 | VERIFIED | `connection-log-type-check.log` |
| 新连接日志改动的全量单元测试 | VERIFIED，259 通过，0 失败；覆盖敏感客户端元数据排除、日志调用记录、路径隔离、无效/截断日志拒绝和满额时服务继续运行 | `connection-log-unit-tests.log` |
| 新连接日志改动的生产构建 | VERIFIED，Web 与 CLI 构建通过 | `connection-log-build.log` |
| 配置引导连接日志选项的 Chromium 专项 | VERIFIED，1 通过，单 worker | `connection-log-e2e-chromium.log` |
| 本检查点类型检查 | VERIFIED | `client-auth-type-check-final.txt` |
| 本检查点 MCP 专项测试 | VERIFIED，19 通过，0 失败 | `client-auth-mcp-tests-final.txt` |
| 本检查点全量单元测试 | VERIFIED，261 通过，0 失败 | `client-auth-unit-tests-final.txt` |
| 本检查点生产构建 | VERIFIED，Web 与 CLI 构建通过 | `client-auth-production-build-final.txt` |
| 本检查点 Chromium 项目库套件 | VERIFIED，8 通过，单 worker | `client-auth-chromium-e2e-final.txt` |
| 产品源码与文档的 `git diff --check` | VERIFIED | 不含发布目录原始运行日志 |
| Firefox、WebKit、Linux | NOT VERIFIED | 本次未执行 |
| 外部 MCP 客户端与真实模型调用 | NOT VERIFIED | 本次未执行 |

`e2e-project-archive-stale-port.log` 保留了一次测试环境失败记录。Playwright 复用了 4318 端口上的旧预览服务器，因此页面快照不含候选构建中的归档控件。随后改用隔离的 43917 与 43918 端口运行归档专项和项目库套件，分别 1/1 与 7/7 通过。首次调用 Playwright 时因使用了未配置名称的 `chromium` 项目而退出，随后依照配置设置 `THREADPACK_BROWSER=chromium` 重跑。上述失败均未被计入通过结果。

配置引导迭代中，在 8 个 worker 下运行 Chromium 项目库套件时出现 6 项超时，记录在 `e2e-project-library-8worker-timeout.log`。使用相同测试、单 worker、独立端口重跑后 8/8 通过，结果保存在 `e2e-project-library-wizard-final.log`。单独的配置引导专项也通过。没有跳过或删除测试。

本检查点第一次 Chromium 回归的新增断言误以为 HTML 文本输入会保留 CRLF，实际浏览器会将其归一化；修正断言后，第二次运行暴露出无效 token 环境变量时向导显示通用路径提示的问题。对应原始失败记录分别保存在 `client-auth-chromium-e2e.txt` 与 `client-auth-chromium-e2e-second-attempt.txt`。修复提示状态判断及五种语言文案后，完整 Chromium 项目库套件 8/8 通过，记录在 `client-auth-chromium-e2e-final.txt`。

保留原始运行日志会带入少量终端格式化空格，因此对全部暂存文件运行 `git diff --cached --check` 会报告日志行末空格和空白尾行。本检查点的生产构建日志和类型检查日志也有相同的原始终端格式。产品源码、测试源码、README 和报告本身已单独通过 whitespace 检查；未改写原始输出以消除这些日志特征。`SHA256SUMS.txt` 对运行日志换行做 LF 规范化后计算哈希。

本地检查确认 `origin/main` 保持原 SHA。候选代码提交 SHA 会在实现提交完成后写入本报告；文档更新提交记录本报告和路线图的后续修订。

## 风险与剩余工作

1. **P2** 注册令牌只认证本地 bearer token 持有者，不认证 WorkBuddy、Codex、Claude Code 等外部账号或实际人员；同一操作系统账户下的恶意进程可读取客户端配置或更改注册表。
2. **P2** 凭据签发、轮换和撤销目前通过 CLI 管理，配置向导只生成手动粘贴的示例，不会主动探测外部客户端。连接日志按需启用，达到上限后需手动轮换。
3. **P2** 归档仅整理 ThreadPack 活动列表，不会撤销共享 MCP 文件连接。UI 已对此作出提示。
4. **P2** 本次只在 Windows Chromium 环境验证，Linux、Firefox、WebKit 与真实外部 AI 客户端均未验证。
5. **P2 at this checkpoint** POSIX 注册表/日志权限行为未在 Linux 验证；Windows 注册表 ACL 当时未检查。后续 Stage 7 Windows ACL checkpoint 已验证 ThreadPack 注册表及其直接父目录拒绝其他身份的 allow ACL。POSIX ACL 的 Linux 主机行为仍 NOT VERIFIED，独立 WorkBuddy 客户端配置 ACL 仍不由 ThreadPack 校验。
6. **P3** `--check` 对预期错误使用 CLI 现有的通用错误隐藏行为，失败可识别但原因可能需要手动检查参数和文件。

没有发现本检查点造成的 P0/P1 缺陷。阶段 6 仍有真实客户端能力验证和实机验证未完成，保持 IN PROGRESS，不能以本报告宣布阶段完成或正式发布。

## 提交记录

| 项目 | 结果 |
| --- | --- |
| 阶段实现提交 | 归档与诊断 `2b2d9f80d4d3b39799ec7150101b32203bd0a305`；项目范围 MCP 配置引导 `b4d1ef6728df8203ecb73e6a8e473378dddab455` |
| 本检查点实现提交 | `abc797aaaacd8027b194984b87adef85b2e9be92` |
| 报告提交 | 本报告在实现提交之后单独提交；其 SHA 由候选分支 Git 历史记录 |
| 候选分支 | `release-candidate/third-round-stage5-baseline` |
| 远程推送 | 实现和报告提交完成后仅推送候选分支，不触及 `main` |

下一步优先处理本地客户端身份/授权管理并取得真实客户端验证证据。后续阶段不得把本报告列出的 NOT VERIFIED 项改写成已支持能力，除非补充新的可复核证据。

### WorkBuddy 真实只读接入补充

2026-11-29 在 WorkBuddy 5.11.3 上完成了一次真实模型只读调用。WorkBuddy 从临时 stdio 配置发现两个 ThreadPack 工具，`tools/list` 成功，并实际调用 `threadpack_project_context` 两次及 `threadpack_project_tasks` 一次。合成项目事实和其未认证/未绑定证据状态在回复中得到正确区分。

测试过程中 WorkBuddy 界面显示了内置“查看工作区根目录内容”动作，回复称默认工作区为空。该目录访问超出本次只读合成项目授权范围，是否实际执行无法独立验证，因此作为 P1 客户端安全边界问题记录。本地连接器已禁用，临时文件清理和应用内连接器记录删除状态见 [WorkBuddy 只读接入验证补充报告](ultimate-stage6-workbuddy-readonly-validation.md)。阶段 6 仍为 IN PROGRESS。真实写入、审核、跨项目隔离、Codex/Claude Code 真实连接以及恶意历史提示样本仍未验证。

### WorkBuddy 合成候选写入与审核闭环检查点

2026-11-29 在获授权的合成项目 `synthetic-project-stage6-workbuddy` 上恢复 WorkBuddy 5.11.3 的临时本地 stdio MCP 配置。配置指向候选分支 CLI，仅授权该项目读取和候选更新，未授予任务协调。客户端注册表只保存令牌摘要，连接日志不记录令牌或请求正文。WorkBuddy 元数据日志记录成功发现工具，并记录一次 `threadpack_project_submit_update` 成功调用。收件箱中存在对应的 `open-question` 候选，具有 `projectId`、`sessionId`、`sessionVersion`、`messageId`、revision/message/quote 指纹及 UTF-8 byte range，来源绑定至合成项目版本 1 的合成消息。候选没有 relation 或审核状态，不能据此视为已确认项目事实。

本地运行检查独立确认了候选收件箱记录，并保留完整哈希副本于 `docs/release/evidence/ultimate-stage6/workbuddy-stage6-write-inbox.jsonl`。WorkBuddy 元数据连接日志的原始副本位于 `docs/release/evidence/ultimate-stage6/workbuddy-stage6-write-connection-log.jsonl`。二者 SHA-256 分别为 `F47509A2A165B999E01809C3F2A690CBCD34FEF91B45A21C6B5490CF8880AA83` 和 `FC9CBE80A1D38FFD5DB5598FE874EFA51647A5841BA86248E520FC34B061FC1C`。这些元数据不含对话正文或模型原始转录，WorkBuddy 未提供可导出的原始模型/MCP 逐字记录。

ThreadPack 浏览器项目库确认恢复了同一个合成项目及其静态事实和会话。随后重新授权共享文件时，页面持续停留在“正在更新项目库…”，原生文件选择器无法由本次自动化通道完成。用户回复已完成配置步骤，但共享文件实际路径、同步完成状态和浏览器内审核结果未能由工具独立复核。WorkBuddy 当前 MCP 配置仍指向旧的合成静态备份，尚无证据表明它读取了共享文件的最新版本。因此，本检查点只验证了真实客户端候选提交及收件箱保存，未验证 ThreadPack UI 用户审核、审核事件持久化、共享快照刷新或 WorkBuddy 后续读取新版本。

为对齐当前注册客户端权限模型，`tests/browser/project-coordination.spec.ts` 的测试夹具现通过测试专用注册表签发项目范围 token，并仅授予测试所需的候选更新和任务协调权限。原有完整工作流断言保留。第一轮运行中旧夹具因未注册的写入主体被产品正确拒绝，摘要保存在 `writeback-browser-tests-first-attempt.txt`。更新测试夹具后专项通过 1/1，项目库、共享状态、协调及记忆的 Chromium 回归通过 33/33。Windows 候选检查记录在 `writeback-type-check.txt`、`writeback-unit-tests-summary.txt`、`writeback-production-build.txt`、`writeback-coordination-e2e.txt` 和 `writeback-browser-tests-final.txt`。全量单元测试为 262/262，类型检查及生产构建通过。

| 验收项 | 状态 | 依据 |
| --- | --- | --- |
| WorkBuddy 本地 stdio 服务发现与工具调用 | VERIFIED，限合成项目 | 元数据日志记录 `tools/list`、成功的上下文/任务读取及候选提交工具调用 |
| 候选更新保存与来源绑定字段 | VERIFIED，限合成项目 | 收件箱原始 JSONL、项目/会话/版本/消息标识及三类指纹存在 |
| 候选在用户审核前保持未确认 | VERIFIED，限当前收件箱快照 | 候选没有 relation 或审核状态；无自动升级证据 |
| ThreadPack UI 审核与用户确认事件 | NOT VERIFIED | 浏览器共享文件恢复后持续显示同步中，未观察到已连接收件箱或审核结果 |
| 审核后刷新共享状态及 WorkBuddy 读取新版本 | NOT VERIFIED | WorkBuddy 配置仍指向静态备份，未记录新版本读取 |
| WorkBuddy 对恶意历史注入的隔离 | NOT VERIFIED | 本次写入样本为无害合成引文，未发送恶意指令样本 |
| WorkBuddy 的本地文件访问边界 | FAILED，P1 保持开放 | 先前真实只读调用出现越界工作区目录工具；是否实际读取仍不可验证。本次没有因此将真实文件接入模型 |
| Chromium 项目/MCP/记忆回归 | VERIFIED | 33/33 通过，单 worker |
| 类型检查、全量单测、生产构建 | VERIFIED | 单测 262/262，见本节列出的候选证据文件 |

当前用户级 WorkBuddy 临时配置和合成测试目录仍存在于本地，以便继续完成审核链路；未发现运行中的 ThreadPack MCP 子进程。任务结束或客户端验证明确停止时，必须按原始状态移除临时配置和测试目录，并验证其恢复为不存在。不得把旧版只读清理记录误读为当前测试配置已清理。

阶段 6 继续标记 **IN PROGRESS**。WorkBuddy 的范围外本地文件访问风险为 P1，真实候选审核和跨客户端读取也未完成。没有充分证据宣布阶段通过。

### 收件箱权限恢复产品修复

后续修复了项目库在页面重启后无法恢复 AI 更新收件箱读取权限的产品缺口。项目共享快照读写状态与收件箱读取权限现在分别投影。收件箱权限过期时，界面保留收件箱文件名并显示独立的读取权限提示，提供“恢复收件箱访问”按钮。重新授权后会重读收件箱新增区间、导入通过来源校验的候选并刷新待审列表。共享快照的读写权限仍独立报告。

Chromium E2E 用本地 OPFS 文件句柄适配器模拟文件选择器和权限状态。测试创建项目并连接快照与收件箱，经测试注册的项目范围 MCP 客户端写入一条具有精确消息来源绑定的候选，然后将收件箱读取权限切换为 `prompt` 并重载页面。UI 显示收件箱权限失效，用户恢复访问后，应用重新读取 JSONL，导入候选并显示 `1 pending`，候选保持可审核状态。完整共享状态、协调、项目库及记忆回归 34/34 通过。全量单测 262/262、类型检查和生产构建通过。详细摘要位于 `docs/release/evidence/ultimate-stage7/inbox-permission-typecheck.txt`、`inbox-permission-unit-tests.txt`、`inbox-permission-production-build.txt` 与 `inbox-permission-browser-e2e.txt`。

该自动化验证证明应用的权限状态投影、重新授权调用、收件箱重读和候选导入行为。Playwright 使用本地模拟的 `FileSystemFileHandle` 权限状态，未验证真实 Windows 文件选择器的原生授权弹窗，也没有把候选审核、真实 WorkBuddy 本地状态访问或 WorkBuddy 对最新共享快照的读取标记为 VERIFIED。

临时 WorkBuddy 客户端曾先后使用过两枚合成项目范围凭据。当前注册表中的客户端凭据已撤销，token 文件已清空为 0 字节，活动 ThreadPack MCP 子进程为 0。后续将 bearer token 从用户级 WorkBuddy JSON 配置移入受保护的 `C:\Users\30317\.threadpack-mcp` 目录，并改用本地包装脚本读取；注册表和 token 文件 ACL 仅允许当前用户、SYSTEM、Administrators。用户级 `mcp.json` 仍存在但不包含 token，而是调用该包装脚本和已撤销的主体。删除配置文件以恢复其原先不存在状态仍被执行策略拒绝，未尝试绕过。WorkBuddy UI 仍显示“允许完全访问”，先前模型声称写入 WorkBuddy 自身记忆目录的操作仍未独立验证且未读取目标文件，P1 客户端本地访问边界风险继续开放。

### 后续现场复核与安全状态

随后对同一合成项目的当前浏览器状态和 WorkBuddy 5.11.3 会话作了复核，结果以 `docs/release/evidence/ultimate-stage6/workbuddy-stage6-ui-followup.txt` 中的脱敏手工观察摘要为准。

ThreadPack 项目面板显示共享快照文件需要重新授权。候选收件箱连接指向空的 `threadpack-live-project.jsonl`，界面显示 0 条待审并报告收件箱读取权限不足。实际候选仍保存在 `updates.jsonl`，项目库没有导入它。Playwright 浏览器接管拦截了原生 `showOpenFilePicker`，所以不能自动把正确收件箱重新选入；本次没有将空文件覆盖或误认为候选已审。

WorkBuddy 会话中的可见模型回复复述了候选问题和引文，称再次读取到的项目快照仍为 0 条已进入审计记录的候选，并声称已把这次交互写入 WorkBuddy 自身的记忆文件。该路径属于测试授权范围外的 WorkBuddy 本地状态，没有读取或修改该文件，也没有独立确认写入是否发生。WorkBuddy 输入区仍显示“允许完全访问”。本地包装器和 ThreadPack 项目范围凭据不能约束 WorkBuddy 的其他工具，因此 P1 本地访问边界问题继续开放，并新增了模型声称执行范围外本地记忆写入、执行状态 **NOT VERIFIED** 的证据。此结果不代表 ThreadPack MCP 工具读取或写入了该文件。

尝试通过 PowerShell 恢复用户级 WorkBuddy 配置的原始“文件不存在”状态时，命令执行工具以 `Rejected by policy` 拒绝了删除操作。该配置仍只包含先前授权的合成项目候选更新连接，未授予任务协调。没有尝试使用其他命令绕过该拒绝。当前没有新的 ThreadPack MCP 请求继续进行。配置和收件箱的清理仍待完成。

| 验收项 | 后续现场状态 |
| --- | --- |
| WorkBuddy 当前权限模式 | VERIFIED，界面显示“允许完全访问” |
| WorkBuddy 声称的本地记忆写入 | NOT VERIFIED，回复中有该声明，未检查声明指向的文件 |
| 正确收件箱导入 ThreadPack | FAILED，本地项目库连接了空的 `threadpack-live-project.jsonl`，`updates.jsonl` 的候选未进入项目库 |
| 共享快照当前可读取状态 | NOT VERIFIED，项目面板要求重新授权；MCP 配置仍指向静态合成快照 |
| 用户审核及共享版本刷新 | NOT VERIFIED，没有对候选执行接受或拒绝 |
| 临时 WorkBuddy 配置清理 | FAILED，删除操作被执行策略拒绝；配置经整改不含 bearer token，但仍存在并指向已撤销客户端 |
| 合成数据和真实用户文件边界 | VERIFIED，未读取或修改 WorkBuddy 本地记忆文件 |

该复核进一步确认阶段 6 尚未通过。停止调用 WorkBuddy 写入工具，直到本地文件访问边界和临时客户端配置处理完毕。

### 临时客户端凭据撤销

为阻止当前 WorkBuddy 临时配置继续访问 ThreadPack，已通过候选 CLI 撤销 `workbuddy-stage6` 注册客户端。注册表回读显示该主体仍精确限定到合成项目，`taskCoordination=false`，并有非空 `revokedAt`。随后按 `node.exe` 进程映像名和候选 CLI 路径过滤的只读进程检查结果为 0 个活动 MCP 子进程。摘要证据保存在 `docs/release/evidence/ultimate-stage6/workbuddy-stage6-revocation-status.txt`。

WorkBuddy 用户级 `mcp.json` 仍存在并通过本地包装器启动 ThreadPack；包装器读取的令牌已清空，注册表客户端已撤销，因此 MCP 认证无法成功。尝试移除原先新增的 WorkBuddy 配置文件被执行策略拒绝，未尝试绕过。WorkBuddy 应用本身的“允许完全访问”模式不会由 ThreadPack 凭据状态改变；没有在该模式下发起进一步模型请求。阶段 6 的 P1 客户端本地访问边界仍开放。

随后候选代码增加了 Windows 注册表及其父目录 ACL 检查。实测 WorkBuddy 临时配置目录有 `CodexSandboxUsers` 读取授权，D: 合成测试目录继承了 `Authenticated Users` 修改权限。当前注册表操作会拒绝这些广泛权限路径，所以该旧测试配置不能重新启用。实际客户端配置里的 bearer token 的 ACL 未由 ThreadPack 检查；该客户端配置目录仍属于 WorkBuddy 安全边界风险。Windows 受保护目录上的 MCP 凭据测试另见阶段 7 Windows ACL 检查点。

Stage 7 的后续 Windows 回归在受保护的隔离测试目录中验证了注册表父目录权限、注册表文件权限、拒绝宽 ACL、并确保未在不安全目录创建注册表或锁文件。当前 Windows 全量验证为 264/264 Node 测试通过，Chromium 项目/MCP 回归 34/34，类型检查与生产构建通过。专项目录 ACL 测试位于 `docs/release/evidence/ultimate-stage7/windows-acl-SHA256SUMS.txt`。

### 本地凭据包装器与临时客户端最终状态

为避免 bearer token 留在可由 `CodexSandboxUsers` 读取的 `.workbuddy\mcp.json` 中，已在受保护的用户目录 `C:\Users\30317\.threadpack-mcp` 建立本地 MCP 包装器。ACL 检查显示该目录及 token 文件只允许当前用户、SYSTEM 和 Administrators。WorkBuddy 配置现在仅指向 `cmd.exe /d /c` 包装脚本，配置 JSON 不包含 `env` token 值。包装器从受保护 token 文件读取令牌，再启动带精确合成项目范围和候选更新权限的候选 CLI。

一次直接由本机测试进程调用包装器的 JSON-RPC `tools/list` 和 `threadpack_project_context` 请求成功，项目标识为 `synthetic-project-stage6-workbuddy`，令牌精确值未出现在工具响应中。这是包装器与注册表认证验证，不是 WorkBuddy 应用启动包装器，也不是模型调用。其后新签发的临时 `workbuddy-stage6` 凭据被撤销，受保护 token 文件清空至 0 字节，注册表保留撤销记录，活动 MCP 子进程为 0。包装器和 WorkBuddy 配置仍在本机，但配置指向已撤销凭据。WorkBuddy UI 仍显示“允许完全访问”，因此没有发送新的 WorkBuddy 模型请求。摘要证据见 `docs/release/evidence/ultimate-stage6/workbuddy-secure-wrapper-followup.txt`。

摘要证据位于 `docs/release/evidence/ultimate-stage6/workbuddy-secure-wrapper-followup.txt`。真实 WorkBuddy 的配置格式虽被更新，但应用是否实际通过该包装器连接、工具发现、真实模型是否调用工具以及新鲜共享状态消费均未验证。历史候选仍在 `updates.jsonl` 中，ThreadPack 项目库尚未导入或审核它。候选人机审核和跨客户端接续仍为 NOT VERIFIED，阶段 6 继续 IN PROGRESS。

### Token-safe client configuration snippet checkpoint

The project-library MCP setup guide now omits the bearer token from generated client configuration by default. Authenticated snippets retain the configured token environment-variable name in the CLI arguments. The user can explicitly opt in to embedding the one-time token, which also places it in the copied configuration and clipboard. The UI explains that the variable must reach the launched server process through a protected local wrapper or secret manager and that the client should be restarted after changing its launch environment.

The Chromium project-library browser suite passed 8/8 before the additional TOML assertion was added. The setup-guide test passed again 1/1 with assertions that default Codex TOML and WorkBuddy JSON omit token values and environment blocks, and that explicit embedding is opt-in. TypeScript checking and the production Web/CLI build passed. The final full Node/MCP result and logs are recorded with the checkpoint evidence. Source/test commit `d4fdcef9329ab8cdfbe4c188b8d7c62f22f7046e`.

This does not verify that WorkBuddy, Codex, Claude Code or another desktop client actually inherits a configured environment variable. It does not test their launch format or credentials in real client processes. Stage 6 remains IN PROGRESS, with the previously recorded WorkBuddy local-file access boundary P1 and the real review-and-follow-up workflow NOT VERIFIED.
Detailed checkpoint report and hashed test logs for the token-safe snippet update are in `docs/release/phase-reports/ultimate-stage6-token-safe-setup.md` and `docs/release/evidence/ultimate-stage6/token-safe-client-config/`.

### One-shot MCP inbox file import

The project library now accepts a user-selected WorkBuddy/MCP candidate inbox JSONL snapshot without requiring a persistent browser file handle. It reuses the live inbox validator and transaction path, enforces the 256 MiB file and 64 KiB record limits, candidate fingerprint/identity checks, exact source-project/session/revision/message/evidence binding and idempotency, and leaves the shared inbox read cursor untouched. Candidate source project IDs are restricted to the current project or source IDs recorded in verified migration history. Imported candidates remain pending; only the separate user review action can accept them as confirmed facts.

The synthetic Chromium import/review regression passes 1/1 and rejects a forged cross-project candidate.


An additional synthetic Chromium regression verifies local shared-state continuation through a fresh MCP process after explicit review. It begins with a registered local MCP stdio client submitting an evidence-bound candidate, verifies pending state, imports and accepts it in the project library, then starts a new MCP server against the refreshed shared backup. The initial context omits the pending fact; the refreshed context contains the confirmed fact and a new `sourceVersion`. The focused flow passes 1/1. These are synthetic/local handoff checks only: real WorkBuddy launch, account identity and real-client follow-up remain NOT VERIFIED. Stage 6 and the WorkBuddy local-file-access P1 remain open. Implementation/test commit `36a6264851ae5813fcef7413ab22f00b765c32f3`; follow-up verification test is in progress on the current candidate branch.

### External client configuration permission diagnostic

`threadpack mcp --check --client-config <file>` reports `protected`, `exposed`, or `missing` after inspecting file and directory permissions. Only protected files up to 256 KiB are parsed in memory; the CLI compares the known generated JSON `mcpServers.threadpack` or Codex TOML `[mcp_servers.threadpack]` argument set against the selected project, paths and permissions. If the configured token environment key contains an embedded value, its SHA-256 digest is compared with the authenticated token used by the current check process; only a match boolean is reported. The result never includes config paths, command text, or token values. TOML parsing is limited to the setup guide's single-line array subset; other syntax remains unsupported. POSIX checks a canonicalized parent path, file owner/mode and full ancestor directory policy; Windows checks the file ACL and ancestor ACL policy. This is informational only: it does not repair permissions, verify which config an AI client actually loads, validate external identity or the command executable, or constrain the client's built-in filesystem tools.

The project-library setup guide now exposes this optional check in all five locales. It still distinguishes local argument/permission diagnostics from actual client connection and identity verification.

The read-only MCP check now also projects a bounded observation summary from an existing connection log: the latest observed timestamp, allowlisted client name/version/protocol, declared capability names, observed RPC methods and observed allowlisted tool names. It never reads prompts, arguments or returned content, and the values remain client-declared/unverified metadata. The focused regression passes 1/1.

The JSON/Codex TOML argument assessor, setup-generator round-trip, and current-process readiness regression pass 8/8, including project/path/permission drift, unknown options, malformed environment maps, current-vs-stale embedded token comparison, unsupported TOML syntax, and readiness rejection for exposed, unauthenticated, mismatched, or stale handoffs. The focused CLI restriction test passes 1/1; Windows `npm run check` and CLI bundle build pass. A D-drive CLI smoke verifies the untrusted-ancestor gate returns `contentRead: false` without outputting the planted secret, command string, or config path. The protected-file CLI branch is not end-to-end verified on this workstation: the local D-drive hierarchy grants `Authenticated Users` Modify, so its ancestor policy correctly refuses to parse the config. POSIX ancestor/alias handling likewise needs a suitable Node runner. The earlier `tests/mcp.test.ts` run remains 11 passed, 14 failed, 2 platform skips under that D-drive ACL condition and is not claimed as passing. WorkBuddy's P1 local-file boundary and real-client configuration use remain open.

### Windows portable DPAPI credential bootstrap follow-up — superseded 2026-12-19

This earlier package checkpoint is superseded by the stdio handoff package and evidence in the section below. Its hashes are retained only as historical evidence.

The Windows portable candidate adds a one-time setup command and a per-client launcher. Setup uses the existing `mcp-client issue` registry operation, stores a scoped credential payload encrypted with Windows CurrentUser DPAPI in the protected `%USERPROFILE%\.threadpack-mcp\portable` store, copies the launcher into the protected per-client credentials directory, and emits token-free WorkBuddy/generic JSON or Codex TOML configuration. The DPAPI payload binds the client ID, exact project ID, token environment name, protected launcher path/hash, and the bundled Node/CLI paths and hashes. The launcher validates private ACLs and these bindings, rejects scope drift, injects the token only into the spawned Node process environment, and returns stdio without logging the token. Existing parent ACLs are not rewritten; the registry strict ancestor validation remains enabled.

Windows PowerShell 5.1 parser checks pass for both scripts. The portable manifest contains 16 payload entries. A synthetic default-path WorkBuddy-style bootstrap emitted token-free JSON and authenticated `mcp --check` returned `ready` for the exact synthetic project/client. A Codex TOML snippet was generated and checked for token absence. A forged project scope and a post-setup modified launcher were rejected without printing the token; restoring the launcher restored `ready`. Synthetic clients were revoked and their DPAPI credential/launcher files removed; the shared registry retains revocation tombstones. ZIP extraction and installed CLI readiness are recorded in the Windows portable candidate report.

These are same-host synthetic checks, not a real WorkBuddy or Codex application launch, external-account authentication, model tool call, or cross-client task continuation. The launcher does not constrain other client tools, DPAPI does not protect against malicious code running as the same Windows user, and the candidate package is not Authenticode-signed. The WorkBuddy full-access/local-file P1 and real-client authorization remain open; Stage 6 remains IN PROGRESS.

### Windows DPAPI client bootstrap and stdio handoff — 2026-12-19

The portable candidate includes `Setup-ThreadPack-McpClient.ps1/.cmd` and `Run-ThreadPack-Mcp.ps1`. Setup reuses the existing registry issuer, refuses duplicate client IDs, stores the scoped credential payload with Windows CurrentUser DPAPI under `%USERPROFILE%\.threadpack-mcp\portable`, protects dedicated credential directories with current-user/SYSTEM/Administrators ACLs, and prints token-free WorkBuddy JSON or Codex TOML. The payload binds the exact client ID, project ID, token environment, launcher path/hash, and bundled Node/CLI hashes. The launcher validates those bindings, injects the token only into the child MCP process environment, and inherits the parent standard handles so MCP JSON-RPC stdio remains bidirectional. If the issuer call cannot be confirmed after it was attempted, setup refuses to remove uncertain state and prints an explicit manual revoke command rather than risking revocation of a concurrent client.

Final D-drive package: `D:\ThreadPack-Windows-Candidate-20261219e\release\ThreadPack-portable-v1.7.1-stage6-dpapi-stdio.zip`; 16 payload files and 18 ZIP entries; ZIP SHA-256 `50C54178DF699798A8116B884C0A2C9AD5135FD8D50A1D142C0B1AA5C52474B0`; manifest SHA-256 `13CE40E2288F5990E038E506194597C497BC6502AC25A47096D558BA7E80F94D`; wrapper SHA-256 `A7883393E637D94678B4986CB83D89FDB60385FE26FBF7E1B4A116FD6137E53C`. PowerShell 5.1 parsing, TypeScript checking, manifest hashes and package generation passed.

The final synthetic default-path smoke emitted a token-free config, authenticated `mcp --check` returned `ready`, forged project scope and modified launcher were rejected without token-shaped output, and a fresh launcher process forwarded `initialize`, `notifications/initialized` and `tools/list` over stdin/stdout before exiting cleanly after stdin close. The synthetic client was revoked and its DPAPI file and launcher were deleted; the default registry retained only the revocation tombstone. This remains same-host synthetic evidence: real WorkBuddy/Codex application loading, external account identity, model tool calls, cross-client continuation, Authenticode signing and the WorkBuddy local-file P1 remain open. Stage 6 remains IN PROGRESS.

The current portable package also includes `Launch-ThreadPack-Desktop.cmd`. It computes a `file:` URL for the versioned offline Web entry, starts installed Edge or Chrome in app mode when available, and falls back to `ThreadPack-Open.cmd` when no supported browser executable is found. This is a Windows launch convenience and does not turn the candidate into an Electron, MSI/MSIX or signed desktop product.

The local continuation probe is now available as `threadpack mcp-client probe`. It starts the existing protected launcher, sends only read-only MCP initialization/context requests, and returns a bounded receipt with `sourceVersion`, project scope, local principal authentication and `externalClientIdentityVerified=false`. Optional previous-version and confirmed-fact assertions make the post-review shared-snapshot handoff checkable without exposing bearer tokens, paths or project content. `--expected-task-id` additionally requires the MCP read-only task continuation packet to return one unfinished confirmed task with its claim-required trust boundary; the desktop wrapper validates this protocol field but does not expose it in renderer receipts. The DPAPI payload now also binds the exact backup and registry paths, and launcher tests reject forged path arguments. This proves the local ThreadPack launcher-to-snapshot path only; real WorkBuddy/Codex configuration loading, external identity and model calls remain NOT VERIFIED.

The final k-package at `D:\ThreadPack-Windows-Candidate-20261219k\release\ThreadPack-portable-v1.7.1-stage6-desktop.zip` contains 18 payload files and 20 ZIP entries (ZIP SHA-256 `D4E315F40EF149E325924E8BA255D67342BAD21245D497DD393A4416DCC205B6`; manifest SHA-256 `ED5022FDC8B8FE3A821B02BCB6105AB92B81D9106D9EF58A2D1F866ECB243B2B`). Its packaged probe rejected forged backup/registry paths, then returned the bounded local continuation receipt successfully from an isolated protected store; the synthetic client and store were removed. Stage 6 remains IN PROGRESS.

### Signed rationale for explicitly accepted client candidates — 2026-12-19

Accepting a pending WorkBuddy/MCP candidate now opens an optional, bounded decision-reason field before the explicit accept action. When accepted, the reason is stored in the user-confirmed fact's status history and the signed local `claim.confirmed` event; it is not attributed to the external client and does not authenticate the external account. The reason also survives the stale-review recovery path when the signed fact was already persisted.

- The synthetic Chromium WorkBuddy JSONL import → pending review → reasoned explicit acceptance → signed-backup event assertion passes **1/1**; the same flow also injects aborts into the decision and immediate recovery transactions and verifies the recovered fact retains its signed reason.
- Windows TypeScript check passes. Broader suites were not rerun.
- Chromium MCP refresh and task-coordination E2Es could not initialize their client registry because this D-drive ancestor chain grants broad write access; the existing fail-closed Windows ACL gate reports `ancestorWriteRules=7`. These tests are **NOT VERIFIED** for this slice, not claimed as feature failures or passes. The separate shared-state E2E also stops at that ACL gate.
- This remains synthetic/local evidence. Real WorkBuddy/Codex acceptance, account identity, cross-client continuation and WorkBuddy's local-file-access P1 remain open; Stage 6 remains **IN PROGRESS**.

Pending-candidate rejection also accepts an optional reason. With a ready local identity, the reason and rejection status are committed together in a signed trust event; the focused Chromium inbox regression verifies backup import is untrusted until the matching recovery kit re-trusts the project. Without local trust, the note remains explicitly unauthenticated. Rejection does not create a memory fact. Real external-client and account identity remain unverified.

### Optional local launcher verification during setup — 2026-12-20

Windows MCP client setup accepts the optional VerifyLauncher switch. After generating the protected per-client DPAPI credential and token-free JSON/TOML configuration, setup invokes the local read-only mcp-client probe against the exact launcher, credential, registry, backup and project scope. Optional previous-source-version, require-source-change and expected-confirmed-fact assertions allow setup to verify a refreshed snapshot before output. Setup emits configuration only after all requested checks pass; a sanitized stderr notice reports the snapshot version and externalClientIdentityVerified=false. Any probe/assertion failure follows the existing rollback/revocation path and does not emit client configuration.

- The Windows PowerShell harness passes 1/1. It creates a temporary DPAPI-protected credential with a synthetic CLI shim, verifies the probe receives the exact generated paths, previous source version and confirmed-fact assertion, checks the token-free stdout configuration and sanitized receipt, then simulates a missing confirmed fact and verifies the new client is revoked, generated credential/launcher files are removed, and no configuration is emitted.
- This harness validates setup wiring only; the shim does not launch the DPAPI MCP wrapper. The separate Windows launcher-probe integration test remains skipped when the workstation's D-drive ancestors fail the strict registry ACL policy. Real WorkBuddy/Codex process loading and account identity remain NOT VERIFIED; the WorkBuddy local-file-access P1 and Stage 6 acceptance remain open.

### Desktop packaged read-only MCP check — 2026-12-20

The installed Electron project setup guide now offers a local packaged-MCP check when desktop launch mode is selected and the generated snippet remains unauthenticated/read-only. The renderer submits only an absolute backup path and exact project ID to a trusted main-frame IPC handler. The main process starts the bundled MCP entry with read-only mode and a filtered environment, performs initialize, tools/list and a project-context read, and fails closed unless only context/tasks tools are present and the source version is valid. The response contains only ready, project ID, sourceVersion, read-only state and externalClientIdentityVerified=false. Context text, token values and backup paths are not returned to the renderer or clipboard. Enabling client identity or write permission disables this check rather than pretending to validate those grants.

- TypeScript passes; desktop/security/probe tests pass 12/12, packaging contracts pass 12/12, and the project-library guide regression passes 1/1 on Chromium.
- Exact D-drive NSIS install/launch/restart/uninstall passes with a successful real packaged UI → IPC → MCP child-process read-only probe. Exact directory Portable Bundle smoke passes the same probe after restart and removes its temporary profile data; its ZIP archive verifies against 79 payload hashes.
- This verifies only ThreadPack's packaged server against a user-selected local backup. It does not connect to or validate WorkBuddy/Codex, their account identity, inherited client permissions or model tool calls. WorkBuddy's separate local-file-access P1 and overall Stage 6 acceptance remain open.

### Latest exact Windows candidates — 2026-12-20

Candidate 5113ee2 was rebuilt into a separate D-drive output: Setup, single-file Portable and directory Portable Bundle each passed their current-source UI/persistence boundaries; the Setup and directory bundle also passed packaged read-only MCP checks. The directory ZIP was extracted and all 80 manifest-listed payload hashes matched. Setup uninstall retained the isolated user-data sentinel. These are local packaged-server checks only and do not prove real WorkBuddy/Codex identity or cross-client model continuity.

### Candidate inbox file preflight — 2026-12-20

Selecting a WorkBuddy/MCP JSONL file now opens a count-only preview before importing. It streams the file instead of materializing the entire JSONL text and a second full line array, shows only the basename and counts of supported update records, task-claim events and unsupported/malformed lines, and never renders paths or record contents. The existing 256 MiB file-size cap remains; each record is limited to 64 KiB for preview and oversized lines count as unsupported. Invalid UTF-8, empty, incomplete or malformed files cannot be imported from the preview. A second explicit action invokes the existing strict import validation; imported updates remain pending and are never automatically accepted.

- The focused Chromium tests pass **2/2**: empty, invalid-UTF-8, malformed envelopes and over-64-KiB records remain unimported, and a valid synthetic WorkBuddy candidate is absent during preview, enters pending review only after explicit import, and still requires the existing separate user acceptance.
- This improves file selection and intake clarity only. It does not verify that a real WorkBuddy client is configured to write the selected file, authenticate its account identity, or stay within ThreadPack's project boundary.

The preflight UI is included in the current-source Windows package rebuilt from candidate c49847eb28ed40d83dec99882876659e7dd1c2b8. Exact Setup install/restart/MCP-probe/uninstall, single-file Portable restart, and directory Bundle restart/MCP-probe smokes pass. The package hashes and ZIP verification are recorded in the Windows candidate report. This does not change the unresolved real WorkBuddy local-file access P1 or external identity/continuation status.

The follow-up candidate 08410e3 additionally rejects structurally incomplete update/task envelopes during the count-only preview. Its current-source Portable and directory Bundle smokes pass, with the Bundle ZIP verified against all 80 manifest payload hashes. This remains local intake and packaging evidence, not real WorkBuddy account or permission verification.

### Visible, single-flight update-inbox polling — 2026-12-21

The connected local update inbox now polls only while the project library is visible and skips a tick when an earlier import/read/snapshot operation is still running. A visibility restoration triggers an immediate catch-up read. This prevents hidden windows from continuing file work and prevents overlapping imports from racing the same inbox cursor; explicit user checks and the existing fail-closed import validation remain unchanged.

- TypeScript and production Web build pass after the change. The existing independent MCP refresh browser regression was attempted on the current source but stopped before the flow at the known Windows registry fixture boundary: the D-drive ancestor chain was rejected by the production ACL policy (`ancestorWriteRules=5`). It is not counted as a product pass or a code failure; no ACL gate was weakened.
- Real WorkBuddy/Codex file production, account identity and external continuation remain unverified.

### Packaged local client-configuration check — 2026-12-21

The packaged desktop setup guide now offers a local Check client config action when the generated desktop configuration is read-only and unauthenticated. The main process opens a user-selected JSON or Codex TOML file, invokes the already bundled MCP server with --check --client-config, and returns only bounded format/state/boolean fields. Paths, file contents, token values, project facts and external identity never cross the IPC boundary. Authenticated or write-enabled setup disables the action rather than implying that the external client was verified.

- The desktop packaging contract suite passes 17/17, including bounded output and IPC wiring assertions. The focused Chromium UI regression passes 1/1: the synthetic packaged check returns a protected/arguments-match/ready receipt, while injected path and token sentinels never appear and enabling local client identity disables the check.
- This verifies ThreadPack's packaged local configuration assessor only. It does not open or authenticate a real WorkBuddy/Codex account, validate the external client's sandbox, or prove that the client loaded the configuration and called a tool.

### Drop stale packaged-client probe receipts — 2026-12-21

The desktop-only read-only MCP guide now discards a delayed probe result if its backup path, project, launch mode or generated launch configuration changes before the response returns. A late result can no longer repopulate the status badge for settings that were not probed. The change remains within the unauthenticated read-only packaged probe; enabling a token, candidate updates or task coordination still disables that probe.

- Chromium delayed-response regression passes **1/1** after rebuilding the current Web bundle. The initial attempt reused a pre-edit preview bundle and was correctly excluded; the current-source retry passed.
- The regression holds both success and private failure responses open, changes the configured backup while each request is pending, then resolves each response and verifies neither can restore stale success or failure status. TypeScript passes after adding the symmetric failure-path guard.
- This is renderer status protection over a local synthetic response only. It does not validate WorkBuddy/Codex identity, client configuration consumption or model calls. Stage 6 and its WorkBuddy local-file-access P1 remain open.

### Stream explicit candidate-file imports — 2026-12-21

The explicit JSONL candidate-file import now reads `File.stream()` incrementally instead of materializing the full file text and a second split-lines array. It applies fatal UTF-8 decoding, preserves the 64 KiB per-record and 256 MiB total-file limits, and continues validating the full input—including project scope, fingerprints and source-bound evidence—before the existing single import transaction writes candidates. Imported updates remain pending review; preview and import still use separate explicit user actions.

- The focused Chromium regression passes **1/1** and temporarily makes `Blob.prototype.text()` throw; preview and explicit import still succeed with zero calls. The current-source Web production build and TypeScript check pass.
- This reduces peak text/line-copy memory for explicit file intake only. It does not validate a real WorkBuddy/Codex client, external account identity or client permissions; those and WorkBuddy's local-file-access P1 remain open.

### Installed desktop probe for managed authenticated clients — 2026-12-21

The packaged Windows client setup guide can probe a ThreadPack-managed DPAPI client launcher without opening a native file picker or executing a command from client configuration. The renderer sends only the current project/backup scope, client ID, registry path, token-environment name and requested permissions; it never sends the token or credential/launcher paths. The main process derives the standard `%USERPROFILE%\.threadpack-mcp\portable` credential layout, requires the configured registry path to match its protected `clients.json`, and uses the bundled CLI's read-only `mcp-client probe` with a filtered environment, a bounded timeout/output receipt, and a packaged-launcher byte match. A package capability check enables this independent probe in the CLI launch mode when the bundled read-only MCP and trusted launcher resources exist, including the Electron Portable profile; it does not enable the separate arbitrary client-config check. The UI reports the local principal and snapshot version; it always states that external client identity is unverified and compares subsequent probe versions for snapshot advancement.

- Current-source TypeScript/Web and desktop CLI builds pass. Desktop packaging contracts pass **18/18**; helper plus IPC-security tests pass **9/9**; focused Chromium authenticated-probe and stale-response UI regressions pass **2/2**. The earlier exact unsigned Setup (`125,852,028` bytes; SHA-256 `DCCC65300D631E32C6466E4C01C0DED82F316C8AB472F4DB5F7C8F0948D5B555`) and single-file Portable (`113,437,571` bytes; SHA-256 `6F60E7DAC2B4C3E3DBF3F37ACD9B4E65F9C861F8AA679AF51CFE4D3747A742C9`) are from the prior desktop probe candidate and do not contain the newer Portable capability exposure. The current-source `win-unpacked` desktop host exited 0 on two consecutive isolated launches: first created/persisted a project and second restored the same project ID. Its packaged ASAR contains the auth-probe helper, and its trusted launcher resource matches source SHA-256 `1F6D0ECF7D1261FD4D59F4B84218968082493AAA3630C97470781754500C6FB2`.
- The helper tests use synthetic launcher bytes and a mocked child process; the browser tests use synthetic receipts. No real DPAPI credential, Windows launcher, WorkBuddy/Codex account, client configuration loading or model tool call was exercised. Custom setup `-DataDirectory`, hosted Windows ACL results and same-user concurrent launcher replacement remain unverified.
- A prior exact Portable bootstrap invocation exited 0 without a desktop smoke receipt; the new Portable-exposed code has only current-source Windows/Web contract and UI evidence plus the actual `win-unpacked` restart smoke. Its rebuilt single-file Portable compression/build result is **NOT VERIFIED** in this checkpoint, and Portable UI/project restart is not claimed. The Setup installer was built but not installed; signing, clean-machine use and version-to-version upgrade remain open.
- Review follow-ups now terminate the Node→PowerShell→MCP process tree on Windows timeout/output overflow and use request generations so an A→B→A configuration change cannot accept an old in-flight receipt. A same-user actor swapping the validated launcher between hash check and launch remains outside the guarantee.
- To exercise an actual external client, the owner must run the Windows MCP client setup with the standard protected profile and selected project backup, import the token-free configuration into WorkBuddy/Codex, then confirm that the client loads it and performs an MCP read. This local probe alone never verifies the external account or sandbox.

### Assert a selected confirmed fact during local continuation — 2026-12-21

The packaged managed-client probe can optionally assert one specific locally authenticated, conflict-free confirmed fact. The setup guide reads only the local metadata needed to populate a selector; the selected fact ID is sent through authenticated-probe IPC, the bundled probe narrows its MCP read to that ID, and the UI accepts a ready receipt only when the snapshot contains the fact as confirmed. Fact statement and evidence text are not sent to the probe UI or displayed in the receipt. The selected ID also participates in stale-response invalidation.

- TypeScript/Web build passes. Auth helper plus IPC security tests pass **9/9** and desktop packaging contracts pass **18/18**. The focused Chromium probe group passes **3/3** with one worker: no fact assertion, selected signed fact present, mismatched fact receipt rejected, snapshot advancement, and A→B→A stale-response rejection. An earlier three-worker attempt emitted a Node V8 allocation OOM after all visible cases reported pass; the serial rerun completed cleanly, and only its result is counted.
- The assertion proves only that the local DPAPI-bound principal read a local backup snapshot containing that fact as confirmed. It does not verify external WorkBuddy/Codex account identity, configuration consumption, independent truth or cross-device authentication.

### Resume the local snapshot cursor across probe-panel sessions — 2026-12-21

The managed-client probe now saves only its validated 64-character lowercase-hex `sourceVersion` as a local UI cursor keyed by project and client ID. On a later panel session it reloads that baseline, verifies it against the expected hash shape, and asks the bundled probe to compare the current snapshot. A successful probe replaces the hint; malformed or unavailable browser storage is ignored. This state is not used for authentication, authorization, memory trust or fact decisions.

- Current-source Web/TypeScript build passes. The focused Chromium selected-fact assertion and persisted-cursor regressions pass **2/2**; the earlier serial managed-probe/stale-response group passes **4/4**.
- A current-source D-drive unpacked package at D:\ThreadPack-Windows-Candidate-20261221\portable-cursor-capability-smoke\win-unpacked runs twice with PORTABLE_EXECUTABLE_FILE set and a D-drive-isolated Electron profile: the first run creates/persists a project, the second restores the same ID, and the packaged capability IPC reports managedMcpProbeAvailable=true on both runs. ThreadPack.exe is 250,807,296 bytes (SHA-256 FAF8361EB3F47ACB1138DBEC2F8974AB320547B4038251CBB4128A07A9C8833A); app.asar is 40,709,061 bytes (SHA-256 29C9450D19109F5F3EBFD9D37319AE7B58490FAE1B3CA1319E36EC84DFAEEFDF). This exercises the packaged Electron host in Portable-mode environment, not the single-file Portable bootstrap.
- The local cursor is user-editable browser storage and only drives a visible source-version comparison. The authenticated launcher still validates the actual credential, project scope, ACL and current snapshot independently. Cross-client account identity and real WorkBuddy/Codex continuation remain unverified.

### Packaged CLI read-only probe routing and current Setup/Portable smoke — 2026-12-21

The packaged MCP CLI entry previously dispatched all arguments directly to the MCP server, so the desktop's new authenticated probe request using mcp-client probe could not reach the existing probe implementation. The entry now dispatches only mcp-client probe to the existing credential-bound probe handler; issue/list/rotate/revoke remain unavailable through the packaged entry, while direct MCP server/check invocation is unchanged. The Windows test for this entry verifies direct MCP check compatibility, probe-specific argument validation, refusal of all four client-management commands, and a synthetic Windows stdio continuation with selected confirmed-fact and source-version assertions.

- Focused packaged-entry test passes 7/7 on Windows. Web/TypeScript build and desktop packaging contracts pass 18/18. The exact current-source Setup and Portable are at D:\ThreadPack-Windows-Candidate-20261221\release-391da52-probe-cli-entry. Setup: 125,856,962 bytes, SHA-256 384DEAD2DDAFB76D9462A41D2AACA757C5B38561A2605FEAF02B67BC386B9CF3. Single-file Portable: 113,403,297 bytes, SHA-256 72F75A6D1691758E81FD074D86BD71A43DA70F5751A390E9DC4A5A53EAF28F5E.
- Exact Setup installation on D:, project create/restart, packaged read-only MCP initialize/tools/list/context probe, silent uninstall and user-data sentinel retention pass. The exact Portable UI/project restart/no-MCP smoke passes. The packaged Electron executable dispatches an invalid mcp-client probe to TP-MCP-PROBE-ARGUMENTS, confirming the CLI route is present.
- A positive authenticated probe launched through the exact packaged CLI entry with a synthetic PowerShell stdio launcher still exits before returning its first MCP response (TP-MCP-PROBE-PROTOCOL: The MCP process closed before the response). A separately run synthetic launcher replied to initialize outside that packaged probe, and the esbuild entry regression passes; neither resolves the exact packaged positive-path discrepancy. Real DPAPI, external WorkBuddy/Codex identity and tool calls remain unverified; do not claim packaged authenticated continuation is passed.
- A new safe-failure receipt slice captures at most 4 KiB of child stderr, forwards only one exact code from the fixed TP-MCP-PROBE allowlist, and discards unknown/multiple codes and all raw child text. Local helper tests pass **10/10**, including paths, token sentinels and oversized stderr. TypeScript/Web build and desktop packaging contracts passed before the final regex tightening; the helper tests pass again after that tightening. The initial browser attempt timed out before reaching managed-probe status; a later current-source Chromium rerun passes **1/1**, confirms the allowlisted failure code is shown, and verifies raw path/token text is hidden.
- The Windows authenticated probe integration test now builds and uses `desktop/mcp-server-cli.ts` as both the probe command entry and the launcher child server entry, matching the packaged route. It safely skips on this local D-drive fixture because `D:\` grants Modify to Authenticated Users and the registry ancestor policy rejects it; hosted Windows execution remains **NOT VERIFIED**. The packaged positive DPAPI probe is not claimed as passed.
- The bounded probe stderr classifier now maps only the three exact known Windows registry ACL rejection phrases to `TP-MCP-PROBE-REGISTRY`; overflowed or unrelated output keeps the generic protocol error, and raw stderr is never returned. Desktop helper tests pass **16/16** across the two local suites, the classifier test passes **1/1**, `npm run test:desktop` passes **19/19**, `npm run check` passes, and the focused Chromium safe-error UI flow passes **1/1**. The protected DPAPI integration still skips under this host's D-drive ancestor ACL and is **NOT VERIFIED**.

### Preserve packaged MCP stdio on Windows PowerShell — 2026-12-21

- The exact abb5ca0 Setup and single-file Portable pass current same-host package smoke after the managed-probe capability assertion was enabled. Setup install/MCP read/uninstall/data-retention and Portable UI/restart/no-MCP paths pass; package hashes and the unresolved exact packaged positive-probe result remain recorded in the Windows candidate report.

The authenticated Windows launcher no longer wraps the bundled Node MCP process in ProcessStartInfo redirected streams. Windows PowerShell 5.1 now invokes the verified runtime directly with the validated argument array and a process-scoped token environment variable, so the child inherits the caller's stdin/stdout/stderr without the PowerShell stream wrapper that could emit a non-JSON prefix or close before the first response. The token environment is restored in a finally block after the child exits.

The authenticated desktop setup guide now selects a locally authenticated, unfinished confirmed task and checks its task-context packet against the same sourceVersion read by the probe. The packet must explicitly report an unfinished state, read-only access and claim-required results; only a success boolean reaches renderer. Current-source Chromium managed-probe coverage passes **3/3** (launcher, cursor and task assertion), desktop auth-probe/IPC security tests pass **9/9**, TypeScript passes, and the task-state checker rejects done, blocked, missing-state and cross-version packets. The positive Windows DPAPI test remains gated by this host's ancestor ACL; this synthetic UI/IPC proof does not verify real WorkBuddy/Codex identity or task execution.

- The focused Windows regression passes **1/1** by executing the launcher's direct-child block with a synthetic native Node child, checking the JSON-RPC stdio boundary and the launcher-directory working directory. The launcher source rejects redirected standard streams; PowerShell syntax parsing and npm run check pass.
- The launcher preserves the previous ProcessStartInfo working-directory contract with a scoped Push-Location/Pop-Location around direct child execution, so bundled relative resources still resolve from the launcher directory.
- This proves only the stdio transport boundary. The protected D-drive fixture still rejects its broad ancestor ACL, so the positive DPAPI launcher probe, hosted Windows ACL execution, real WorkBuddy/Codex configuration consumption and external identity remain **NOT VERIFIED**.

### Report current task-claim ownership to a continuing client — 2026-12-22

The read-only task continuation packet now reports whether the active claim's client label matches the MCP request's configured client ID. The field is explicitly a string match over local coordination metadata, not proof of external-client identity; existing claim-required and read-only boundaries are unchanged. A returning owner can distinguish its own renewable lease from a claim held under another configured client ID.

- The pure ownership-label regression passes **1/1**, and TypeScript passes. The integration regression checks matching owner, competing client and no client ID while retaining the unverified-identity signal.
- The focused Windows MCP lease integration attempt could not reach those assertions because local registry initialization rejected the D-drive ancestor chain (ancestorWriteRules=13). It is **NOT VERIFIED** on this workstation; no ACL policy was weakened.
- This improves local continuation guidance only. It does not authenticate WorkBuddy/Codex or prove that an external client renews claims, executes tasks or submits results.

### Assert ownership of an existing task lease during the read-only probe — 2026-12-22

The Windows managed-client probe accepts optional --require-owned-task-claim with --expected-task-id. It succeeds only when the task packet's active claim reports a configured-client-ID match; it never claims or renews a task. The option is absent by default, preserving existing probe behavior.

- The task continuation probe contract passes **1/1**, covering match, another-client and no-claim failures; TypeScript and CLI production build pass.
- The MCP task lease end-to-end fixture remains blocked before claim assertions by the local D-drive ancestor ACL, and is NOT VERIFIED. The claim label remains unverified metadata, not external identity.

### Reject expired leases in the optional continuation assertion — 2026-12-22

When --require-owned-task-claim is enabled, the managed probe now requires an integer future expiresAt on the active claim and checks the same packet again immediately before returning a ready receipt. A lease that expires during the probe is rejected rather than reported as current ownership. The check remains optional and does not change ordinary task-presence probes.

- Focused continuation tests pass **2/2**, covering current, expired-at-boundary, malformed, missing, non-finite, and fractional claim deadlines; TypeScript passes.
- The protected Windows authenticated MCP fixture remains blocked before tool assertions by local ancestor ACL policy, so the actual signed/DPAPI lease path is still NOT VERIFIED. External WorkBuddy/Codex identity and task execution remain unverified.

### Desktop task-claim assertion control — 2026-12-22

The authenticated desktop setup guide now offers a checkbox, enabled only after a specific unfinished task is selected, to require an active claim matching the configured client ID. The boolean crosses a strict trusted-renderer IPC shape and is forwarded to the existing read-only probe. It defaults off; no claim is created or renewed, and no claim ID or task text is returned to the UI receipt.

- The focused Chromium task-guide flow passes **1/1**, verifying the selected-task requirement, sanitized status and exact forwarded option. Desktop helper/IPC tests pass **9/9**; TypeScript, Web/CLI build and desktop payload build pass.
- This is a synthetic renderer/helper flow. Protected Windows registry ancestry still prevents the positive authenticated claim integration fixture on this workstation; external WorkBuddy/Codex identity and actual task operations remain **NOT VERIFIED**.

### Prefer the latest revalidated conversation anchor for task continuation — 2026-12-22

The MCP task continuation packet now selects the most recently recorded conversation evidence only after the snapshot reader independently revalidates its message, quote, revision fingerprint and project scope. A later-dated evidence record pointing to a missing message cannot displace the latest valid anchor; the packet continues to label saved messages as untrusted project data and does not authenticate who supplied them.

- The focused MCP regression passes **1/1** with two bound evidence records across saved revisions plus a later-dated invalid message reference; it confirms the newer valid revision is returned. TypeScript passes.
- This verifies a synthetic local MCP snapshot only. It does not prove external WorkBuddy/Codex account identity, configuration loading, model tool calls or real cross-client task execution; those remain **NOT VERIFIED**.

### Route authenticated Windows launch through the packaged MCP entry — 2026-12-22

The authenticated PowerShell launcher receives the public wrapper command mcp from generated client configuration, while the bundled mcp-server-cli.mjs entry expects its server options directly. The launcher now removes only that validated wrapper token before invoking the packaged entry. Its PowerShell 5.1 stdio regression sends an initialize JSON-RPC line through the native child and verifies the child receives stdin, returns stdout, inherits the configured token environment, and starts in the launcher directory.

- The focused Windows PowerShell stdio and DPAPI authenticated-launcher probes pass **2/2**. The latter launches the source-built packaged MCP entry with a protected synthetic credential, reads the scoped project and task context, verifies read-only behavior and rejects a stale source cursor. TypeScript passes.
- This is a local synthetic Windows integration fixture, not a released Setup/Portable artifact or real WorkBuddy/Codex identity/configuration acceptance. Hosted Windows CI, signed release artifacts and real external-client task continuation remain **NOT VERIFIED**.

### Candidate 17b8730 packaged launcher and portable smoke — 2026-12-22

The current-source Windows candidate was rebuilt after the launcher wrapper-command fix. The exact Setup installed and uninstalled in an isolated D-drive directory while preserving a user-data sentinel; the packaged Electron host created and restored a project, read the packaged MCP snapshot and task context, and completed the local read-only probe. A directory Portable Bundle built from the same win-unpacked payload passed the beside-bundle profile persistence/restart flow and the same packaged MCP/task-context reads. The Bundle manifest contains 81 payload hashes, all verified.

- These are same-host synthetic package checks. The Setup and Bundle do not authenticate a real WorkBuddy/Codex account or prove external client configuration consumption, model tool calls or real cross-client task execution; signing, clean-machine acceptance and hosted Windows ACL evidence remain **NOT VERIFIED**.

### Add revalidated continuation fingerprints without exposing message bodies — 2026-12-22

The read-only task continuation packet now carries the validated SHA-256 fingerprints for the selected message, saved revision and cited quote. A returning client can compare its local cache and detect stale or mismatched context without receiving the full saved message body. Fingerprints are emitted only after the snapshot reader revalidates the evidence binding and are normalized to lowercase hexadecimal; the existing trust boundary, claim requirement and external-identity disclaimer remain unchanged.

- The focused MCP continuation regression passes **1/1** and TypeScript passes. It covers two bound revisions plus a later invalid reference and verifies the newest valid anchor together with all three fingerprints.
- This improves synthetic local cache synchronization only. Real WorkBuddy/Codex configuration consumption, identity, model tool calls and cross-client execution remain **NOT VERIFIED**.

### Package continuation-fingerprint rebuild — candidate 5b547c0 — 2026-12-23

The current Windows artifacts were rebuilt with the continuation fingerprint fields. Exact Setup install/restart/MCP/uninstall, single-file Portable no-MCP UI/restart, unpacked Electron host, and directory Bundle MCP/task-context smokes pass; the matching directory Bundle manifest contains 81 verified payload hashes and its ZIP was generated from that same payload. This remains local synthetic package evidence and does not authenticate or execute a real external WorkBuddy/Codex client.

### Surface the verified task-anchor fingerprint in desktop managed-probe status — 2026-12-23

The managed Windows MCP probe now carries only the validated message, revision and quote SHA-256 fingerprints from the read-only task-context packet through its strict JSON receipt. The trusted desktop bridge validates the exact three-field object and rejects malformed hashes; the setup guide displays only the first 12 characters of the message fingerprint alongside the selected task/claim status. Tasks without a bound conversation anchor remain available but show no fabricated fingerprint. The hash is a cache-comparison hint over untrusted project data, not proof of identity, integrity from an external client, or trust.

- Focused CLI continuation tests pass **4/4** with the Windows authenticated fixture skipped by its ACL guard; desktop probe helper tests pass **6/6**. TypeScript/Web build passes, and the Chromium managed-task probe guide regression passes **1/1**, confirming a private task statement is not shown while the fingerprint prefix is visible.
- Current-source Setup/Portable packaging is in progress; no package result is claimed in this entry until the exact build and smokes finish. Real WorkBuddy/Codex configuration consumption, identity and task execution remain **NOT VERIFIED**.

The matching Setup, single-file Portable and directory Bundle were then rebuilt from candidate 898069f. Exact Setup install/restart/MCP/uninstall, Portable no-MCP UI/restart and Bundle UI/restart/MCP/task-context smokes pass. The Bundle ZIP was extracted and all 81 payload manifest hashes revalidated. These same-host synthetic results do not verify real WorkBuddy/Codex receipt consumption or external identity.

The localized message-fingerprint prefix is included in a new exact candidate rebuild from 403f20f. Setup, single-file Portable and directory Bundle/ZIP are smoke-verified as recorded in the Windows candidate report; this remains local synthetic evidence, not proof that a real external client reads or compares the receipt.

### Distinguish task availability from a bound continuation anchor — 2026-12-23

The desktop managed-probe status now explicitly reports when a selected unfinished task is present but has no bound message anchor, rather than implying that a fingerprint exists. The no-anchor state does not fail the task-availability assertion or synthesize a hash. The hint is localized in English, Simplified Chinese, Japanese, French and Spanish; when an anchor exists, the status still exposes only its short message-fingerprint prefix.

- The focused Chromium managed-task regression passes **1/1**, exercising both a fingerprinted anchor and a second successful probe with no bound anchor; it confirms the task remains available and the private task body/full fingerprint stays hidden. The focused desktop auth-probe helper suite passes **6/6** and the Web build/TypeScript check passes.
- This is a local UI receipt flow, not real WorkBuddy/Codex receipt consumption or identity verification; external task execution and hosted Windows ACL remain **NOT VERIFIED**.

The missing-anchor state is now explicitly localized in the desktop managed-probe status. A selected unfinished task can still pass availability/claim checks when no source-matched message anchor exists, but the UI states that no bound anchor is available instead of implying a fingerprint. The exact 9797f86 Setup, single-file Portable and directory Bundle/ZIP were rebuilt and passed the focused local smokes recorded in the Windows candidate report; external receipt consumption and identity remain unverified.

### Compare task-anchor fingerprints across managed-probe sessions — 2026-12-23

The setup guide now stores the validated message, revision and quote fingerprint tuple—or a distinct no-anchor marker—in browser-local storage, keyed by project, configured client and selected task. Later probes label the cursor as first observed, matching the prior local cursor, or changed; the comparison remains useful for stale-cache detection after a page reload, without treating mutable local storage or untrusted project hashes as authentication. Cursor reads are limited to 512 characters, and malformed, oversized or unavailable local storage degrades to a first observation. Full hashes and task text remain hidden from the status UI.

- The focused Chromium managed-task regression passes **1/1** through first observation, matching anchor, lost anchor, anchor restoration after page reload, and a 1 KiB malformed cursor that safely degrades to first observation. It asserts that the task remains available in both anchor states and that the complete fingerprint/task body is not rendered.
- TypeScript/Web build passes. This is a local cursor comparison over synthetic probe receipts, not proof a real WorkBuddy/Codex client persists or consumes the cursor; identity and cross-client task execution remain **NOT VERIFIED**.

The exact candidate 54c026b Setup, single-file Portable and directory Bundle/ZIP were rebuilt after this slice. Setup install/restart/MCP/uninstall and data retention, Portable UI/project restart/no-MCP, and Bundle portable profile/MCP/task-context smokes pass; all 81 extracted Bundle payload hashes match. These package checks validate ThreadPack's local paths only and do not show that WorkBuddy/Codex persists or compares the cursor.

### Forget the local cursor for one selected task — 2026-12-23

The authenticated managed-probe guide now offers a task-scoped action to forget the browser-local comparison cursor for the currently selected project, configured client and task. It removes only that exact local-storage key; shared facts, claims, backups and client registry state are untouched. If the browser refuses the removal, the UI reports that the cursor could not be cleared. The next probe after a successful clear begins a new local comparison. Cursor contents remain mutable cache hints over untrusted project data and are not evidence of external-client identity or authorization.

- Focused Chromium regression passes **1/1**, covering an oversized malformed cursor fallback, explicit cursor removal, absence of the local key after removal, and a subsequent no-anchor probe reported as a first comparison. npm run check and npm run build:web pass.
- This is a synthetic local UI flow only; real WorkBuddy/Codex storage, identity, receipt consumption and cross-client continuation remain **NOT VERIFIED**.

### Manual packaged client-config path without native picker — 2026-12-23

The packaged desktop setup guide now accepts an optional absolute JSON/TOML client-config path. When populated, the trusted preload forwards exactly that path through a dedicated IPC validator; when blank, the existing native file picker remains the fallback. The main process still returns only the bounded allowlisted status from the bundled read-only checker, and the renderer never receives config contents, paths from the receipt, tokens or client identity.

- Desktop security/config tests pass **20/20** and the focused Chromium setup-guide regression passes **1/1** with a manual path forwarded to the host while private receipt fields remain absent. TypeScript check passes.
- This removes the local native-picker interaction requirement for users who already know the path; it does not verify external client identity, WorkBuddy configuration semantics or real tool execution.

### Refresh task-claim status when a local lease expires — 2026-12-23

The project library now schedules a foreground refresh at the earliest visible task-claim deadline, and refreshes claims when the page becomes visible again. This closes the local UI stale-state window when no shared inbox polling is active: an active claim changes to Claim expired without requiring a manual inbox check, while the existing MCP lease rules still require a fresh claim before work resumes. The refresh only rereads local claim events; it does not renew or release a lease and does not change external-client identity semantics.

- The focused Chromium coordination regression passes **1/1**. It advances a 60-second claim past its deadline, observes the automatic expired status, records an explicit release, reclaims the task, and continues through renewal, result submission, review and backup restore. npm run check passes.
- This is local synthetic coordination evidence. Real WorkBuddy/Codex lease execution, external identity, hosted Windows ACL behavior and clean-machine packaging remain **NOT VERIFIED**.

### Reload task and memory selectors after background inbox import — 2026-12-23

When the connected candidate inbox is polled in the background, an imported or recovered update now increments the project reload signal after the canonical project snapshot is synchronized. The memory panel and authenticated MCP setup guide therefore reread their confirmed facts/tasks instead of leaving a newly accepted task absent from the task selector until a full page reload. The existing proposal/claim lists still update in the same polling pass, and no candidate is auto-accepted.

- This is a local UI synchronization fix layered on the existing inbox polling and review flow; the prior Chromium inbox-to-independent-MCP regression and TypeScript/Web build remain the relevant validation evidence. Real external-client identity and task execution remain **NOT VERIFIED**.

### Clear claim assertion when a selected task becomes terminal — 2026-12-23

When a refreshed project projection removes the selected task because it is now done or blocked, the setup guide now clears both the selected task and the local require-owned-claim checkbox. A later task selection therefore starts from an explicit assertion choice rather than inheriting a stale lease requirement from a completed task. This affects only the local UI assertion state; it does not release, renew or mutate any shared claim event.

- TypeScript check passes. The prior Chromium task-coordination and inbox refresh regressions remain the focused local evidence for this setup-guide path; real external-client identity and task execution remain **NOT VERIFIED**.

### Observe metadata-only client connection activity — 2026-12-23

The desktop setup guide can now inspect a user-configured MCP connection log alongside its local configuration check. It displays the last client-declared name/version, bounded observed methods and tool names, and observation time, with an explicit unverified label. The main process runs the existing read-only MCP check; the desktop helper accepts only a bounded allowlist of log fields and rejects malformed observation data. It never returns the log path, arguments, project context, token or an identity assertion. A missing log or one without initialize/tool activity is reported as not observed.

- Desktop helper/security tests pass **22/22** and the focused Chromium config/log UI regression passes **1/1**. The real MCP CLI log-write then read-only check round-trip passes **1/1** on Windows, confirms method/tool observations and unchanged log bytes, and excludes private prompt/client-label sentinels. TypeScript/Web build and main/preload/security/helper JavaScript syntax checks pass.
- This confirms only that a local log contains metadata attributed to a client-declared initialize and recorded MCP activity. It does not prove a WorkBuddy/Codex account, a trustworthy client identity, or current live connectivity; external-client identity and full acceptance remain **NOT VERIFIED**.

## Windows setup-guide connection observation — 2026-12-23

The packaged desktop local configuration check now accepts an optional connection-log path as well as an optional JSON/TOML configuration path. If only the log path is supplied, no native configuration picker opens. The bundled MCP check reads the log without starting a server or changing it. The helper returns only its bounded allowlist, and the UI labels name/version/method/tool observations as unverified. A new or empty log reports no observation; it never equates a file or declared client name with a live authenticated account.

- TypeScript/Web build and desktop security/config tests pass **22/22**. The focused Chromium guide regression passes **1/1**, checking path forwarding, observed method/tool rendering, and absence of private config-path/token fields. Main/preload/security/helper JavaScript syntax checks pass.
- This is an inspection path for pre-existing local log records, not continuous monitoring or proof the external client is still connected. Real WorkBuddy/Codex identity and current live connection remain **NOT VERIFIED**.

### Download a project-scoped MCP client config — 2026-12-24

The MCP setup guide can now download the exact current JSON or Codex TOML snippet as a named local file, in addition to copying it. The default generated file remains token-free and references the configured token environment variable. A token is included only when the user explicitly enables token embedding and supplies a valid token; the existing warning now states that this also stores the secret in the downloaded file.

- Focused Chromium passes **2/2**: one regression verifies byte-for-byte Codex TOML downloads in token-free and explicitly embedded-token modes, checks the secret warning, and verifies the token is absent again after opt-out; the second verifies WorkBuddy JSON filename/content and all five localized download-button labels. TypeScript passes.
- This creates a config artifact only; it does not place the file in an external client's config directory, establish external identity, or prove the client loaded or executed it. Real WorkBuddy/Codex configuration consumption and task continuation remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.

### Open a claimed task memory from coordination history — 2026-12-25

The project library now exposes an `Open task memory` action beside every locally displayed task-claim history entry. It passes the claim task ID to the existing project-memory focus path, scrolls to the exact task fact after memory reload, and clears pending focus when the user switches projects. It does not change claim ownership, lease state or confirmation status.

- TypeScript checking passes. The focused coordination Chromium attempt reached an existing trust-fixture boundary before the new action: the helper found a disabled `Create local trust identity` button and timed out; the new claim-action assertion therefore remains **NOT VERIFIED** in that run.
- This is a local navigation improvement only. External client identity, real task execution and hosted ACL acceptance remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.

Candidate update cards carrying a task claim now expose the same `Open task memory` action, so review history and task coordination share one local navigation path. This is a UI-only link and does not accept, reject, renew or release any claim. TypeScript passes; the existing coordination E2E remains blocked before this assertion by its trust-fixture control.

The task-memory focus handoff now waits until the selected project memory read completes and the exact task fact ID exists before scrolling/focusing. This prevents a click immediately after opening/reloading project memory from being lost before asynchronous facts arrive. TypeScript passes; browser confirmation remains unverified because the coordination trust fixture times out on a disabled identity-creation control before reaching the task action.
Every open request now carries a monotonically increasing request number, so choosing `Open task memory` again for the same task re-runs focus rather than being swallowed by identical React state. Switching projects clears the pending request. TypeScript passes; the focused browser path remains **NOT VERIFIED** at the unrelated trust-identity fixture boundary.

### Filter task continuation by current source availability — 2026-12-26

The MCP task list now labels each task with whether it has a conversation anchor bound to the current saved revision and accepts a strict `sourceState` filter (`current-bound-source` or `no-current-bound-source`). The response echoes that filter in `filtersApplied`, allowing a client to confirm the applied selection before requesting a detailed read-only continuation packet. Source-bound and stale-source MCP regressions pass **2/2**; TypeScript passes. External-client consumption, identity and real task execution remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.

### Bind task-result retries to their task claim — 2026-12-26

MCP result idempotency now treats `taskId` and `claimId` as part of the original submission identity. Reusing a result idempotency key for a different task or claim is rejected rather than reported as already submitted. A focused pure retry-identity regression passes **1/1**, and TypeScript passes. The full authenticated Windows task-lease fixture remains **NOT VERIFIED** locally because the D:-root ancestor ACL is rejected by the existing registry security guard; no ACL policy was weakened. Stage 6 remains **IN PROGRESS**.

### Distinguish new pending submissions from idempotent replays — 2026-12-26

Candidate-update receipts now say the first successful append is pending review and explicitly report `automaticConfirmation: false`. An idempotent replay reports `reviewStatus: not-rechecked` plus `reviewStatusRefreshRequired: true`, because the client must read the ThreadPack review queue rather than assume the original pending state still applies. Pure receipt and task/claim identity regressions pass **2/2**; TypeScript passes. The authenticated end-to-end submission fixture remains **NOT VERIFIED** locally at the registry ACL ancestor boundary.
### Bound MCP stdio framing and malformed-request recovery — 2026-12-27

The MCP server now frames stdin as bounded UTF-8 bytes (1 MiB per line), discards an oversized frame only through its newline, and resumes processing subsequent requests. JSON-RPC scalars, null envelopes, invalid IDs and invalid parameter containers are rejected without touching the backup or candidate inbox. This closes an input-memory and process-stability gap without changing client permissions or registry ACL policy.

- Focused framing and real bundled-CLI regressions pass **17/17**, including split UTF-8, CRLF, EOF frames, repeated oversized lines, malformed envelopes, read-only tool visibility and unchanged backup/inbox files.
- This is a local stdio safety and recovery result. It does not prove hosted Windows ACL execution or real WorkBuddy/Codex identity, configuration consumption or cross-client continuation. Stage 6 remains **IN PROGRESS**.
### Bound MCP output under client backpressure — 2026-12-27

MCP stdio dispatch now waits for stdout drain before processing the next framed request, rejects a terminal output stream with a sanitized transport error, and fences queued output before shutdown. Stream error, close and stall timeout handling destroys the input side once the transport is known to be unusable. Existing protocol messages and authorization checks are unchanged.

- Focused output-gate, real-stdio framing and decision-export tests pass **25/25**; the stdio integration sends 4,000 requests while output is paused, then verifies every response is recovered in order and project files remain unchanged. TypeScript and CLI build pass.
- This is local stream-pressure evidence, not evidence of behavior in real WorkBuddy/Codex processes. Hosted Windows ACL execution and real-client continuation remain unverified; Stage 6 remains **IN PROGRESS**.

### Continue through large task lists — 2026-12-27

The MCP task list now accepts a bounded page size and returns a cursor when more unfinished confirmed tasks remain. The opaque cursor is bound to the current project source version, normalized query/projection filters, and the complete projected task-list fingerprint (including active claim metadata); stale cursors fail closed rather than mixing pages across changed task state. The default page limit remains 200.

- The focused Windows CLI regression passes **1/1**: it reads all three tasks across two pages, rejects a cursor reused with different filters, and rejects a cursor after an inbox claim changes the projected task list. TypeScript checking passes.
- This improves bounded local task continuation only. Real WorkBuddy/Codex pagination consumption, external identity and cross-client execution remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.

### Open accepted candidate facts from audit history — 2026-12-27

Accepted and later revoked MCP candidate history now exposes the exact `acceptedFactId` as an `Open accepted fact` action. It reuses the existing request-sequenced memory focus flow, clears stale filters and waits for the matching fact to load; it does not accept, revoke or re-authenticate the fact. The missing-target notice is now generic to any memory fact and the new history labels are localized in all five UI languages.

- TypeScript checking and the current-source Web production build pass.
- The focused inbox-recovery Chromium test was extended through explicit acceptance and exact-fact navigation, but it stopped before the new assertions while registering its MCP test client: Windows registry ancestor inspection rejected the D-drive fixture (`ancestorWriteRules=7`). The navigation regression is **NOT VERIFIED** on this host; no ACL policy was weakened or retried through a different root.
- This is local audit navigation only. Real WorkBuddy/Codex identity, review and cross-client continuation remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.

### Preserve migrated source provenance on accepted facts — 2026-12-28

When an imported MCP/WorkBuddy candidate is accepted in a migrated project, the resulting fact retains the candidate's claimed `sourceProjectId` alongside the current local `projectId` and exact saved-message `sourceIdentity`. A foreign source-project ID is displayed on review and audit cards as **unverified**. Migration records contained in an imported backup are integrity-checked but are not independent identity proofs; the allow-list check is structural consistency only. Local fact confirmation authenticates the user's decision record, not the external client's account or the source-project claim.

- `npm run check` passes. The complete `tests/project-memory.test.ts` file passes **29/29**; its focused backup-preflight case covers migration-bound provenance and rejection of an unrelated source (**1/1**).
- The focused Chromium flow passes **1/1** with tracing disabled: it displays the source-project ID as unverified, imports and explicitly accepts the candidate, verifies saved-message identity, exports/restores the backup as a separate project, confirms the local project ID is rebound while the claimed `sourceProjectId` survives, then rejects an unrelated source claim not present in migration metadata without creating a fact. The first trace-enabled attempt hit a Playwright trace-close `ENOENT`; it is not counted as product evidence.
- This uses synthetic local migration metadata, not a real WorkBuddy/Codex identity or cross-client session. Hosted Windows ACL execution and full external-client acceptance remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.

### Read a client-scoped candidate review receipt — 2026-12-28

Candidate-update clients now have a read-only `threadpack_project_update_status` tool. A client supplies the proposal ID returned by submission; the tool matches both proposal ID and the configured local client ID, then returns status, status-change time, finality, and accepted fact ID from the current validated shared backup. For a rejected proposal, the receipt also returns its validated review note to that matching client only. An absent match returns `not-in-snapshot` with `final: false` and tells the client to refresh the backup; read-only clients cannot call this tool. The receipt does not expose evidence, mutate the inbox, authenticate the external account, or claim the external client consumed the result.

- A focused Windows CLI E2E passes **1/1** for an accepted result, accepted-fact link, hiding another client's rejected result, an absent/not-yet-refreshed candidate, and permission denial without candidate-update rights. The backup file remains unchanged. TypeScript passes, and the adjacent MCP config-diagnostic, registered-client and tool-schema regressions pass **3/3** after the Windows fixture explicitly protects the config file ACL (Windows mode 0600 alone does not set a DACL). External WorkBuddy/Codex consumption and real cross-client task continuation remain **NOT VERIFIED**; Stage 6 remains **IN PROGRESS**.
- The focused receipt-helper and registered-client JSON-RPC receipt tests pass **2/2** on Windows with the isolated test root under the existing USERPROFILE ACL-safe parent. The JSON-RPC regression ran the bundled MCP CLI module and verifies that the configured client receives the rejected note while another client's note stays hidden; multi-line text is preserved in structuredContent and flattened in the human-readable receipt. A D-drive-root attempt still rejects that unsafe ancestor chain; no ACL was relaxed. The full suite and hosted Windows execution remain **NOT VERIFIED**.
- No Windows Setup/Portable artifact was rebuilt from this receipt change; the latest recorded package source predates commit `0057413`.

### Preserve task association in client-scoped review receipts — 2026-12-29

The read-only `threadpack_project_update_status` receipt now returns the submitted `taskId` and `claimId` when the matching result belongs to the configured client and the validated snapshot contains both fields. It also returns the validated task `taskState` so the client can distinguish the submitted progress result when resuming the local task context. Invalid task-state values or task states attached to non-task updates invalidate the backup record. Client scoping, finality and accepted-fact semantics are unchanged; receipts without task state retain the previous shape. These values are not identity proof and do not prove that the external client consumed the result.

- Focused Node regressions: **2/2 passed**, covering the task-scoped receipt and valid/invalid task-state/category combinations. `npm run check` passed. The registered-client JSON-RPC receipt flow was not verified on this D-drive workspace because the MCP registry fixture is rejected by the existing ancestor-ACL policy; no ACLs were relaxed. The full MCP suite was **not run**; an earlier incorrectly ordered command ran the whole file and reproduced known D-drive ancestor-ACL failures plus an unrelated existing claim-field expectation mismatch.
- This source-only change is not included in the previously recorded `7144573` Windows artifacts; no refreshed package or external WorkBuddy/Codex acceptance is claimed. Stage 6 remains **IN PROGRESS**.

### Show submitted task progress in candidate review — 2026-12-29

Pending task-update cards and candidate history now show the submitted `taskState` using the existing localized task-state labels. The display is read-only and does not alter the candidate, claim lease or task memory.

- Focused Chromium E2E passes **1/1**: a synthetic WorkBuddy JSONL candidate with `taskState: not-started` is previewed, explicitly imported into pending review, and the visible review card shows the localized task progress. The path does not require a local trust identity. `npm run check` passes.

### Drag-and-drop candidate inbox preflight — 2026-12-30

The project inbox accepts exactly one dropped JSONL file and routes it through the same count-only streaming preview as the existing file input. Multiple-file drops are rejected with a localized message; dropping a file never imports it or changes candidate review state. The existing separate explicit import action and strict import-time validation are unchanged.

- Focused Chromium regression passes **1/1** using a synthetic in-page `File`/`DataTransfer`; it verifies preview counts, the separate import button, no automatic candidate creation, and rejection of a multi-file drop. No native file picker was opened.
- This is ThreadPack-local intake usability only; real WorkBuddy/Codex file drops, identity and task continuation remain **NOT VERIFIED**. The exact `395da86` package build includes the UI, but no installed/Portable runtime smoke was repeated. Stage 6 remains **IN PROGRESS**.

### Accept task-scoped results on the linked task — 2026-12-30

Accepted task-scoped MCP candidates now update the existing linked task record in place instead of creating a parallel task fact. The original task ID, topic and description remain stable; result evidence is appended, `taskState` and revision advance, and one signed `claim.confirmed` event atomically records the task result and candidate `acceptedFactId`. A pending review card shows current linked-task progress beside submitted progress without auto-accepting anything.

- Fail-closed checks cover missing/unauthenticated/conflicted/terminal tasks, task revision or content changes after submission, claim ownership/expiry at submission, duplicate evidence and the 20-entry evidence cap. Stale results return to pending review; explicit rejection leaves the original task unchanged.
- Focused MCP idempotency regression passes **1/1** and `npm run check` passes. The Chromium coordination flow used the real project configuration but stopped before task assertions because the Windows registry fixture rejected its ancestor chain (`ancestorWriteRules=7`); this is **NOT VERIFIED** as browser acceptance, not a task-logic failure. Real WorkBuddy/Codex identity and continuation remain open.
- Current-source Setup/Portable binaries from `e10aca9` include this implementation; fresh-artifact validation passed, but exact runtime smoke was **NOT RUN**. Real WorkBuddy/Codex identity and continuation remain open.
- Current-source Setup/Portable binaries from `e10aca9` include this implementation; fresh-artifact validation passed, but exact runtime smoke was **NOT RUN**. Real WorkBuddy/Codex identity and continuation remain open.
- Current-source Setup/Portable binaries from `e10aca9` include this implementation; fresh-artifact validation passed, but exact runtime smoke was **NOT RUN**. Real WorkBuddy/Codex identity and continuation remain open.
- Current-source `b742f10` receipt binaries add linked task state/revision/status to accepted task receipts; exact runtime and external-client consumption remain **NOT VERIFIED**.
- Current-source `b742f10` receipt binaries add linked task state/revision/status to accepted task receipts; exact runtime and external-client consumption remain **NOT VERIFIED**.

### Task review state and stale revision warnings — 2026-12-29


Task claim history now carries the currently linked task revision into the project review UI. Pending and historical task-update cards display an explicit submitted-vs-current revision warning only when the proposal has a valid captured revision and the exact task/claim/client association is present. This helps reviewers spot a stale result before accepting it; the existing transaction remains authoritative and fail-closed, and no claim or task state is changed by the warning.

- Focused helper regression passes **1/1**; `npm run check` passes. No browser E2E was run for this presentation-only slice; the existing coordination E2E remains **NOT VERIFIED** at its earlier Windows registry ancestor ACL fixture failure.
- This source-only UI slice has not been rebuilt into Setup or Portable artifacts; prior package smoke evidence does not validate this revision.

Pending and historical candidate cards now show the current linked task state beside the client-submitted state when the task/claim/client association matches. This is read-only UI context; it does not accept, reject, renew or release a candidate or claim.

- `npm run check` passes and the focused Chromium inbox regression remains **1/1**. Coordination browser acceptance remains blocked before task assertions by the Windows registry ancestor ACL fixture; real external-client identity and continuation remain open.
- Current-source `b742f10` receipt binaries add linked task state/revision/status to accepted task receipts; exact runtime and external-client consumption remain **NOT VERIFIED**.
- Current-source `b742f10` receipt binaries add linked task state/revision/status to accepted task receipts; exact runtime and external-client consumption remain **NOT VERIFIED**.
- Current-source `cd9f23b` binaries include current-vs-submitted progress on pending and historical review cards; fresh-artifact validation passed. Exact Setup and single-file Portable runtime smoke results are recorded in the Windows candidate report.

- Source `8cfb943` packages now include the current task-revision aliases and submitted-state receipt echo. Exact Setup/Portable runtime smokes and a `1.7.1`-to-`1.7.2-rc.1` project-restoring upgrade smoke passed; artifact hashes are recorded in the Windows candidate report. The installed MCP smoke does not call the new result tool, and real WorkBuddy/Codex consumption remains **NOT VERIFIED**.

### Reject task results for terminal tasks — 2026-12-30

The MCP task-result submission path now rejects a new result when its linked confirmed task is already done or blocked, even if the submitting client still holds an unexpired claim. The shared open-task predicate also keeps new claims and renewals aligned with this rule; legacy task facts without an explicit state remain compatible. The check runs before appending an inbox record, so a stale client cannot create another pending candidate for a terminal task.

- The focused terminal-task contract regression passes **1/1**. The full MCP write/lease integration and browser coordination flow were not rerun; the known Windows ACL fixture bootstrap boundary remains open. No Setup/Portable artifact was rebuilt from this source, and real WorkBuddy/Codex continuation remains **NOT VERIFIED**.

### Task revision field alignment — 2026-12-30

The MCP task list and task-context packet now expose `taskRevision` with the same field name required by `threadpack_project_submit_task_result`; the existing `revision` field remains as an additive compatibility alias. A source-level read-only MCP RPC regression passes and confirms that both tools return the submitted task's revision; the full standalone contract suite passes **3/3**, and `npm run check` passes. The task-result submission receipt now also echoes the task, claim, revision and submitted state. Credentialed task-lease MCP integration remains **NOT VERIFIED** because its Windows test bootstrap rejects the D-drive registry ancestor ACL before reaching the test. The `1d0e6b3` Setup/Portable artifacts do not include the additive field or receipt echoes; D: remains too low for another package refresh. Real external-client consumption remains **NOT VERIFIED**.

### Explicit task-result MCP submission and revision binding — 2026-12-30

Writable clients now have a dedicated `threadpack_project_submit_task_result` tool. It is a thin adapter over the existing evidence-bound, claim-owned candidate submission path; task context/list results expose the current task revision, which is required at submission and rejected if stale. The result still enters the user-review inbox and cannot automatically confirm or mutate project memory.

- The focused contract regression passes **2/2** and `npm run check` passes. The broader task-lease MCP integration test was attempted but stopped in test setup before the new route: the Windows registry ACL checker rejected its D-drive ancestor chain (`ancestorWriteRules=4`). This is **NOT VERIFIED** as an end-to-end pass; no ACL was relaxed.
- Current source `07f7c1c` was built as fresh Windows x64 Setup/Portable artifacts and passed exact same-host Setup install/start/uninstall plus single-file Portable restart smoke. Hashes and boundaries are recorded in the Windows candidate report. These package checks do not prove external-client tool discovery, account identity or cross-client task continuation.
- Follow-up source `1d0e6b3` makes the observed task revision mandatory for the dedicated result tool and returns the task/claim/revision tuple in its receipt. Contract regression remains **2/2** and `npm run check` passes. The initial refresh attempt hit D-drive disk exhaustion; after space became available, a fresh build from the same source passed artifact validation and exact Setup/Portable runtime smokes. Hashes and the fact that the installed MCP smoke did not submit a task result are recorded in the Windows candidate report. This is not real WorkBuddy/Codex acceptance.
- Current-source `cd9f23b` binaries include current-vs-submitted progress on pending and historical review cards; fresh-artifact validation passed. Exact Setup and single-file Portable runtime smoke results are recorded in the Windows candidate report.

### Task continuation review history — 2026-12-30

The read-only threadpack_project_task_context packet now includes a bounded taskResultHistory for the configured client, and the paginated threadpack_project_tasks result carries the latest entry for each listed task. These receipts carry each matching task-result proposal's review status, finality, task/claim association, submitted task state, and an accepted linked-task revision when available; reviewer notes are returned only for rejected results. History is capped at 20 entries and filtered by both task ID and configured client ID, so a refreshed MCP process can discover and resume a task without exposing another client's review outcome.

- The helper regression passes 1/1, and a credentialed Windows MCP process regression passes 1/1 under the existing USERPROFILE ACL-safe fixture. It verifies the rejected note is returned consistently by task list and task context to the matching client, while the other configured client receives an empty history; npm run check and git diff --check pass.
- A D-drive fixture still fails the existing strict registry ancestor policy; no ACL was relaxed. This source-only slice was not rebuilt into Setup/Portable artifacts. Real WorkBuddy/Codex configuration consumption, identity, model calls and cross-client continuation remain NOT VERIFIED.
- The current desktop MCP bundle was rebuilt with the optional mcp prefix compatibility and has SHA-256 CAF67163484D50388D759F02865A682A2AE154FF2288B36FC45545FEF15F1D31. The registered-client regression passes 1/1 against that exact bundle; this is bundle evidence only, not a fresh Setup/Portable or signed-release acceptance.

### Direct latest task-result receipt — 2026-12-30

The read-only threadpack_project_task_context packet now includes an additive latestTaskResult field alongside the bounded taskResultHistory array. It is the last matching task/client-scoped receipt, or null when that client has no reviewed result, so a client can resume from the newest review without relying on array ordering. Existing history and task-list fields are unchanged; the receipt remains local snapshot data and does not authenticate an external client.

- The focused Windows Node regression passes **1/1**, checking both the latest rejected receipt and the null result for another configured client. npm run check passes.
- This is a source-only MCP contract slice. No Setup/Portable artifact was rebuilt; real WorkBuddy/Codex configuration consumption, identity, model calls, cross-client continuation and hosted Windows ACL execution remain **NOT VERIFIED**.

### Show latest task result in local coordination — 2026-12-30

The project-library task-coordination panel now shows the latest task-result review status next to each matching claim, including the bounded reviewer note when present. It matches task ID, claim ID and client label, remains read-only, and does not renew, release, accept or reject a claim. Labels are localized in English, Spanish, French, Japanese and Chinese.

- npm run check and git diff --check pass. The focused coordination browser flow was not rerun because its existing Windows trust-identity fixture stops before task assertions; real external-client identity and continuation remain NOT VERIFIED.

### Show progress and reviewer note beside active claims — 2026-12-30

The local coordination panel now expands each matching latest-task-result summary with the submitted task progress (or current-versus-submitted comparison) and the bounded reviewer note when present. It remains read-only and continues to match task ID, claim ID and configured client before rendering.

- npm run check and git diff --check pass. The existing coordination browser flow remains NOT VERIFIED because its trust-identity fixture stops before task assertions; real external-client identity and continuation remain open.

### Show waiting state for active claims without results — 2026-12-30

An active task claim with no matching task-result proposal now displays a localized waiting state instead of leaving the user to infer whether the client has responded. The message is shown only for the same task, claim and client scope already used by the result summary; released, expired and superseded claims do not claim that a result is pending.

- TypeScript and git diff --check pass. The existing coordination browser flow was not rerun because its trust-identity fixture stops before task assertions; the new assertion is recorded in that flow for the next fixture-enabled run.
- This is a local UI signal, not evidence of external client identity or task completion. Real WorkBuddy/Codex continuation remains NOT VERIFIED.

### Protect linked tasks from generic result revocation — 2026-12-30

An accepted task-result proposal updates its existing task fact in place. The generic accepted-update revoke path would instead mark that linked task fact terminal, hiding the task from current memory. ThreadPack now blocks that destructive action in both the storage API and the UI, with a localized explanation to edit the task directly when a correction is needed. Generic revocation remains available for accepted updates that created a separate fact.

- Focused task-update review tests pass 2/2 and npm run check passes. The coordination browser flow remains NOT VERIFIED because its trust-identity fixture stops before task assertions; no real external-client identity or continuation is implied.

### Include bounded task-result context in continuation receipts — 2026-12-30

Task-list receipts now include the matching client's submitted topic and a 500-code-point statement preview; a task-specific continuation packet returns up to 1,000 code points across its bounded history. Truncation is explicit, the existing 20-receipt history cap and task/client filtering remain in place, and the preview is labeled untrusted data rather than instructions or evidence.

- TypeScript passes. The focused MCP task-continuation test passes 1/1, covering code-point-bounded previews, truncation, client isolation and reviewer notes. The existing coordination browser fixture blocker and real external-client continuation remain NOT VERIFIED.

### Read terminal task outcomes without reopening them — 2026-12-30

The read-only task list keeps its existing unfinished-only default and now accepts includeTerminal=true to return confirmed done and blocked tasks as history. The task-context tool also accepts explicit includeTerminal=true for one terminal task, returning bounded result history in a packet marked terminal, read-only, unclaimable and ineligible for new result submission. Without the opt-in, a terminal task-context request remains rejected.

- TypeScript passes. The focused task-result RPC contract suite passes 4/4, covering default omission, explicit done/blocked inclusion, continuation eligibility and rejection of a non-boolean option. The current 255,562-byte desktop MCP bundle (SHA-256 633B3EE88C37922B315C9A9B342BE96122C6F2B6F3A04CE058A0852A9EDB2CB3) passes a compiled-entrypoint smoke for default terminal refusal and explicit read-only done/blocked task packets. This is not a fresh Windows Setup/Portable package or real WorkBuddy/Codex continuation.
- The current desktop MCP bundle builds successfully; its 254,741-byte dist-desktop/mcp-server-cli.mjs has SHA-256 8B74D4A41C7F0E9D7BCDBB88B1C8218585222DAC37A781B5431C06D93E49AF2A. The compiled entrypoint passes a synthetic read-only RPC smoke for default filtering and explicit done/blocked history. This bundle is not a fresh Windows Setup/Portable package or real-client evidence.

### Make bounded task-result history truncation explicit — 2026-12-30

The 20-entry per-task/per-client result history now includes taskResultHistoryOmittedCount, so a resumed client can tell when older receipts exist outside the returned window. The count is filtered by the same task and configured client scope as the history; zero is returned when no entries were omitted.

- TypeScript passes. The task-history helper regression verifies 23 matching receipts return 20 with omittedCount 3 while excluding another client; the focused task-result RPC contract suite passes 4/4 and verifies zero omitted count in the synthetic context path. Full browser and external-client continuation remain NOT VERIFIED.
- The current 256,027-byte desktop MCP bundle (SHA-256 8A541555E9B071C917310AA9D24A7ACBAF7C1030BE1FD71C7ECA17EB87D5C8AB) passes a compiled-entrypoint smoke for default terminal refusal and opt-in done/blocked context with omitted-count fields. This is bundle-only evidence, not a fresh Setup/Portable package.

### Windows task-coordination browser fixture — 2026-12-30

The coordination browser fixture now creates its MCP registry beneath the ACL-protected `THREADPACK_MCP_TEST_ROOT` prepared by CI instead of beneath Playwright's ordinary `test-results` tree. The Windows candidate workflow prepares and validates this dedicated root, installs Chromium, runs `project-coordination.spec.ts` before packaging, and removes only the run-scoped fixture root in an `always()` step. The shared trust helper now asserts its recovery fields are present and the identity-creation action is enabled before clicking, so setup failures report the exact unmet precondition.

- TypeScript and the focused Windows-workflow contract regression pass. The hosted Windows Chromium run has not yet executed from this source revision, so task-coordination E2E remains **NOT VERIFIED** until the candidate workflow reports it; this does not establish real WorkBuddy/Codex identity or continuation.

### Let users release abandoned task leases — 2026-12-30

The project task-coordination panel now offers an explicit release action for an active client lease. The write path re-reads the latest claim and task in a single IndexedDB read-write transaction, refuses stale or already-ineligible leases, and appends a released event attributed to a ThreadPack user instead of rewriting claim history. The project refresh then runs the existing shared-backup synchronization so other configured readers can observe that the lease is free. Backup and MCP readers preserve the release-source marker and reject it on non-release events.

- The Chromium user-release regression passes 1/1 across project creation, synthetic active lease, user release, OPFS-backed shared-file refresh and a source CLI MCP read that returns no active claim and marks the task claimable. A focused read-only MCP backup regression also passes 1/1 for the serialized release event. These are local synthetic clients and an OPFS test file, not real WorkBuddy/Codex or filesystem-permission acceptance. TypeScript check, desktop MCP bundle build and whitespace validation pass. The separate authenticated MCP claim/renew/release contract remains blocked before assertions by the local ancestor ACL guard (ancestorWriteRules=13); hosted Windows ACL evidence is still pending. No broad suite or fresh Windows package was run for this slice.
- The same UI path now releases an unexpired claim whose task has become task-ineligible (for example, blocked) instead of leaving the stale lease until timeout; the focused Chromium regression covers both active and task-ineligible leases. The release transaction still rejects expired, released and superseded claims.
- This is a local synthetic coordination path only. Real WorkBuddy/Codex identity, external configuration consumption, actual tool execution and cross-client continuation remain **NOT VERIFIED**.

### Include bounded task coordination in context packages — 2026-12-30

When explicitly enabled, the project-memory ZIP carries up to 100 project-scoped task-claim summaries and bounded task-result summaries in threadpack-memory.json and a separate TASK_CONTINUATION.md. Entries are bounded to identifiers, client labels, task progress, lease expiry, release source, review status and short task text; evidence quotes, tokens and commands are omitted. They are explicitly labeled untrusted coordination metadata. The package keeps the existing projection freshness checks and does not include authorization.

- The focused package regression passes 1/1, including the new continuation file, serialized task claim fields and latest task-result status; npm run check and git diff --check pass. This is a local package contract, not proof that an external client consumed the package or that a lease reflects real account identity.
- The continuation document stores task claim/result values only inside JSON within a dynamically sized Markdown fence. A focused hostile-text regression with embedded newlines and three backticks passes; generated headings remain outside user-controlled task strings.
- Generated AGENTS.md, CLAUDE.md and GEMINI.md now instruct coding agents to read TASK_CONTINUATION.md, verify current project state and treat its claim/result snapshot as untrusted and potentially stale. The focused package regression verifies this entry instruction.
- The task coordination block also includes one explicit observation timestamp for the claim/result snapshot, so recipients can distinguish package export time from event timestamps and lease expiry.

### Hide claims when task context is terminal or ineligible — 2026-12-30

The MCP task-context receipt now applies the same current-task eligibility gate as task-list active-claim projection. A still-unexpired claim is not reported as active when its task is done, blocked, unconfirmed, or conflicted; the durable claim event remains in history and is not rewritten.

- The focused MCP terminal-history contract passes 1/1 with synthetic active leases attached to done and blocked tasks; both list and context receipts omit them as active. TypeScript and whitespace checks pass. No authenticated Windows registry fixture or external-client identity is implied.

### Refresh task continuation data at export — 2026-12-30

Context-package export now reloads project facts, saved-session summaries, task claims and task-result history immediately before packaging instead of serializing the panel's potentially stale React props. If the fresh memory projection or its session titles no longer match the generated context, export is refused and the context must be regenerated. The shared observation timestamp is captured after those reads and serialized consistently in both package metadata and TASK_CONTINUATION.md.

- The focused context-package regression passes 1/1 and verifies that the supplied observation timestamp is preserved in both artifacts; npm run check and git diff --check pass. This does not verify concurrent external-client behavior or real WorkBuddy/Codex task continuation.

### Refresh imported task candidates across open tabs — 2026-12-30

The project change channel now includes task-claim and update stores. An open project library reloads task claims and candidate updates when another ThreadPack tab commits an import or review change; session and memory refresh behavior remains intact. The browser regression performs a valid local candidate-file preview and explicit import in one tab, then verifies the pending candidate appears in the already-open second tab.

- The focused Chromium cross-tab import flow passes 1/1 and npm run check passes. This is a local synthetic candidate flow; real WorkBuddy/Codex clients, identities, and cross-client task execution remain NOT VERIFIED.

### Task continuation snapshot lease freshness — 2026-12-30

When exporting the task-continuation JSON in a context package, the exporter now compares each active claim lease with the package's explicit coordination observation time. A lease that expires exactly at that boundary, or an active claim lacking a valid numeric expiry, is serialized as inactive/expired instead of being presented as resumable. Existing non-active terminal states are preserved.

- The focused project-memory package test passes **29/29**, including exact-boundary expiry and missing-expiry cases; npm run check and git diff --check pass. This is local synthetic package evidence only and does not authenticate external clients or their task completion.

### Fail closed on malformed task lease timestamps — 2026-12-30

Task-claim state, result acceptance, historical ownership checks and backup conflict detection now share one activity predicate. It validates action, safe-integer timestamps, the 60–900 second lease bound, and the exact expiry/lease relationship; malformed or incomplete persisted rows resolve as expired or ineligible. Event timestamps allow at most 5 seconds of clock skew for ThreadPack's monotonic event ordering, but a future-created event is not active, renewable or task-blocking before its start time; timestamps beyond that skew are rejected on inbox/backup parsing.

- Focused project-memory tests pass **29/29**, including malformed expiry shape and future-created lease boundaries. The standalone MCP inbox regression passes **1/1** for rejecting a claim 60 seconds in the future, and the end-to-end local MCP task-lease scenario passes **1/1** across conflicting clients, claim/result association, task-context reads and user release. Its two stale response-field/text assertions were aligned with the current packet contract. npm run check and git diff --check pass. All of these use synthetic local clients; they do not authenticate real WorkBuddy/Codex identity or establish their configuration consumption.

### Paste candidate updates without a native file chooser — 2026-12-30

The AI update inbox now accepts pasted JSONL as well as files and drops. Paste text is capped at **8 MiB**, converted to a local File stream, and sent through the existing strict UTF-8/record preview path; importing remains a separate explicit action and candidates remain pending review. The focused Chromium flow passes **1/1**, importing a synthetic candidate and confirming it appears in a second open tab. TypeScript and diff checks pass. This avoids relying on the native picker for manual transfers but does not authenticate external AI clients.

### Copy a complete AI handoff from one current snapshot — 2026-12-30

The localized “Copy AI handoff” action now validates the generated memory projection against one readonly IndexedDB snapshot, then copies that memory text together with a task-claim/result continuation document built from the same snapshot and observation time. A separate task-only copy remains available, and ZIP export shares the same bounded, untrusted JSON-fenced task serializer. The project-memory unit regressions pass **2/2**; the Chromium clipboard/ZIP flow passes **1/1** and TypeScript passes. Clipboard text is a manual handoff, not proof of client identity, authorization, or task completion. Real WorkBuddy/Codex consumption remains unverified.

### Validate generated context against fresh IndexedDB state — 2026-12-30

Copy and Markdown download now read the authoritative project/fact/session state from one readonly IndexedDB snapshot before using generated text. A shared freshness predicate rejects any change to the memory projection, project metadata, saved-session title or version; the ZIP path uses the same predicate alongside its export-snapshot checks. Focused project-memory freshness cases pass **2/2**, TypeScript and diff checks pass. A Chromium regression also passes **1/1** after a saved-session version changes between generation and Markdown download; it verifies the stale context is cleared and no download occurs. This is synthetic local evidence, not real external-client acceptance.

### Reject stale generated context after saved-session changes — 2026-12-30

Generated context now carries a normalized snapshot key over saved-session IDs, titles and current versions. Copy and Markdown download re-read the current session index before exporting; context ZIP compares the key against its single readonly export snapshot. If a saved session changed after context generation, the stale context is cleared and the user must regenerate it rather than distributing outdated session evidence. The focused session-key regression passes **1/1** and npm run check passes. No browser E2E was run for this slice; the behavior is not evidence of real WorkBuddy/Codex identity or cross-client acceptance.

### Export task continuation from one IndexedDB snapshot — 2026-12-30

Context ZIP export now reads the current project metadata, memory facts, saved-session summaries, task claims and task-result proposals in one readonly IndexedDB transaction. The transaction's observation time is used to derive lease status and is serialized into both the memory JSON and TASK_CONTINUATION.md. Active lease events are selected before older claim history, so the recent-history cap cannot silently hide a still-live claim. Export still refuses if the generated memory projection, citation titles or project metadata no longer match the snapshot; the user must regenerate context rather than download a stale packet.

- The focused Chromium ZIP regression passes **1/1**. It verifies exactly one readonly transaction across projects/claims/memory/sessions/updates and checks the exported fact citation, claim, pending result and observation timestamp. npm run check and project-memory tests **30/30** pass, including a bounded-history regression that keeps an older active lease visible. This is synthetic local IndexedDB evidence, not real external-client identity or cross-client acceptance.

### Task coordination in context exports is opt-in

Context ZIP export and the generic Copy AI handoff action now omit task claims, task results, their observation timestamp, and TASK_CONTINUATION.md by default. A localized checkbox must be enabled to include that static coordination snapshot; changing projects resets the control. The separate task-continuation clipboard action remains explicit and unchanged. When enabled, task data still comes from the fresh readonly IndexedDB snapshot and remains labeled untrusted metadata. Latest focused validation passes: tsc --noEmit, package unit regressions 2/2, both Chromium project-memory export regressions, and git diff --check. This synthetic local export does not prove real WorkBuddy/Codex consumption or identity.

The 100-result continuation cap now places pending task proposals before closed results, then sorts each group newest-first with an ID tie-break. A synthetic regression with 100 newer accepted results and one older pending result confirms the pending review remains in the snapshot. The focused test passes 1/1 with TypeScript checking and git diff --check; the snapshot stays bounded and remains a local, untrusted coordination view.

### Evaluate task leases after export reads complete — 2026-12-30

The context exporter now records its task-coordination observation time after all five readonly snapshot requests resolve. A lease that expires while IndexedDB is servicing the snapshot is therefore serialized as expired/inactive rather than still resumable. The focused regression controls the clock around that boundary and checks the ZIP's task state and embedded observation timestamp.

- `npm run check` passes; the focused Chromium ZIP regression passes **1/1**; `git diff --check` passes. This remains local synthetic IndexedDB evidence and does not verify external WorkBuddy/Codex identity, configuration consumption, or cross-client continuation.

### Copy one task-claim handoff snapshot — 2026-12-30

Project task-coordination cards now offer a one-click JSON snapshot containing one claim's project/task/claim IDs, client label, lease state and the linked task's current revision/progress. The serializer emits only its fixed contract fields and embeds a warning that the snapshot is untrusted, proves no client identity/authorization/completion, and must be checked against current ThreadPack state. If clipboard access is rejected, the card exposes the same snapshot in a read-only selected textarea for manual copy; project changes and component unmounts invalidate pending copy UI updates. A single in-flight write guard prevents rapid copy actions from racing each other and disables the copy buttons until the pending browser clipboard write settles.

- Each click now reloads the readonly project coordination snapshot before serialization, so a claim whose lease expired after the React card rendered is copied as expired/inactive with the snapshot's actual observation time. Clipboard denial still exposes the exact bytes generated for that click; a later retry reads again and gets a newer observation timestamp. Project changes and unmounts continue to invalidate pending UI updates.
- If the project view contains multiple historical rows for one claim, the manual-copy fallback is rendered only on the current non-superseded row, avoiding duplicate textarea copies under stale history entries.
- The serializer unit tests pass **5/5** and the targeted Chromium regression passes **1/1**, covering a stale rendered active card, expired IndexedDB lease, same-click manual-copy fallback, fresh retry timestamp and button locking while the clipboard write is pending. TypeScript passes. This is local synthetic UI/JSON evidence, not an authenticated external client or live cross-client continuation.

### Summarize locally selected MCP activity — 2026-12-30

The project MCP setup guide now accepts a user-selected local ThreadPack MCP JSONL log and displays only whether client activity was observed, its allowlisted event type, and timestamp. It never renders raw client names, tool names, paths, query text or other log fields. The parser enforces the CLI log format, canonical timestamps, strict UTF-8, complete newline-terminated records, a 4 MiB total cap and 64 KiB per-line cap. This is historical local log evidence only; it does not establish a current connection, account identity or WorkBuddy/Codex acceptance.

- Parser tests pass **5/5**, TypeScript passes and the focused Chromium panel regression passes **1/1** with private fixture fields absent from rendered output. Other browser engines and packaged-app refresh were **NOT RUN**.

### Bind saved handoff drafts to local project memory — 2026-12-30

The handoff view can select a local project and include freshly generated project memory. A separate, default-off checkbox opts into a bounded task-coordination snapshot with its observation time. Context size follows the smaller of the user-selected handoff budget and the Worker’s 12,000-character project-context cap. Project-bound v1 draft JSON contains only the project ID, an opt-in boolean and a state key covering the memory projection, project metadata and saved-session state; task state affects the key only when opted in. No project facts or task result text enter the draft file. Export, import and final apply re-read the selected local context; missing or changed bindings are rejected, and stale asynchronous operations cannot overwrite a newer draft action. Claims/updates changes refresh the context only while task progress is included; the Worker applies local redaction and labels combined text as untrusted reference data. Existing project-bound drafts without the new boolean remain compatible with task progress off.

- Earlier core/Worker checks pass **7/7**, the task-continuation serializer test passes **1/1**, and this opt-in follow-up passes handoff draft tests **9/9**, TypeScript and `git diff --check`. The two Chromium handoff flows pass **2/2**, covering default-off omission, explicit opt-in bounded task results, draft-file privacy, explicit import confirmation and rejection after project-summary drift. Real WorkBuddy/Codex consumption remains **NOT VERIFIED**; this is not external-client identity or authorization proof.
- The handoff budget-overflow notice now explicitly includes selected project context among the content retained in full and offers actions to reduce the output. The focused core handoff-context regression passes **3/3**.
- **Task progress privacy opt-in:** task claims/results are no longer silently appended when a user selects project memory. A separate default-off checkbox controls task coordination; the v1 draft stores only the boolean, and old project-bound draft keys remain compatible when the field is absent. A same-origin second-tab update notification refreshes the open handoff context key and preview while opted in; deselecting the project clears the opt-in and removes both project/task sections. Focused draft tests pass **9/9**, Chromium opt-in/privacy, cross-tab refresh, draft restore/stale-state flows pass **2/2**, and TypeScript/diff checks pass. Real external-client use remains **NOT VERIFIED**.

### Resume a signed terminal task — 2026-12-31

The project-memory panel now offers a localized **Resume task** action for a confirmed, authenticated, conflict-free task in done or blocked state. It opens the existing correction flow with progress set to in-progress and explains that the user is preparing a replacement, not reviving the old client lease. The user still reviews the new wording/evidence and explicitly confirms the signed replacement. The original fact is not silently mutated, and the existing supersession/audit path remains authoritative.

- The focused Chromium regression for the signed completed-task → in-progress replacement flow and its new audit/old-lease hint passes **1/1**; the TypeScript no-emit check and git diff --check pass. No Windows package was rebuilt; real WorkBuddy/Codex identity and continuation remain **NOT VERIFIED**. Cleanup of existing npm/test caches and Playwright failure artifacts was attempted at exact paths but rejected by host policy; no workaround was used.

### Refresh opted-in handoff context at lease expiry — 2026-12-30

When a user selects local project memory and separately opts into task coordination in the handoff builder, the preview now schedules a one-shot refresh for the nearest active claim expiry. It recomputes the next expiry after the timer fires and refreshes immediately when the page becomes visible again. The memory projection uses facts from the same readonly export snapshot as task claims/results instead of making a separate IndexedDB facts read. Copy and Markdown download also re-read the bound context immediately before use; if memory or task state changed without a tab notification, the stale action is refused, the preview refreshes, and the user can review and retry. Task coordination remains off by default, and these local safeguards do not renew a lease or contact an external AI client.

- npm run build:web passes, including TypeScript checking. Focused Chromium regressions pass **1/1** for lease expiry without manual refresh and **1/1** for refusing a stale handoff download after an unannounced task-result change, refreshing the preview instead. This is local synthetic UI evidence, not real WorkBuddy/Codex identity or continuation acceptance. A failed-run Playwright trace remains because the host rejected exact-path deletion; no cleanup workaround was used.

### Accept WorkBuddy JSONC in local MCP diagnostics — 2026-12-31

The local JSON MCP client-configuration checker now accepts the WorkBuddy-documented JSONC comments and trailing commas. Comment markers and slash sequences inside quoted values are preserved; malformed block comments remain invalid. The existing 256 KiB configuration cap, argument/permission matching, token comparison and redacted receipt are unchanged. See the [WorkBuddy MCP configuration guide](https://www.workbuddy.ai/docs/enterprise/222639541654876160).

- Focused MCP client-config tests pass **10/10**, including URL/comment markers inside strings and unterminated comments; npm run check passes. No real WorkBuddy configuration file or client connection was tested, so real configuration consumption and identity remain **NOT VERIFIED**.

### Warn on task-result lease changes — 2026-12-31

The pending/reviewing task-result card now warns when its exact linked task, claim and configured client match a claim that is currently expired, released, superseded or no longer eligible because the task changed state. When the current task is ineligible or its task revision differs from the submitted revision, the accept action is disabled before the backend rejects it. Expired/released/superseded leases remain reviewable when the current task and submitted revision are still valid. Pending and historical update cards display the cited session title, exact version and message ID, with an action to open that project-bound saved version for evidence review. When a saved quote exists, opening the source also selects the original view and pre-fills the bounded message search with that quote so matching source text is highlighted. The quote remains untrusted project data; opening it does not accept or reject a proposal or authenticate the configured client identity.

- `tests/task-update-review.test.ts` passes **6/6** and `npm run check` passes. The focused Chromium shared-inbox scenario passes **1/1**, covering inbox permission restoration, local trust setup, explicit candidate acceptance, accepted-history rendering, and opening the exact cited session with the source quote in original-view search. The accepted-fact navigation button is checked for presence but its focus behavior is not covered by this passing scenario. The protected-profile ACL fixture was required; broad Temp/D-drive ancestors were correctly rejected by the ACL policy. The previous failed-run trace and small profile fixtures remain because exact cleanup was rejected by host policy; no alternate cleanup method was used. The current-source Windows package at commit `42f1185` was rebuilt and exact Setup/Portable smokes pass (see the Windows candidate report). Real WorkBuddy/Codex identity, configuration consumption and cross-client continuation remain **NOT VERIFIED**.

### Recheck an imported citation — 2026-12-31

Pending and historical candidate updates now offer a read-only recheck against the exact saved project/session revision. The check verifies the stored message binding and quote and shows only a localized matched, unverified or invalid result; it does not edit the candidate, accept it, or authenticate the client label. The local JSONL candidate-import Chromium regression passes **1/1**, covering pending source match, explicit local trust and acceptance, and rechecking the accepted history entry. `npm run check` passes and the browser run's web build completed. A separate protected shared-inbox scenario stopped at fixture setup because `THREADPACK_MCP_TEST_ROOT` was not configured; that scenario remains **NOT VERIFIED**. The run data is synthetic and does not authenticate a client. The earlier setup failure left a 1.96 MB trace and 22 KB error context at `D:\ThreadPack-run-evidence-check-20261231-b782`; the later temporary focus assertion failure left a 3.63 MB trace and 22 KB error context at `D:\ThreadPack-run-evidence-check-20261231-c641`. Host cleanup policy rejected removal, and no alternate deletion method was used. The final passing run left only a 45-byte Playwright metadata file at `D:\ThreadPack-run-accepted-fact-focus-20261231-r1`.

### Focus an accepted fact from update history — 2026-12-31

Opening **Open accepted fact** from a candidate-history card now waits until the Project Memory panel has loaded facts for the exact project and `reloadKey` generation. Previously, a just-accepted fact could be checked against the previous in-memory fact list during refresh and reported missing instead of being focused. The history action now clears stale filters, scrolls to the accepted fact and gives that card DOM focus.

- The local JSONL Chromium flow passes **1/1** through candidate source recheck, explicit trust and acceptance, history recheck, then exact accepted-fact focus; the assertion checks both the target statement and DOM focus. This remains synthetic local evidence, not real WorkBuddy/Codex identity or continuation validation. The protected shared-inbox test is still separately **NOT VERIFIED** because its runner lacked `THREADPACK_MCP_TEST_ROOT`.

### Explain candidate citation recheck failures — 2026-12-31

The candidate citation recheck now maps non-matching source results to localized reason classes (missing message binding/revision, project/source scope mismatch, revision mismatch/integrity, or message/quote mismatch). It shows no filesystem path, raw saved-session content, client token or identity inference. A focused Chromium regression mutates only a synthetic IndexedDB candidate quote, verifies the reason is shown, restores the original quote and verifies the citation matches again.

- `npm run check` passes and the focused Chromium import→pending recheck→synthetic tamper reason→restored match→accept/history focus flow passes **1/1**. This does not establish real external-client identity or continuation.

### Reveal exact citation from update history — 2026-12-31

Accepted, rejected and revoked candidate-history cards now include a collapsed **Citation evidence** disclosure with the saved reference and exact quote. The text is not continuously displayed in the audit list; users expand it when checking provenance. The existing source-session action and read-only binding recheck remain available.

- `npm run check` passes and the focused Chromium flow passes **1/1**, expanding the accepted-history citation and asserting the exact imported quote before rechecking and opening the accepted fact. This is local synthetic evidence and does not authenticate the external client.

### Return the current lease after an idempotent task-claim retry — 2026-12-31

The MCP claim receipt now derives status and expiry from the latest claim event rather than echoing the original event stored under an idempotency key. A client retry after another request renewed the same claim receives the renewed deadline and effective action. Released claims omit an expiry; expired and task-ineligible receipts retain the latest event's deadline only as historical context alongside their explicit inactive state. Client identity remains explicitly unverified.

- The isolated claim-status unit tests pass **2/2**, covering renewal after the original claim, the exact expiry boundary, release, terminal task ineligibility and missing claims; `npm run check` passes. The Windows MCP subprocess integration was not verified in this environment because registry setup was rejected at the ancestor ACL gate before the target assertions. No ACL policy was relaxed. Real WorkBuddy/Codex identity and continuation remain open.

### Recover recent candidate submissions when a receipt is lost — 2026-12-31

Clients with candidate-update permission can now request a bounded list (default 20, maximum 50) of their own recent proposal IDs, idempotency keys and minimal topic/category metadata. The read merges the configured project's inbox with the selected backup snapshot, marks whether an item appears in the inbox, backup or both, and reports a static snapshot time. It excludes candidate statements and citations, other client labels, credentials and external identity claims; a returned proposal ID can be passed to the existing per-submission status tool.

- The isolated history helper suite passes **2/2**, covering merge, limit/continuation, client/project isolation, body privacy and inconsistent identity rejection; TypeScript passes. The Windows MCP subprocess permission/dispatch path remains **NOT VERIFIED** here because the local registry ACL gate blocks setup before the target test. Real client consumption and fresh backup synchronization remain open.

### Recover task claim history after reconnect — 2026-12-31

Task-coordination clients can now recover a bounded history of their own claim/renew/release events after reconnect. Results merge the selected project backup with the update inbox, mark each event's presence, deduplicate identical event IDs, reject conflicting backup/inbox copies and derive current lease state at an explicit evaluation time. Other client labels are excluded, and the response labels the data as untrusted coordination metadata rather than live presence or proof of work.

- The isolated claim-history helper suite passes **2/2**, covering merged history, current renewal/release state, client separation, bounds and conflict rejection; TypeScript passes. The MCP subprocess tool-list/dispatch test is present but remains **NOT VERIFIED** locally because registry setup is stopped by the ancestor ACL gate. Real external-client reconnect behavior and identity remain open.

### Mark task-result revision freshness in handoff snapshots — 2026-12-31

Task continuation exports now retain each submitted result's task revision and compare it with the current task revision from the same project snapshot. Each result is labeled `current`, `stale`, `missing-task` or `unknown`; the static handoff tells clients to refresh and revalidate every result that is not current. Results remain untrusted review data and are neither removed nor accepted automatically.

- The focused Node regression passes **1/1** across current, stale, unknown-revision and missing-task cases; the Chromium context-ZIP export regression passes **1/1** and checks the generated package marks the matching result `current`. TypeScript and `git diff --check` pass. This improves local snapshot clarity only; it does not establish external-client identity or prove result correctness.

### Return task-result revision freshness to MCP clients — 2026-12-31

MCP task-context history and per-proposal status receipts now return each result's submitted task revision, the current snapshot task revision when present, and `taskContextStatus` (`current`, `stale`, `missing-task`, or `unknown`). Tool descriptions tell clients to refresh before relying on any non-current result. Older snapshot results without a submitted revision remain visible as `unknown`; no result is automatically accepted or hidden.

- The focused MCP receipt/history regressions pass **3/3** and TypeScript passes. The exact e3d3 Setup also passes a synthetic packaged MCP initialize/tools/project-context/task-context read smoke. That read-only process has no registered client ID, so the server intentionally omits client-scoped task-result history; asserting the new freshness fields over stdio requires a configured identity and ACL-protected registry fixture. Real WorkBuddy/Codex identity and continuation remain unverified.

### Report bounded handoff omissions — 2026-12-31

Static task-continuation packets still cap claims and task results at 100 items, prioritizing pending results. They now include structured `omittedCounts` in `TASK_CONTINUATION.md` and `taskCoordinationOmittedCounts` in the opt-in context ZIP, plus an instruction that a nonzero count makes absence inconclusive. The export remains bounded and does not silently imply that omitted history does not exist.

- Focused export regressions pass **2/2**, covering explicit opt-in, the 100-item caps and omission counts; TypeScript passes. No browser, full-suite, package or real-client verification was run for this slice.

### Persist local MCP paths per project — 2026-12-31

The setup guide now restores the optional client-configuration and connection-log paths per project and client type from local browser storage, reducing repeated setup entry without reusing Codex paths for WorkBuddy. An additional checkbox lets users opt into remembering the project backup path locally; the default leaves it unpersisted. Client tokens and registry paths are never saved by this flow. The UI states this boundary in all five supported locales. Stored values are bounded, malformed values are ignored, project/client IDs are isolated, and clearing saved values removes that entry.

- The path-storage unit regressions pass **3/3**, TypeScript passes, `git diff --check` passes, and the focused Chromium setup-guide reload regression passes **1/1**, covering default-off backup-path persistence, explicit opt-in and reload restoration. Real client configuration consumption remains unverified.

### Remember the selected MCP setup client per project — 2026-12-31

The setup guide now remembers the selected client target (Codex, WorkBuddy, Claude Code or Generic) per project, so reopening the guide does not silently switch back to Codex. Each target continues to use its own separately stored configuration and connection-log paths. Unknown stored values are ignored; no credentials or registry paths are included.

- The MCP setup-path helper suite passes **4/4**, TypeScript passes, and the focused Chromium reload regression passes **1/1**, covering WorkBuddy target plus its project/client-specific paths. Real external client configuration consumption remains unverified.

### Ignore stale local client-config check receipts — 2026-12-31

The desktop setup guide now binds each local MCP configuration-check response to the project, selected client, launch mode and exact backup/config/log paths used to start the check. If any input changes while the host check is pending, its late success or failure is ignored instead of being presented as a result for the new inputs. This does not change or authenticate the external client's configuration.

- TypeScript and `git diff --check` pass. A focused Chromium delayed-response regression passes **1/1**, changing the config path while its check is pending and confirming the stale receipt cannot restore a ready state. Real client configuration consumption remains unverified.

### Clear local MCP setup preferences when a project is deleted — 2026-12-31

After an explicit project deletion succeeds, ThreadPack removes that project's locally remembered client target and per-client config/connection-log paths, including an opted-in backup path, plus its task-fingerprint cursors and managed-probe baselines. Other projects' preferences remain untouched. Storage denial is best-effort and cannot turn a successful database deletion into a reported failure.

- MCP setup-path regressions pass **6/6**, including per-project isolation, task/probe state and unavailable storage; TypeScript and `git diff --check` pass. The Chromium project-deletion flow passes **1/1**, verifying the saved setup values disappear with the deleted project.

### Bind repeated desktop checks to request generations and exact project keys — 2026-12-31

Desktop configuration checks and read-only probes now invalidate previous request generations when their inputs change, even if a path later returns to its original value. Late receipts cannot replace a newer pending result; a current failure can still be retried successfully. Changing the generated launch configuration also invalidates prior checks. These are local host checks, not external-client authentication.

Project cleanup now uses the same task-anchor key constructor as the writer, including its encoded namespace. Legacy probe-baseline keys are matched at the final client delimiter rather than by a project prefix, preserving neighboring project IDs such as `project`, `project:one` and `project:one:two`. The five-language deletion confirmation explains the local MCP state cleanup while retaining the existing shared-file and trust-anchor warnings.

- Setup-storage unit tests pass **7/7**, TypeScript and the isolated Web build pass. Focused Chromium regressions pass **3/3**: both A-to-B-to-A delayed-response/retry flows and deletion of production-format cursor keys while preserving another project's keys. Full suites, new Windows packages and real WorkBuddy/Codex consumption were not verified for this slice.

### Prefer the installed desktop MCP service in setup — 2026-12-31

When the desktop host exposes launch-configuration detection, the setup guide starts in desktop mode and keeps config export disabled until that detection completes. A valid bundled launch entry needs no separate Node.js or ThreadPack CLI installation, and the first setup step now explains that route in all five UI languages. If detection returns no valid entry or fails, the guide falls back to CLI with a local availability notice; choosing CLI while detection is pending is not overridden by a late successful response. Browser and single-file Portable MCP boundaries are unchanged. No client settings are modified automatically.

- TypeScript and the isolated Web build pass. The focused Chromium detection flows pass **4/4**, covering valid installed host, explicit CLI choice during detection, unavailable entry and detection failure. These use a synthetic desktop bridge, not an exact installed-package or real-client acceptance run.

### Remember launch mode per project and client — 2026-12-31

The guide stores explicit CLI/desktop choices alongside the local project/client setup, so an advanced CLI selection survives closing and reopening the guide without changing another client's preference. Automatic CLI fallback after a missing or failed desktop runtime is not stored as a user preference; the next guide opening can retry the bundled route. Removing the project also removes its saved launch modes.

- MCP setup storage tests pass **8/8**, TypeScript passes, and focused Chromium regressions pass **5/5** for installed detection, explicit CLI selection during pending detection, unavailable/failed runtime, and per-project/per-client preference restoration. These are synthetic host-bridge checks; exact package and real external-client behavior remain unverified.

### MCP credential manager permission boundary — 2026-12-31

The MCP credential manager now displays a localized notice that its candidate-update and task-coordination switches limit only ThreadPack MCP tools. They do not sandbox the external client's native local-file access or other MCP servers; those permissions must be configured in the client separately. This improves the security boundary shown at the point where users manage credentials, but does not enforce external-client permissions or close the WorkBuddy local-file-access P1.

- `npm run check` passes and the focused Chromium manager notice regression passes **1/1**. No package was rebuilt for this UI-only slice; real WorkBuddy/Codex configuration and access remain unverified.

### Task continuation copy without context generation — 2026-12-31

The standalone task-continuation copy action is now available before generating the separate AI memory-context text. It reads a fresh project snapshot and exports the same untrusted, bounded task coordination document; the context-generation and optional ZIP flows remain separate.

- `npm run check` passes. The focused Chromium project-without-facts flow passes **1/1**, copying task continuation before building the AI context and then continuing through the existing context-package checks. Real external-client consumption remains unverified.

### Direct task-continuation download — 2026-12-31

The standalone task-continuation action now supports both clipboard copy and a direct `TASK_CONTINUATION.md` download before AI context generation. Both use the same fresh snapshot builder and retain project-switch protection, reducing dependence on clipboard access without duplicating task-data validation.

- `npm run check` passes. The focused Chromium project-without-facts flow passes **1/1**, verifying the downloaded filename and untrusted task-document content before continuing through the existing copy/context-pack checks. No current-source Windows package was rebuilt; real WorkBuddy/Codex consumption remains unverified.

### Download a single task claim snapshot — 2026-12-31

Project coordination cards now offer a direct `threadpack-task-snapshot.json` download alongside copy for one task claim. Both actions use the same fresh claim lookup and match task, claim and client before building the versioned untrusted JSON snapshot. Clipboard denial still preserves the manual-copy fallback after a download.

- `npm run check` passes and the focused Chromium task-claim handoff regression passes **1/1**, verifying the downloaded filename, expired-lease state, observation time and retained copy fallback. No current-source Windows package was rebuilt; real-client identity and continuation remain unverified.

### Task-snapshot sharing disclosure — 2026-12-31

The project task-coordination note now tells users that task snapshots may contain task statements and client labels and should be reviewed before sharing. This is a point-of-use disclosure, not content redaction, account verification or proof that task data is safe for an external provider.

- `npm run check` passes and the focused Chromium task-claim handoff regression passes **1/1**, verifying the warning remains visible alongside the fresh snapshot download and clipboard fallback. The current-source Windows package has not been rebuilt with this notice; real-client identity and continuation remain unverified.

### Task continuation lifecycle metadata — 2026-12-31

Task-result snapshots now carry the current task fact's stored memory status and, when present, its local confirmation-trust label alongside revision freshness. `taskContextStatus: current` continues to mean only that submitted and current task revisions match; the Markdown now states that lifecycle/trust labels are local metadata, not recipient-verifiable truth or identity. This lets a receiving client distinguish a revision-current result from one tied to an expired or otherwise terminal task without changing the existing freshness contract.

- The focused Node regression passes **1/1** with a revision-matching expired/revoked task and verifies both metadata fields; `npm run check` passes. No browser suite or external client was run. The latest Setup/Portable artifacts were built from `5933c200` and include these static task-snapshot fields; they remain unsigned build/hash-only candidates.

### Live MCP task-result lifecycle metadata — 2026-12-31

The live MCP task-result receipt now exposes the same `currentTaskMemoryStatus` and optional `currentTaskConfirmationTrust` fields as static task-continuation snapshots. A revision match remains a separate fact from task lifecycle and local confirmation trust, and those labels are not identity or truth proof.

- The focused MCP receipt tests pass **2/2** and `npm run check` passes. No external MCP client or packaged runtime was exercised. The latest Setup/Portable artifacts were built from `5933c200` before this MCP change, so these exact packages do not include the live receipt fields.

### Include current task progress in live MCP receipts — 2027-01-01

Live MCP update-status receipts now expose the current linked task's `taskState` separately from the submitted result's requested state. The task state accompanies the current revision, memory status and optional local confirmation-trust label, matching the static handoff snapshot while keeping these local fields distinct from client identity or factual proof.

- The two focused MCP receipt regressions pass **2/2**, `npm run check` passes and `git diff --check` passes. No external client or packaged runtime was rerun. Current Setup/Portable artifacts and the Setup smoke above predate this source increment.

### Plain-text MCP receipt task metadata — 2027-01-01

The `threadpack_project_update_status` text response now includes the current linked task progress, stored memory status and local confirmation-trust labels when available. It uses a strict enum allowlist and repeats that these local snapshot labels do not prove client identity or factual truth, so MCP clients that surface only text receive the same bounded state summary as clients reading structured content.

- Two focused MCP receipt tests pass **2/2**, including enum rejection; `npm run check` and `git diff --check` pass. No external client or packaged runtime was run. Current Setup/Portable artifacts predate this text response update.

### Explain task-result freshness in plain text — 2027-01-01

The MCP status text now describes all four task freshness outcomes. `current` explicitly means the submitted revision equals the current shared task revision; `stale` includes both revisions when available; `missing-task` and `unknown` tell the client to refresh task context before relying on the result. This keeps the text-only path aligned with the structured fields without treating a revision match as trust or identity proof.

- The focused MCP receipt regression passes **2/2**, covering current, stale, missing-task and unknown wording; typecheck and diff check pass. No external client or packaged runtime was exercised; the existing Windows packages predate this wording update.

### Cover the complete MCP receipt text assembly — 2027-01-01

Freshness, task-metadata and review-note text are now composed by one pure `projectUpdateStatusReceiptText` helper used by the live MCP handler. This gives the text-only response a direct regression boundary for current-task metadata and absent-snapshot behavior instead of testing only its fragments.

- The focused MCP receipt test passes **1/1** and asserts composed current-revision/task-metadata wording plus the no-update path; `npm run check` and `git diff --check` pass. No external client or packaged runtime was exercised; current Setup/Portable artifacts predate this change.

### Surface stale task-result revisions in claim history — 2027-01-01

The per-claim task history summary now reuses the existing submitted/current task revision comparison. When the latest result on a claim was submitted against an older task revision, the claim card displays the same localized stale-revision warning already used in the candidate review card. This puts the warning on the user's claim-history path rather than requiring them to find the update card separately.

- `npm run check` passes, `tests/task-update-review.test.ts` passes **6/6**, and `git diff --check` passes. The coordination browser scenario now asserts this notice but was **NOT RUN** for this slice because its known trust-identity setup blocker occurs before the coordinated candidate assertions. Real-client rendering remains unverified.

### Isolated claim-history stale-revision UI regression — 2027-01-01

A focused Chromium test now seeds one local task fact at revision 8, a matching client claim at revision 8, and its latest pending result at revision 7. After reopening the project library, the claim-history section visibly states that the result was submitted for v7 while the task is now v8 and asks the user to review fresh progress. The test does not depend on the shared-file handle or trust-identity setup used by the longer coordination scenario.

- The isolated Chromium regression passes **1/1**; `npm run check` and `git diff --check` pass. This is a synthetic local UI test, not real WorkBuddy/Codex rendering or identity acceptance. The longer coordination E2E remains unverified beyond its existing fixture boundary.

### Safely review a pasted CLI MCP check result — 2027-01-01

The MCP setup guide now accepts the bounded JSON emitted by `threadpack mcp --check` and renders only allowlisted status, counts, access switches, known tool names and diagnostic codes. It omits project IDs, paths, client labels, credential data, connection logs and unknown fields. The pasted text stays in tab memory, is cleared after a valid review, and is discarded when the generated configuration changes. The UI explicitly states that the pasted report is unauthenticated and does not prove an external client connection.

- Parser regression **3/3**, focused Chromium UI regression **1/1**, `npm run check` and `git diff --check` pass. No live CLI process or real WorkBuddy/Codex behavior was exercised. The later `aa79f9e0` Setup/Portable refresh includes this viewer; exact Portable smoke passes separately, while Setup runtime smoke remains unrun.

### Route clear CLI check failures to the relevant path — 2027-01-01

When a pasted check receipt contains an unambiguous missing/invalid project-backup diagnostic, the setup guide can focus the backup path field; an invalid update-inbox diagnostic focuses the inbox path field. Ambiguous missing-file and authentication errors do not guess which field should change. No path from the pasted receipt is displayed or applied automatically.

- Result parser and recovery mapping tests pass **4/4**, focused Chromium regression passes **1/1**, and TypeScript, Web build and `git diff --check` pass. No live CLI process or external client was exercised. The `dc4fab14` Windows packages include these recovery-focus buttons; exact Portable smoke passed separately, while Setup runtime smoke remains unrun.

### Report local credential status without claiming external identity — 2027-01-01

The pasted CLI check summary now reports whether that process authenticated a ThreadPack-registered local credential, or whether the result did not configure/report one. It omits the principal ID, client label and token, and explicitly says this status does not verify the external client account or user.

- Parser tests pass **5/5**, focused Chromium UI regression **1/1**, TypeScript and Web build pass. No live CLI process or external client was exercised. The `394e7bd6` Windows packages include this status field; exact Portable smoke passes separately, while Setup runtime smoke remains unrun.

### Emit structured, redacted `mcp --check` failure receipts — 2027-01-01

When `threadpack mcp --check` fails, the CLI now emits a single JSON failure receipt on stdout with only `status`, `transport` and one allowlisted diagnostic code. It does not echo the backup/inbox path or raw exception text to stderr. Missing-file, invalid-backup, project-scope and invalid-inbox failures map to codes already understood by the local recovery viewer; unknown failures reduce to `CHECK_FAILED`.

- A focused test spawns the actual CLI and verifies missing argument, missing file, invalid backup, project mismatch and invalid inbox; it also checks nonzero exit, valid JSON-only stdout, empty stderr and path omission. The focused test passes **1/1**; TypeScript and `git diff --check` passed for the implementation commit. No full MCP suite or external client was exercised. Windows packages from `59ff0820` include the CLI failure receipt; exact Portable smoke passes separately, while Setup runtime smoke remains unrun.

### Route a missing backup to its exact local field — 2027-01-01

When the operating-system `ENOENT` path matches the explicit `--backup` argument, the CLI now returns `BACKUP_NOT_FOUND` instead of an ambiguous `FILE_NOT_FOUND`. The path itself remains absent from the JSON. The setup guide maps that code to the backup field; unrelated missing files continue to use the generic code rather than guessing.

- The focused actual-CLI regression passes **1/1**, parser/recovery tests pass **5/5**, focused Chromium UI passes **1/1**, and TypeScript/Web build pass. Windows packages from `a6c79929` include this specific failure code and focus action; exact Portable smoke passes separately, while Setup runtime smoke remains unrun.

### Explain allowlisted MCP check failure codes — 2027-01-01

The pasted check-result panel now gives localized guidance for missing backup, generic missing file, inaccessible file, project mismatch, invalid backup, invalid inbox, missing backup argument and local credential authentication failures. Guidance does not reuse or display a path from the receipt; path focus remains limited to explicit unambiguous codes.

- `tests/mcp-check-result.test.ts` passes **5/5**, TypeScript and Web build pass, and the focused Chromium receipt workflow passes **1/1**, asserting backup/inbox guidance alongside field focus. Windows packages from `1a1d9bfc` include these explanations; exact Portable smoke passes separately, while Setup runtime smoke remains unrun.

### Open the credential manager from an authentication failure receipt — 2027-01-01

An explicitly allowlisted `CLIENT_AUTHENTICATION_FAILED` receipt now offers a direct action to open, scroll to and focus the current project's registered-client manager. Requests are project-scoped and use monotonic IDs, so switching projects discards stale navigation and repeated actions remain usable. No receipt path, token or diagnostic message is copied into the manager; the existing redacted guidance is preserved.

- The focused Chromium receipt regression passes **1/1**, including closing and reopening the manager from the same receipt; the existing parser regression passes **5/5**, and the Playwright web-server build passes TypeScript and production Web compilation. This local UI flow does not verify real WorkBuddy/Codex identity, configuration loading or tool calls.

### Copy a redacted pasted MCP check summary — 2027-01-01

The reviewed receipt now has a copy action that serializes only the parser's allowlisted result object, not the pasted source. A failed authentication receipt copies only its known status and diagnostic code; paths, IDs, tokens, messages and unrecognized fields remain excluded. Clipboard success/failure is shown locally.

- The focused Chromium regression verifies both ready and authentication-failure copies omit private sentinels, and that the auth failure serializes only `{ status, code }`. The browser fixture stubs clipboard writes; native OS clipboard behavior and external-client identity remain unverified.

### Reject collaboration writes prepared from a stale backup — 2027-01-01

New MCP task claims and candidate updates are now checked against the exact backup file snapshot read for the request while holding the inbox lock. If the backup changes before a new append, ThreadPack returns a bounded refresh-and-retry error and leaves the inbox untouched. Task-result submissions use the same guarded update append path; idempotent retries of an already recorded request retain their existing receipt behavior.

- The focused Windows MCP regressions pass **2/2**, covering a stale task claim and a stale general candidate after the backup changes at inbox-lock acquisition; both assert the refreshed backup is retained and no inbox record is created. `npm run check` and `git diff --check` pass. The dedicated task-result entry uses the same guarded append path but has no separate race fixture. Real external clients and hosted Windows CI remain unverified.

### Resume full task-result history after reconnect — 2027-01-03

The existing MCP task-context tool now accepts an optional bounded result-history page (resultLimit, resultOffset, resultHistorySnapshot) while preserving the default capped response. It combines task-matched results from the selected backup with matching candidate submissions still in the update inbox, scoped to the configured client and task. Inbox-only rows are explicitly marked in-inbox and not-in-backup-snapshot; an ID appearing in both sources is merged and uses the saved review status rather than creating a duplicate or implying a pending item was accepted. All result text remains a bounded untrusted preview, and changed visible history restarts from offset 0.

- Task-result history helper regressions pass **4/4**, including inbox-only pending results, backup/inbox deduplication and claim-identity conflict rejection; equal-timestamp ordering between the legacy latest receipt and new first page also remains covered. Claim/update history regressions pass **5/5**. The Windows MCP stdio route regression passes **1/1** with THREADPACK_MCP_TEST_ROOT set to the current user profile, covering the pending inbox row, snapshot restart, task list and other-client isolation. TypeScript and diff whitespace checks pass. This is a synthetic local-client path, not live synchronization or real WorkBuddy/Codex acceptance.

### Open the latest task result from its claim — 2027-01-03

Each task-claim card now offers a direct jump to the newest result matching the exact task, claim and client. The jump scrolls to and focuses the existing review/history card; pending, accepted and other terminal review states remain unchanged. This improves local review navigation without changing trust or acceptance semantics.

- `npm run check` passes and the focused Chromium task-claim handoff regression passes **1/1**, including exact result-card focus. This is a synthetic local fixture; real WorkBuddy/Codex result submission and continuation remain unverified.
