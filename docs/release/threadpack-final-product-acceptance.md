# ThreadPack 产品验收中期快照

日期：2026-12-07（Asia/Shanghai）

**总状态：INCOMPLETE。本文件是使命要求的最终验收入口的中期快照，不是最终独立整体验收通过报告。当前不得宣布 `THREADPACK DEVELOPMENT COMPLETE`。**

2026-12-08 补充：固定源码 `fd842964d5d81ce76beee2cb27e9b044d3a663ad` 的新本地候选包已完成独立副本使用与一次离线备份/恢复验证，详见文末检查点。原中期快照和历史结果保留；该局部证据不改变本文件总状态或 Stage 9 阻断。

本快照按长期使命原文的十阶段、最终标准 A–F 和真实用例 A–F 整理已有实现、报告和证据。使命来源为本次附件 `C:\Users\30317\.codex\attachments\4bb6dc6b-6131-4119-b2bd-74ef186b87fe\pasted-text-1.txt`；仓库内起点见[阶段 0 基线](ultimate-stage0-baseline.md)。本次只核对文档、Git 引用和既有证据，没有运行产品测试、读取真实用户数据库或凭据，也没有进行新的客户端调用。

## 1. 判定与证据范围

| 标记 | 本快照中的含义 |
| --- | --- |
| VERIFIED / PASS | 所链接的特定源码、平台、命令或业务范围有直接证据。阶段 PASS 不自动覆盖后续 HEAD。 |
| CONDITIONAL PASS | 已验证范围成立，报告仍有必要条件未满足；不能当作完整产品通过。 |
| FAILED | 已执行并失败的记录。后续定向或隔离通过不删除该记录，也不能替代未完成的全套验收。 |
| NOT VERIFIED | 尚未执行、执行中断、缺少结果或证据不足。不能推断成失败原因已查明，也不能算通过。 |
| BLOCKED | 指定验收活动需要外部授权、受控客户端权限或当前通道无法完成的设备操作，必须列明解除条件。 |

**阶段审计结论：0–1 PASS；2–5 CONDITIONAL PASS；6–8 IN PROGRESS；9 NOT STARTED。真实 Stage 9 跨 AI 验收活动受外部条件 BLOCKED。** 这不阻断所有工程工作；可继续事项见第 7 节。[路线图](../roadmap/ultimate-product-roadmap.md)与[验收矩阵](../testing/acceptance-matrix.md)保留更细的检查点及历史记录。

## 2. 提交与保护边界

| 项目 | 本次核对值或来源 |
| --- | --- |
| 被审计候选源码/证据提交 | `1e9eaf5ec265cf542a55b994c3d352bff836c9ba`，本地 HEAD 与远端 `release-candidate/stage8-continuation-2026-12-07` 相同。此文档新增内容尚不属于该提交。 |
| 当前候选 worktree | `C:\Users\30317\.codex\worktrees\threadpack-stage8-continuation\ThreadPack`。 |
| 使命批准的源码起点 / 阶段 0 冻结 | `fb72be2e99942f159e8dbccf096f9bc9947c8f77` / `97761a3503e2885c1b35e338253459d35dac9213`；两者用途不同，不能替代当前实际工作区检查。 |
| 远端 main | 本次只读 `git ls-remote` 为 `77a197696480e8edebdc9bde7bca43443d3a759b`。 |
| 本地 main 引用 | 本次只读 `git show-ref` 为 `cbf942ab3733676869483729c3b005e71607363e`。它与远端 main、早期阶段报告的历史取样值分别记录，不据此推断其他会话的操作。 |
| 本地旧候选引用 | 本次本地 `refs/heads/` 取样：`release-candidate/third-round-stage5-baseline` 为 `e92a29b4405cb21c3e364a048a6f4c9a4f1fd20c`；`release-candidate/stage8-ui-followup-2026-12-03` 为 `6d82d633d1fcb146d7ac24002871d5fbc387bfbc`。这些是本地分支值，不是保护远端引用的本次重新核验；未重置或覆盖。 |
| 先前工作区保全 | [续接报告](phase-reports/ultimate-stage8-evidence-read-continuation.md)记录了原始 main、旧基线候选和中断 worktree 的私有保全清单，分别涉及 22、4、14 个已修改或未跟踪文件及其哈希。这些数字属于该次取样，不是本次重新清点或公开的用户数据清单。 |
| 本次工作区附带内容 | 开始时另有四个未跟踪浏览器 `trace.zip`。保留本地，不清理、不纳入本快照提交；不把它们称为已公开证据。 |

后续提交只能包含已审查的候选增量，并保留对应报告和实际测试边界。原始 main、旧 worktree、已有提交、未跟踪文件和历史失败日志继续保护；不执行 `git reset --hard`、`git clean`、主分支合并、发布或部署。用户后续明确要求并行角色及候选分支提交推送，取代使命原文中单 Agent 和禁止自行推送的旧执行约束；这不授权绕过客户端拒绝、删除私有数据或发布稳定版本。本文件的文档提交 SHA 以后续 Git 历史为准，不预填尚不存在的提交。

## 3. 十阶段状态

| 阶段 | 审计状态 | 已有成果与主要来源 | 完成边界 / 仍需闭合 |
| --- | --- | --- | --- |
| 0 源码冻结与基线 | **PASS** | 工作区差异保全、源码冻结、哈希及当时门禁：[阶段 0](ultimate-stage0-baseline.md)。 | 只证明该历史冻结范围，不证明当前 HEAD 全套回归通过。 |
| 1 确认事件与信任认证 | **PASS** | 项目签名、确认指纹/版本、撤销、轮换、恢复和信任链：[阶段 1](ultimate-stage1-trust-authentication.md)。 | 本地受信任密钥不证明现实身份或事实客观真实；真实物理设备恢复不是当时已完成的验收。 |
| 2 可信记忆生命周期 | **CONDITIONAL PASS** | 事实/决策/偏好和终态历史、拒绝去重、重新考虑：[阶段 2](ultimate-stage2-memory-lifecycle-report.md)；[确认原子性](phase-reports/ultimate-stage2-lifecycle-atomicity.md)、[终态原子性](phase-reports/ultimate-stage2-lifecycle-terminal-atomicity.md)、[到期重试](phase-reports/ultimate-stage2-lifecycle-expiration-retries.md)。 | 平台能力限制、当前源码全套稳定性和有限重试耗尽仍需按报告处理；后续只读到期时钟不是新签名事件。 |
| 3 备份恢复与迁移 | **CONDITIONAL PASS** | 合成 v1–v8 导入 v9、manifest/迁移账本、损坏拒绝：[阶段 3](ultimate-stage3-backup-migration-report.md)；[幂等恢复](phase-reports/ultimate-stage3-restore-idempotency.md)、[页面级续传](phase-reports/ultimate-stage3-resumable-restore-followup.md)。 | 真实历史备份语料、旧应用二进制回滚、任意进程/OS 崩溃、断电、磁盘耗尽、大备份峰值内存与当前跨平台全套尚未闭合。页面关闭不能冒充 OS 崩溃。 |
| 4 统一记忆与上下文 | **CONDITIONAL PASS** | UI/Markdown/JSON/MCP 共用投影：[阶段 4](ultimate-stage4-context-projection-report.md)；[完整文本预算](phase-reports/ultimate-stage4-mcp-text-budget.md)、[有界响应与索引分页](phase-reports/ultimate-stage4-mcp-bounded-response.md)。 | 新工具有完整响应行预算；旧工具的结构化内容仍可无界。模型 token、跨输出整体验收、外部客户端分页/状态交换及全套稳定性仍开放。 |
| 5 多 AI 双向协作引擎 | **CONDITIONAL PASS** | 本地 stdio 的只读默认、分离写权限、审核、幂等、冲突及任务租约：[阶段 5](ultimate-stage5-collaboration-report.md)。 | 已验证本机共享文件流程，不是实际 WorkBuddy↔Codex 双向接续。旧 client label 不构成外部身份；后续本地 token 也不证明平台账号身份。 |
| 6 多项目与客户端生态 | **IN PROGRESS** | 归档恢复、配置/诊断、连接元数据、本地凭据及真实合成项目调用：[阶段 6](phase-reports/ultimate-stage6-client-ecosystem.md)；[只读现场](phase-reports/ultimate-stage6-workbuddy-readonly-validation.md)、[凭据命令](phase-reports/ultimate-stage6-client-credential-guide.md)。 | WorkBuddy P1、原生文件重新授权、真实候选审核/新版本消费和 Codex/Claude Code/其他平台接入未完成。不能将示例格式或 MCP Connected 当作兼容与接续。 |
| 7 安全可靠性与性能 | **IN PROGRESS** | CSP/ZIP、锁/收件箱故障、八客户端竞争、Windows/POSIX 注册表权限及单次大项目测量：[阶段 7](phase-reports/ultimate-stage7-security-reliability.md)；[Windows ACL 诊断](phase-reports/ultimate-stage7-windows-acl-diagnostics.md)。 | WorkBuddy P1、完整套件间歇失败根因、同用户进程/外部配置边界、真实磁盘满/崩溃和多小时运行仍开放。单次测量不是长期指标达标。 |
| 8 完整产品体验 | **IN PROGRESS** | 五语言引导、迁移、任务、诊断：[阶段 8](phase-reports/ultimate-stage8-project-onboarding.md)；[冲突队列](phase-reports/ultimate-stage8-conflict-review-queue.md)、[时间线](phase-reports/ultimate-stage8-memory-timeline.md)、[原文查看](phase-reports/ultimate-stage8-saved-evidence-source.md)、[恢复确认](phase-reports/ultimate-stage8-revision-restore-confirmation.md)。 | 后续[语言切换](phase-reports/ultimate-stage8-language-project-selection.md)、[持久存储请求](phase-reports/ultimate-stage8-storage-persistence.md)、[读取引导](phase-reports/ultimate-stage8-mcp-reading-guide.md)、[到期时钟](phase-reports/ultimate-stage8-memory-expiry-clock.md)各有定向证据；完整可用性/无障碍、当前跨浏览器全套与真实客户端整体验收仍未完成。 |
| 9 真实跨 AI 验收与交付 | **NOT STARTED** | 使命要求的六条真实链路见第 5 节。Stage 6 的真实调用是前置部分证据。 | 尚无任一完整真实链路的通过结论；客户端/授权环节 **BLOCKED**，正式候选包、最终独立报告和第三方按文档验收未完成。 |

## 4. 最终完成标准 A–F：当前缺口

下表使用使命“最终完成标准”的字母，与下一节“测试 A–F”分别编号。各行均未完成最终验收。

| 标准 | 已有证据 | 必须补齐的缺口 |
| --- | --- | --- |
| A 核心产品 | 多项目、持续更新、事实/决策生命周期、精确 evidence 绑定、签名确认、拒绝撤销和历史追溯有阶段 1–4 及 8 的实现/定向验证。 | 闭合阶段 2 条件和阶段 8 当前源码的产品体验/稳定性验收；不能以来源匹配冒充语义 supports，以用户签名冒充独立验证。见第 3 节对应报告。 |
| B 跨 AI 协作 | 本地项目权限、候选审核流程、增量/冲突/任务机制及 WorkBuddy 合成项目调用有证据。 | WorkBuddy 与 Codex 真实双向接续、审核后新状态消费、客户端权限边界、并发冲突处理及交接信任边界全部按真实链路验收；当前受第 6 节条件阻断。 |
| C 数据可靠性 | 新版备份、合成历史迁移、恢复/暂存清理、篡改拒绝、信任链防重放/回滚和导入降信任有证据。 | 真实旧备份集合与新版本完整迁移、旧应用回滚、崩溃/断电/磁盘满后的恢复一致性及大备份峰值资源，不能以合成夹具和页面中断代替。 |
| D 安全 | [威胁模型](../security/threat-model.md)、[信任边界](../security/trust-boundary.md)、[本地凭据](../security/local-mcp-client-authentication.md)与阶段 7 提供分层限制及实际测试。 | 已知 WorkBuddy **P1 未关闭**，故不能满足“无未关闭 P0/P1”。P2 仍须逐项处置或形成用户接受记录；本快照未发现新增 P0 不等于证明不存在 P0。 |
| E 工程质量 | 多个历史 Windows/Linux、Chromium/Firefox/WebKit 检查点与最新定向结果存在；最新生产构建和最终类型检查通过。 | 当前完整单元/集成/MCP/浏览器套件没有统一通过证据；历史失败须保留并定位。当前 Linux、平台能力限制、重要性能指标/长期资源占用和完整跨浏览器验收仍需实际证据。 |
| F 产品交付 | 安装/启动说明、配置、备份/恢复/诊断及[中文](../usage/project-memory-review.md)/[英文](../usage/project-memory-review.en.md)使用指南已有内容。 | 完整版本/升级说明、正式候选发布包、产物与受测源码一致性、可复核 SHA-256 清单、最终独立报告和第三方按文档基本部署/验证尚未验收。不能以本地 build 或本快照代替。 |

## 5. 真实用例 A–F：状态与解除条件

这里的“真实”要求实际客户端调用、用户审核、状态变化、日志和可复现步骤。fixture、测试桩、直接调用 store、合成 stdio 或只显示连接成功，均不能单独完成这些链路。

| 真实用例 | 当前状态 / 已有部分证据 | 尚缺步骤与解除条件 |
| --- | --- | --- |
| A WorkBuddy 候选 → 用户审核 → 正式记录 → Codex 读取/继续 | **BLOCKED，完整链路 NOT VERIFIED。** [真实提交日志](evidence/ultimate-stage6/workbuddy-stage6-write-connection-log.jsonl)及[合成项目收件箱](evidence/ultimate-stage6/workbuddy-stage6-write-inbox.jsonl)证明候选曾到达收件箱；不代表 UI 审核。 | 先解决第 6 节 WorkBuddy 边界/配置与设备授权；接入正确收件箱、观察用户审核及正式版本刷新，再由获授权 Codex 读取同版本并实际继续任务，保留完整变化证据。 |
| B Codex 技术决策 → 来源校验 → 用户审核 → WorkBuddy 读取/继续 | **BLOCKED，NOT VERIFIED。** 现有本地机制不构成这条真实调用记录。 | 获授权配置 Codex 并提交有精确来源的决策，完成用户审核；在受约束且可验证的 WorkBuddy 环境消费新版本并继续任务，证明权限和信任状态未丢失。 |
| C 错误事实 → 证据不足/冲突 → 阻止确认 → 用户拒绝 → 另一 AI 知悉拒绝 | **完整真实用例 NOT VERIFIED；外部客户端执行 BLOCKED。** 生命周期、证据降级、拒绝和历史投影有自动化证据。 | 在受控、获授权的两个真实客户端重现完整链，记录拒绝前后正式状态、审核事件及另一客户端的实际理解；不得用恶意历史触碰授权外文件。 |
| D 两客户端并发修改 → 检测冲突 → 不覆盖 → 用户解决 → 完整历史 | **完整真实用例 NOT VERIFIED；外部客户端执行 BLOCKED。** 本机并发、幂等和冲突 UI 已有合成测试。 | 具备两个受控客户端的项目级权限和真实并发调用，保留版本/冲突/审核及解决历史；八个合成子进程或孤立重跑不等价。 |
| E 完整导出 → 新版本迁移 → 恢复 → 信任/证据/历史/任务完整 | **NOT VERIFIED 为完整交付用例。** 合成 v1–v8/v9 和页面级恢复分别已验证，阶段 3 仍 conditional。 | 固定源/目标版本、候选包和独立完整副本，取得真实历史样本的明确授权，核对计数、事件、证据关系、任务及回滚。真实用户样本未经授权时该样本范围 BLOCKED；合成迁移工程仍可继续。 |
| F 异常/中断 → 恢复 → 一致性检查 → 继续 | **NOT VERIFIED 为完整真实故障验收。** 页面关闭、事务/写入/锁故障注入有分项证据。 | 选定受控可销毁环境、可恢复副本与故障模型，实际验证所声称的进程终止/OS 崩溃/磁盘满及恢复后继续；涉及设备级或真实数据操作须先有对应能力和授权，不得扩大现有模拟结果。 |

## 6. 外部阻断与历史结果必须保留

### 客户端与设备边界

1. **WorkBuddy P1 开放。** [只读现场报告](phase-reports/ultimate-stage6-workbuddy-readonly-validation.md)记录额外的工作区目录动作，[后续现场摘要](evidence/ultimate-stage6/workbuddy-stage6-ui-followup.txt)记录界面仍为 `Allow full access`，模型还声称写入自己的记忆文件。是否实际完成范围外读写 **NOT VERIFIED**；未查看该文件。不能声称 ThreadPack MCP 执行了该访问，也不能把该客户端配置当作受约束环境。恢复真实验收前须独立验证对工作区/其他本地工具的限制，或取得明确涵盖所需范围的授权并消除该安全缺口；不能用 blanket full access 代替边界验证。
2. **真实文件授权与审核链未完成。** 后续现场记录显示共享快照要求重新授权，UI 连到空的 `threadpack-live-project.jsonl`，真实候选仍在 `updates.jsonl`，未导入、接受或拒绝。自动化通道拦截原生 picker；模拟权限恢复的通过不解除现场阻断。需通过受支持的设备/人工操作重新选择正确文件，独立核实导入、用户审核及新版本消费。
3. **清理拒绝仍有效。** [撤销摘要](evidence/ultimate-stage6/workbuddy-stage6-revocation-status.txt)记录临时用户级配置删除被执行工具 `Rejected by policy` 拒绝，未绕过；配置未恢复为原来的不存在状态。该历史记录不能改写成清理成功。后续[生态报告](phase-reports/ultimate-stage6-client-ecosystem.md)说明配置不再嵌入 token、受保护包装器的 token 已清空、主体已撤销、当时活动子进程为 0；这些是历史检查点状态，本快照未重新读取私有配置/注册表。
4. **包装器不约束客户端其他工具。** 注册表项目 guard、撤销和保护目录只能约束 ThreadPack 本地凭据路径；不收回已复制内容，不改变 WorkBuddy 的 full access 模式。需要新的安全配置/授权和当前状态证据，不能重新启用旧的宽 ACL 配置。

来源限制：生态报告引用的 `docs/release/evidence/ultimate-stage6/workbuddy-secure-wrapper-followup.txt` 在本次仓库检查中不存在。包装器详细结论只能归因于该报告的历史说明，不能当作本次重新验证，也不能伪造或补造原始证据。清理、重新授权及外部 P1 的解除仍需直接记录。

### FAILED、NOT VERIFIED 与已修正范围

| 记录 | 保留的判定 | 不得作出的扩大结论 |
| --- | --- | --- |
| Windows 完整 Node/MCP，续接缓存检查点 | **FAILED：286 passed、1 failed、1 POSIX skip。** 失败在首次凭据签发，尚未扩大 ACL；[续接报告](phase-reports/ultimate-stage8-evidence-read-continuation.md)。 | [诊断修复](phase-reports/ultimate-stage7-windows-acl-diagnostics.md)的最终 4/4 只验证诊断/输出隔离，原间歇原因仍 NOT VERIFIED，未跑最终完整套件。 |
| 先前 Firefox / WebKit 四文件套件 | **FAILED：Firefox 86 passed、2 failed、1 skip；WebKit 83 passed、5 failed、1 skip。** [矩阵](../testing/acceptance-matrix.md#stage-8-webkit-nested-scroll-anchoring-follow-up--2026-12-06)记录范围。 | 隔离通过、滚动诊断及更早/后续不同源码的定向通过不能覆盖全套失败；忙状态究竟卡在哪个阶段尚未定位。 |
| 续接缓存检查点的浏览器范围 | Chromium 相关套件 **VERIFIED 95/95**；Firefox 中断于 91 pass/1 skip，**NOT VERIFIED**；WebKit broad 未开始，**NOT VERIFIED**。 | 95/95 属于当时缓存源码，先于后续 ACL/UI 增量；Firefox 中断不是整套通过，也不能把未开始的 WebKit 写为失败或通过。 |
| 有界 MCP 响应 | 首轮 **FAILED 5 pass/1 fail**；fixture-only 修正后只跑失败项 **VERIFIED 1/1**，另有投影选中项 8/8。见[报告](phase-reports/ultimate-stage4-mcp-bounded-response.md)。 | 不是最终六例重跑；其余 19 条投影测试未选中。 |
| 最新凭据引导 | 首轮 **FAILED 0/1**，四处 test-only locator 修正后 **VERIFIED 1/1**；详见下一节。 | 失败未被删除；只读 UI 不证明真实签发、外部客户端或 Stage 9 通过。 |
| 其他新 UI 检查点 | 各报告保留 fixture/locator/类型或启动失败及后续定向通过；存储持久化使用 stub，到期时钟使用受控时钟。 | stub 授权不是真实持久存储授予；受控时钟不是原生后台长期定时或崩溃恢复。 |

## 7. 最新候选增量及继续入口

最新代码提交为 `1e9eaf5ec265cf542a55b994c3d352bff836c9ba`。完整范围见[凭据命令报告](phase-reports/ultimate-stage6-client-credential-guide.md)；下表只保留最终判定所必需的来源差异。

| 检查 | 真实结果和来源 |
| --- | --- |
| 项目 guard API / 源 CLI | **VERIFIED 3/3，exit 0**，Windows 私有临时合成注册表、真实 API 和源 CLI 子进程；错项目拒绝且 registry bytes 不变，临时锁仍有文件系统活动。[执行](evidence/ultimate-stage6/client-credential-guide-20261207/cli-guard-execution-run-1.json)。 |
| 命令 helper / 合成包装器 | **VERIFIED 5/5，exit 0**，与上项分开运行；真实 PowerShell 只通过合成 `.cmd`/`.ps1` 检查参数，不操作凭据。[执行](evidence/ultimate-stage6/client-credential-guide-20261207/command-helper-execution-run-1.json)、[日志](evidence/ultimate-stage6/client-credential-guide-20261207/command-helper-tests-run-1.txt)。 |
| 生产构建与最终类型检查 | [原 spec 的 `npm run build`](evidence/ultimate-stage6/client-credential-guide-20261207/integrated-build-execution-run-1.json) **exit 0**；后续四处测试定位器变化未改生产源码。覆盖最终 spec 的 [`npm run check`](evidence/ultimate-stage6/client-credential-guide-20261207/final-typecheck-execution.json) **exit 0**，13 个输入哈希前后相同。不能声称原 build 已检查最终测试字节。 |
| Chromium | [首轮](evidence/ultimate-stage6/client-credential-guide-20261207/browser-execution-run-1.json) **FAILED 0/1，exit 1**，wrapped select 的 exact label 定位失败，后续行为断言未到达。[四处 locator-only 修正](evidence/ultimate-stage6/client-credential-guide-20261207/browser-locator-correction.json)后，[最终](evidence/ultimate-stage6/client-credential-guide-20261207/browser-execution-run-2.json) **VERIFIED 1/1，exit 0**，1 worker/0 retry，test 32.9 秒、runner 37.4 秒。生产源码与业务断言未变。 |
| 源码/产物与审查 | [最终运行后清单](evidence/ultimate-stage6/client-credential-guide-20261207/browser-source-after-run-2.json)记录 15 个源码/测试/产物哈希未变，预览与本地产物匹配。[独立静态审查](evidence/ultimate-stage6/client-credential-guide-20261207/independent-source-review.json)无 scoped blocker，但覆盖的是修正前 spec，不追溯认证后续测试字节；最终测试有自己的 hash/执行与类型检查。 |

浏览器通过范围包含五语言、390px、键盘、四操作/权限分离、shell/非法输入、合成 token 不进入引导、原配置复制、切项目清理和真实 IndexedDB 记录快照不变。剪贴板/picker 使用 stub；快照相等只支持未观察到记录改动，不证明无读取。浏览器不执行 CLI，不读取注册表或接收一次性 token。本次未运行全套、其他浏览器/Linux、真实安装包凭据操作或真实 AI 接续。

**可继续的工程事项：**

- 凭据管理[契约已设计](../architecture/application-client-management-contract.md)，状态为 **DESIGN ONLY**：已界定本地管理操作、项目/权限边界、一次性秘密交付和 UI 成功状态来源。可信宿主与管理实现尚未交付，现有命令引导不是已实现的应用管理桥。
- 定位历史失败根因：利用既有安全诊断，分清子进程/ACL、异步读取、事务和 UI 刷新的真实失败位置，再执行与修复范围相称的必要验证；不能先把根因写成已确认。
- 审查候选包来源与产物一致性：核对打包脚本、源码提交、受测产物和清单的关联。当前只是继续审查入口，不表示已实现修复、已生成正式候选包或已通过安装验收。
- 继续不依赖真实账号/唯一数据库的设计、合成故障定位、文档补齐和受控工程验证；外部授权/设备步骤只阻断对应真实验收活动。

只有阶段条件、最终标准 A–F、真实用例 A–F、已知风险及正式交付证据全部闭合，并形成新的独立整体验收结论后，才能将本文件从中期快照升级为最终报告。

## 本次变更说明

新增本中期验收入口并在路线图链接到当前审计提交；汇总既有报告和直接证据，未新增功能或测试结果。保留 FAILED / NOT VERIFIED / BLOCKED 的差异、WorkBuddy P1 与拒绝记录，并明确可继续工程范围。本次仅检查两份文档的本地链接及限定差异格式，未改变阶段结论、清理客户端配置或操作真实数据。

## 后续本地候选包检查点 — 2026-12-07

上述中期整体结论不变；候选打包工程已有单独[实际结果](phase-reports/ultimate-stage8-candidate-packaging.md)：固定实现 commit `80e2f9874e255fd8390e94973dc1033a00a41493`、tree `082b256ba7681aa92dd1cd91dfdf4ef5aeb942ab` 的一次真实生产构建/本地打包 **VERIFIED**，exit 0，用时 44.6039843 秒。十项约定独立校验覆盖 1,286 项输入、五个产物、六项 checksum、七个文件；包内 CLI 帮助仅调用一次，exit 0。原 fixture 来源门禁 FAILED，以及独立记录 9 VERIFIED/1 额外 P2 FAILED 均保留；[补充证据](evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-independent-validation-addendum-run-1.json)精确证明 42 处 CRLF→LF，区分 raw 输入与固定 Git ZIP 的字节范围。

忽略目录 `release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE/` 留在本地，未上传、未安装、未正式发布；后续报告 HEAD 与独立开发的分页改动不进入此固定包或验证范围。阶段 8 仍 **IN PROGRESS**，产品仍 **INCOMPLETE**，原历史失败、WorkBuddy P1、真实客户端链路与正式交付缺口保持开放。

## 后续候选包独立副本与离线使用检查点 — 2026-12-08

本轮[报告](phase-reports/ultimate-stage8-candidate-offline-use.md)与[使用指导](../usage/local-candidate-package.md)补充最终标准 F 的局部工程证据：固定源码 commit `fd842964d5d81ce76beee2cb27e9b044d3a663ad`、tree `731dc2b6de1346aeee4cb82f8027223063df63bb` 的新包 `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` 已生成，唯一一次 `npm run package:candidate` exit 0，用时 32.3621749 秒。1,418 项 raw 输入、五产物、六项 checksum、七文件副本与固定 SHA 源码归档通过独立审查的 32 项检查。旧 `80e2f98` 包七文件不变；新包源码 SHA 与后续证据/文档提交 SHA 分开记录。

| 本轮范围 | 真实结果与边界 |
| --- | --- |
| 独立副本 | 实际使用 checkout 外的 `C:\Users\30317\.cache\threadpack-candidate-fd84296-hugg8q6z`。HTML 为 1,501,727 字节 / `597a37c1ee067453c88e4617b41ee32a85e7d17347772b19d5007a83da7ff6cf`；manifest 为 306,270 字节 / `b8cae678ad6fcc530dc958bf1e71a978ebd0ccbd6fdc6171bf240320c056962c`。[独立审查](evidence/ultimate-stage8/candidate-offline-use-20261208/independent-package-review.json)。这是复制文件实际运行，不是全局安装、源码访问 OS 隔离或跨机器复现。 |
| 包内 CLI | 唯一一次小型合成 JSON→JSONL，实际 exit 0，0.2134335 秒，输出两条消息/564 字节。原 recorder 因大写 `Exported` 与正常小写 `exported` 的断言差异保持 **FAILED**；[只读补充 13/13](evidence/ultimate-stage8/candidate-offline-use-20261208/cli-conversion-addendum-run-1.json)和独立审查支持转换结果，不重跑、不改写原件。 |
| `file://` Chromium | **VERIFIED 1/1、六阶段全部完成**，一 worker/零 retry；test 9.418 秒、Playwright report 11.348001 秒、runner 14.1422515 秒。两 fresh nonpersistent contexts 在 offline=true 下使用复制 HTML，实际完成普通导入、同来源 v2 追加、历史 v1 待审事实、reload、完整备份下载及空上下文恢复。HTTP/WS attempts 均 0，无本地 HTTP server、API stub 或不安全启动参数。[运行摘要](evidence/ultimate-stage8/candidate-offline-use-20261208/offline-summary-run-1.json)与[只读结果独审 17/17](evidence/ultimate-stage8/candidate-offline-use-20261208/independent-offline-result-review.json)分别记录原运行和证据一致性；独审未重跑。 |
| 下载与恢复 | 合成 v9 备份 12,504 字节 / `47a744fd70db84481733562c692bf50e1c72205094caa161a9b93def3b57e713`，一 session/两 revision/一 memory；六 JSONL 记录含 header/manifest，manifest 计五条。独立指纹与链校验通过，恢复后目标 project ID 改变、原 source project 与历史引用完整保留。记忆仍为 user/needs-review，`source_matched` 与 `unverified` 关系并存，无确认事件。 |

本轮没有取得真实历史用户备份、签名确认/撤销、真实 AI 客户端接续或原生共享文件授权；OPFS/picker 仅观察 API 存在。两个空上下文和页面 reload 不证明浏览器进程重启后的持久性、存储驱逐/断电/磁盘满恢复。仅新增一次 bundled Chromium 定向流程，未新增完整套件、Firefox/WebKit、安装配置文件或跨机器验收。包文件保持本地忽略状态，未上传、未全局安装、未发布；最终独立整体验收与第三方按文档验收尚未完成。

**整体状态不变：阶段 0–1 PASS、2–5 CONDITIONAL PASS、6–8 IN PROGRESS、9 NOT STARTED，产品 INCOMPLETE。** 原 Windows 286 passed/1 failed/1 POSIX skip、Firefox/WebKit 失败与中断、首轮候选 fixture/P2 失败、WorkBuddy P1、原生重新授权、cleanup policy refusal 和 Stage 9 外部阻断全部保留。此处的合成备份恢复不将第 5 节真实用例 E 标为完成。

本次变更说明：补充新包固定来源、独立副本实际使用、CLI recorder 误判与只读补充，以及单次离线六阶段的直接证据。文档修改没有重跑构建、打包、CLI 或浏览器，也没有更改源码、证据或历史判定。

## 后续 Stage 7 MCP 输入分帧检查点 — 2026-12-08

**源码已实现，定向测试 VERIFIED 3/3。** 基线为已推送的 `8540f2a64936693820894b2089b5407ae9f87fd0`；新 framer 在拼接前限制原始行至 1,048,576 UTF-16 code unit，LF 不计、CR/外围空白计入。超限无 LF 时立即返回一次固定 `id: null` / `-32600` / `Request is too large.`，丢弃同一行全部尾部，LF 后恢复；保留原 UTF-8 解码、CRLF/trim、EOF 和串行 await 路径。巨大空白先判长度再 trim 是兼容边界。详见[契约](../architecture/mcp-input-framing.md)及[报告](phase-reports/ultimate-stage7-mcp-input-framing.md)。

唯一一次 `npm run build:cli` **VERIFIED**，exit 0、1.0944993 秒、五个选定输入哈希稳定；产物 383,946 字节 / `7e13d6bd675d306d2ef0054e484f296a608a62eaf67752762fa274e75749af38`。唯一一次共享 `npm run check` exit 0、14.6565626 秒、五个输入稳定；[源码/测试静态独审](evidence/ultimate-stage7/mcp-input-framing-20261208/independent-source-review.json)无 blocker。唯一一次新增测试 **3/3 通过**，无 failed/cancelled/skipped/todo，Node 1,043.4385 ms、wrapper 1.422 秒，八个记录输入和 HEAD 稳定；包含 helper 边界与两个真实构建 CLI stdio 子进程，验证早期拒绝/尾部不执行/恢复、UTF-8 多次写入、CRLF、通知、顺序与 EOF，合成 backup/inbox 字节及目录内容不变。[实际执行](evidence/ultimate-stage7/mcp-input-framing-20261208/test-execution-run-1.json)。这不是全套权限回归或总内存测量；只约束当前待完成行缓冲，不约束单 chunk、旧响应、进程总内存、总连接或运行时长。没有重打包，固定 `fd84296` 包不含本轮源码。

另有[只读运行证据独审](evidence/ultimate-stage7/mcp-input-framing-20261208/independent-runtime-evidence-review.json) **16/16**，原执行/TAP、构建/类型检查与冻结源码/产物身份一致，未重跑产品命令。五个选定 build/check 输入与八个测试记录文件是有限身份记录，不是完整依赖/主机证明；没有修复前运行复现或内存压力测量，原累积问题依据独立源码比较。

阶段 7 仍 **IN PROGRESS**、产品仍 **INCOMPLETE**。原 Windows 286 passed/1 failed/1 POSIX skip、Firefox/WebKit 失败与中断、WorkBuddy P1、原生重新授权、cleanup refusal 和 Stage 9 外部阻断保持开放。

## 后续 Stage 7 MCP 输出背压检查点 — 2026-12-08

**源码已实现，定向测试 VERIFIED 3/3。** 基线 `d18bde236da96c2390464fee040cfa3d1b71bbf2` 之后的活动 stdio 新 gate 在每帧前检查输出、每帧后等待 `writableNeedDrain` 恢复，EOF 等待零字节写回调屏障；已观察终止状态/error/close 至多一次回调，停止服务拥有的 stdin。构造时已关闭状态和异步失败回调后的延迟 error/close 均有源码守卫。内部安全错误不等于顶层 stderr 字面文字；不 end/destroy stdout、不加超时、不改旧响应内容或权限。详见[契约](../architecture/mcp-output-backpressure.md)与[报告](phase-reports/ultimate-stage7-mcp-output-backpressure.md)。

唯一一次 `npm run build:cli` exit 0、1.141479 秒、六输入稳定；CLI 388,721 字节 / `0a41919c10ad498d96011beb38b6c4dd8e45a3e087192cc70ee53fae3bfdf1f3`。唯一一次共享类型检查 exit 0、12.9828614 秒、六输入稳定；最终源码/三组测试静态审查无剩余 blocker。初版构造时终止检查遗漏由静态审查发现并在运行前修正，未出现运行失败。唯一一次定向测试 **3/3 通过**，exit 0、无 failed/cancelled/skipped/todo，Node 895.9731 ms、wrapper 1.282 秒，九个记录输入和 HEAD 稳定。[实际执行](evidence/ultimate-stage7/mcp-output-backpressure-20261208/test-execution-run-1.json)覆盖两组生产 gate/受控真实 Writable，以及一组正常读取 stdout 的真实构建 CLI 混合协议/EOF/小型旧完整上下文；合成 backup/inbox 原字节及目录内容不变。

[运行证据独审](evidence/ultimate-stage7/mcp-output-backpressure-20261208/independent-runtime-evidence-review.json)无剩余 blocker、建议本增量可合入；核对 12 份既有证据及实际源码/测试/产物、六输入 build/check 与九输入测试记录的一致性，未执行产品命令或 Git。有限输入清单不证明全部依赖/主机环境，单次耗时不构成性能目标验收。

受控 Writable 不代表真实服务慢消费者，正常读取的 CLI 用例不验证 idle stdout 销毁或远端物理断连；未发生写入时不保证立即探测未知 OS pipe 断连。旧完整响应、序列化分配和整体 RSS 未设限；无 drain/终止事件时可持续等待。预先 errored、autoDestroy=false/closed=false 且永不再发事件的自定义 Writable 可能保守保留观察器，不属于此处活动 stdout 生命周期。没有重打包，固定 `fd84296` 包不含本轮源码。

阶段 7 仍 **IN PROGRESS**、产品仍 **INCOMPLETE**；所有历史 FAILED/NOT VERIFIED/BLOCKED、Windows 286/1/1 POSIX skip、Firefox/WebKit、WorkBuddy P1、原生重新授权与 cleanup refusal 均保留。

## 后续 Stage 7 共享连接代次检查点 — 2026-12-08

**源码已实现，单次 Chromium 定向测试 VERIFIED 1/1、四阶段完成。** 基线 `238c5a06242f8ea325a7f84206b2e3e661b4d361` 后的 store 引入可选备份/inbox 代次与懒升级、异步同步重检、close 后双 store 比较提交并只合并两项同步标记，以及收件箱导入最终事务中的双代次/项目守卫；旧 reviewing 恢复也在该守卫之后，入口记忆到期治理仍独立。冻结 store 为 280,444 字节 / `b5766740c99844fa4af43bb38c4bc3f3335a24a15af2df265a366714c71b1e84`。[契约](../architecture/shared-connection-generation.md)与[报告](phase-reports/ultimate-stage7-shared-connection-generation.md)保留实际源码/构建/测试边界。

唯一一次 `npm run build:web`（含 tsc）exit 0、22.2984167 秒，七输入/HEAD 稳定，HTML 1,503,915 字节 / `b242e49019fce5fb81e0c3bae5787b5ea2fd4c1622b32af857e283809c3ae6d7`；浏览器业务未执行该 UI，而以测试专用实际 store bundle 在同 context 两个同源空白页面运行真实 IDB/OPFS。单次四阶段覆盖懒升级/断开不复活、替换 inbox/游标/候选保留、替换备份记录/新文件保留、旧有效 inbox 读取拒绝前不改守卫范围。Playwright report 2.761957 秒、wrapper 3.813 秒，一 worker/零 retry、无 unexpected/skipped/flaky；记录输入/HEAD/生成 bundle 稳定。[实际执行](evidence/ultimate-stage7/shared-connection-generation-20261208/test-execution-run-1.json)。门停在已调用 close 的包装器、原生 close 尚未执行处；D 的 claims 为空，不代表非空任务事件覆盖。

[只读运行证据独审](evidence/ultimate-stage7/shared-connection-generation-20261208/independent-runtime-evidence-review.json)无剩余 blocker、建议本增量可合入；核对 16 份既有证据、七个 Web 输入、82 条测试输入及九个实际 bundle 输入身份，未执行产品命令。C 的新文件文本相等来自实际 spec 断言，未导出原文供独审逐字节再比较；四案例没有逐个暂停全部 pre-write/pre-close 窗口。

已在途文件 close 不能撤销；代次不是权限或文件锁，最近数据库状态投影不保证跨 await 线性化或替换句柄权限重核。手动 backup 跨事务快照一致性仍未修复，作为下一入口。未重打包，固定 `fd84296` 包不含本轮源码；Stage 7 IN PROGRESS、产品 INCOMPLETE，全部历史失败、WorkBuddy P1、原生授权/清理拒绝及 Stage 9 外部阻断保留。

## 后续 Stage 7 手动备份快照一致性检查点 — 2026-12-08

**源码已实现，单次 Web 构建/类型检查 VERIFIED，单次 Chromium 定向运行 VERIFIED 1/1、两阶段完成。** 基线 `13ab4f40a6d226bf4766ee70245726d50683cfff` 后，手动导出捕获项目 header，完整 Blob 保持私有直至最终项目 stamp 检查；变化时重试，最多三次，稳定构建错误原样抛出。两处审核中间写入同事务推进项目 stamp。冻结 store 为 282,168 字节 / `1d38503661dd0d8644952564c3b51ee61388e0095cd4a2ae4398566bf45939d8`。[契约](../architecture/backup-snapshot-consistency.md)与[报告](phase-reports/ultimate-stage7-backup-snapshot-consistency.md)。

唯一一次 `npm run build:web`（含 tsc）exit 0、22.37391 秒，七个所选输入与 HEAD 稳定；HTML 1,504,675 字节 / `945f777fab6d289d67596f4d02d301d293f5db6b669adb3825c2576893a7982d`。[构建记录](evidence/ultimate-stage7/backup-snapshot-consistency-20261208/build-web-execution-run-1.json)。[静态独审](evidence/ultimate-stage7/backup-snapshot-consistency-20261208/independent-source-review.json)无剩余 static blocker。唯一测试专用 store bundle 构建 exit 0；一个 Chromium 测试使用同 context 两同源空白页面、真实 IDB/OPFS，实际撤销触发两次尝试、只交付一个一致 revoked/revoked Blob，manifest 预检与新项目恢复成功；三次真实编辑触发固定拒绝、未交付 Blob。[实际执行](evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-execution-run-1.json)。Playwright report 2.727396 秒、wrapper 3.797 秒，一 worker/零 retry，无 unexpected/skipped/flaky；记录输入/HEAD/生成 bundle 稳定。业务未执行 built UI；恢复信任保留 `untrusted-import`，不能写成本地认证。

[只读运行证据独审](evidence/ultimate-stage7/backup-snapshot-consistency-20261208/independent-runtime-evidence-review.json)无剩余 blocker、建议本候选增量可合入；核对 94 个去重当前文件身份、七个 Web 输入、88 条前后精确相同的测试输入、九个源图输入及 summary 的十项证据引用。九个源图输入中八个实际贡献产物字节；94 不是测试数。未追加产品/build/test/browser/CLI/Git 执行，单次耗时不构成性能验收。

最终检查后仍可编辑；stamp 不是全库单事务、恶意 IDB 写入隔离或资源上界。入口到期治理独立；完整 Blob 与最多三次重建没有新增峰值内存保证。生产 UI、原生 picker、外部客户端、跨浏览器/OS、完整套件与长期资源尚未验证。未重打包，固定 `fd84296` 包不含本轮源码；Stage 7 IN PROGRESS、产品 INCOMPLETE，全部历史失败、Windows 286/1/1 POSIX skip、Firefox/WebKit、WorkBuddy P1、原生授权/清理拒绝与 Stage 9 外部阻断保留。

## 后续 Stage 5 延迟任务续租导入检查点 — 2026-12-08

**Web 构建/类型检查 VERIFIED，Chromium VERIFIED 1/1、两阶段通过；静态与运行证据独审对本增量无剩余 blocker。** 基线 `bdb92a9` 后，inbox 续租按 `event.createdAt` 校验历史，当前 active 仍用 `Date.now()`，不会复活过期租约；恰在旧 `expiresAt` 续租仍无效。冻结 store 282,180 字节 / `a7ba16100f59e11c78ca86becca6ee2d4eaa2b7b2e9f7ef0cfe00aaf91827352`，见[短报告](phase-reports/ultimate-stage5-delayed-task-renewal-import.md)。问题来自静审，没有 before-fix runtime reproduction。

唯一 Web 构建 exit 0、21.219197 秒，七输入/HEAD 稳定；[构建记录](evidence/ultimate-stage5/delayed-task-renewal-import-20261208/build-web-execution-run-1.json)。[静审](evidence/ultimate-stage5/delayed-task-renewal-import-20261208/independent-source-review.json)无剩余 blocker。[唯一实际运行](evidence/ultimate-stage5/delayed-task-renewal-import-20261208/test-execution-run-1.json)使用复用 built CLI 三个工具与真实 OPFS/store：2,333 字节 inbox 导入 3 条、1 条 pending，当前无 active claim，正式任务仍 not-started，重复导入 0，manifest 预检及新项目恢复成功。第二阶段先排队合法新 claim，再因临界旧续租拒绝，状态/行 hash/stamp/游标不变，新 claim/候选均未落库。Playwright 15.355756 秒、wrapper 16.359 秒，零失败/跳过/重试，101 输入/HEAD/bundle 稳定；原 stderr 162 字节颜色环境警告保留。CLI 原构建 HEAD `d18bde…` 与复用对比提交 `238c5a…` 分开记录，未重构建 CLI。

运行证据独审[已完成](evidence/ultimate-stage5/delayed-task-renewal-import-20261208/independent-runtime-evidence-review.json)，核对 101 条记录输入、9 个 bundle 图输入及当前 106 个输入/产物/日志身份；结论为本候选增量可合入。浏览器仅推进 `Date.now()`，没有实际等待或关闭 UI 的端到端流程；不宣称外部作者认证、恢复后本地信任认证、生产 UI、跨平台/完整套件通过。CLI 子进程 stderr 仅记录 164 字节计数且未保留内容，不作分类；浏览器 162 字节颜色环境警告已保留。入口 expiry 治理独立，本夹具任务无到期时间。未重打包，固定 `fd84296` 包不含本轮源码；历史失败、WorkBuddy P1、授权/清理拒绝和 Stage 9 阻断全部保留，整体产品 INCOMPLETE。

## 后续 Stage 8 项目切换协调区隔离检查点 — 2026-12-08

**Web 构建/类型检查 VERIFIED，Chromium VERIFIED 1/1、四阶段完成；运行证据独审 RUNTIME_EVIDENCE_CLEAR。** 基线 `a1ec9f5` 后，连接状态与任务认领结果绑定项目 ID 和选择代次，切换后显示读取中，失败可重试；未知状态不冒充已断开，不据此自动导入收件箱。五语言提示已补齐。[静审](evidence/ultimate-stage8/project-coordination-project-switch-20261208/independent-source-review.json)绑定六份生产文件与四份冻结测试资产，无剩余静态 blocker。[运行独审](evidence/ultimate-stage8/project-coordination-project-switch-20261208/independent-runtime-evidence-review.json)确认本次构建/定向 Chromium 证据链无剩余 blocker，报告 SHA-256 为 `1f5f479a161214790a0658bee253109dc731d822c78af99615768e11eee963b1`。[短报告](phase-reports/ultimate-stage8-project-coordination-project-switch.md)记录本轮直接证据与限制。

唯一[Web 构建](evidence/ultimate-stage8/project-coordination-project-switch-20261208/build-web-execution-run-1.json) exit 0、32.0587423 秒，十六项记录输入/HEAD 稳定；HTML 1,510,112 字节 / `f4b7caf38df39a38113eba31768d3b9c663ca590a1651b1ef0ad32744812a92d`。唯一[Chromium 运行](evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-execution-run-1.json)使用匹配该产物的生产 UI、真实 IDB/OPFS 与合成任务/认领：A/B 分别呈现自身数据；B 状态未知且认领读取注入中止时不显示 A 数据，已断言的 Connect inbox 操作不可见；其他连接操作只由静态审查看过条件，没有逐项运行断言。一次 UI 重试只显示 B 认领；A2 就绪后释放旧 A1 回调仍保留 A2 文件/认领。三道延迟读取门均记录原生事务先完成后交付回调；计数 1 仅代表中止注入尝试，不是原生 abort 事件数。无 page error；Playwright 6.675899 秒、wrapper 8.172 秒，一 worker、零 retry、无 unexpected/skipped/flaky，27 项文件/HEAD/分支/preview 稳定。164 字节 stderr 保留 Node 颜色环境警告。

运行独审已标记 **RUNTIME_EVIDENCE_CLEAR**，但不扩大为完整产品通过。shared-status failed 与 inbox 导入次数仍仅静态检查；abortCount 仅为中止注入尝试数，不是原生 abort 事件数；合成认领不证明作者身份、签名或真实任务资格，OPFS 不代表原生文件选择器或权限恢复。固定 `fd84296` 包未更新；历史失败、WorkBuddy P1、授权/清理拒绝及 Stage 9 阻断保留，Stage 8 IN PROGRESS、产品 INCOMPLETE。

## 后续 Stage 5 候选任务关联幂等检查点 — 2026-12-08

**静态源码审查无阻断；生产 CLI 构建及类型检查 VERIFIED；RUN1 定向测试因超时 FAILED 且无断言结果；RUN2 单一过滤测试及其独立运行证据审查 PASSED（FOCUSED_RUNTIME_PASS_LIMITED）。** 基线 `61d79bcacadbd914ed8f5f9be94da198f77bf40f` 后，MCP 候选更新重试比较新增 `taskId` 与 `claimId`。测试分别只改一个字段，要求 RPC `-32000` 且整个 UTF-8 解码收件箱文本相同。RUN1 没有发出断言结果；RUN2 完整通过这条过滤测试，覆盖两个新增负向断言。[静态审查](evidence/ultimate-stage5/update-task-link-idempotency-20261208/independent-source-review.json)无剩余生产/测试源码阻断，审查 SHA-256 `2d2c5983998d8412fbbd359396fd285190e99db1c42b3994b7c1f673b0318d1c`。[独立运行证据审查](evidence/ultimate-stage5/update-task-link-idempotency-20261208/independent-runtime-evidence-review.json)结论为有限范围 focused runtime pass，SHA-256 `613523ad3dc564f345c4b170086892ade2a6153f11927434ba5a1dd48819e58b`。[短报告](phase-reports/ultimate-stage5-update-task-link-idempotency.md)记录实际结果和边界。测试 `before` hook 从当前源码实编临时 CLI，不运行生产 `dist-cli`；RUN1 单独构建的生产 CLI 未被该测试执行。固定 `fd84296` 包未更新；历史失败、WorkBuddy P1、授权/清理拒绝和 Stage 9 阻断保留，Stage 5 CONDITIONAL PASS、产品 INCOMPLETE。

RUN1 的 `build:cli` **VERIFIED**（exit 0，0.875 秒；产物 388,742 字节 / SHA-256 `c897a383b5f55b4a32b6dcc3d963a850ff8748000821513b5b972e381ff7e9ed`），`check` **VERIFIED**（exit 0，13.718 秒）。RUN1 聚焦 MCP task-leases 测试在 180.062 秒后以 `TimeoutExpired` **FAILED**；无进程 exit code，TAP stdout 只有 `TAP version 13`，stderr 为空，没有断言结果。因此 RUN1 本身无法判定新增断言是否通过，这不是断言失败。取消时合成临时夹具保留 19 条 inbox 行、26 个客户端 registry JSON 和一个 `.lock`；这不能确定根因或断言进度。

首次 RUN2 runner 仅在前置校验失败，未调用测试。原因是 runner 将 RUN1 脚本用 basename 查找，而 manifest 使用仓库相对路径；RUN1 实际脚本哈希仍与 manifest 一致。[前置失败记录](evidence/ultimate-stage5/update-task-link-idempotency-20261208/preflight-attempt-1.json)保留该结果。修正路径键后的 RUN2 runner SHA-256 为 `7fdcf5f0dfeb4b8204f242560283a08266499e600d93c0d4bde3a12656860e6b`，经独立只读预审后执行一次 480 秒过滤测试。测试于 319.562 秒退出 0，TAP 为 tests=1、pass=1、fail=0、cancelled=0、skipped=0、todo=0；所选源码、HEAD、分支和 CLI 产物身份稳定。查看 [RUN2 原始记录](evidence/ultimate-stage5/update-task-link-idempotency-20261208/execution-run-2.json)、[stdout](evidence/ultimate-stage5/update-task-link-idempotency-20261208/test-run-2.stdout.txt)及[stderr](evidence/ultimate-stage5/update-task-link-idempotency-20261208/test-run-2.stderr.txt)。[独立运行证据审查](evidence/ultimate-stage5/update-task-link-idempotency-20261208/independent-runtime-evidence-review.json)核对 RUN2 manifest、原始 TAP、日志哈希与输入身份一致，判定 **FOCUSED_RUNTIME_PASS_LIMITED**；其只读审查没有运行测试、构建或类型检查。RUN1 的 FAILED 状态仍保留；RUN2 是单一合成过滤用例的 focused PASS，不代表完整 MCP 套件或生产 `dist-cli` 已被执行。

## 后续 Stage 5 证据绑定幂等检查点 — 2026-12-08

实现与证据提交为 `aaeeaeba89c385bf7f9b278a37ffe68f9dc20b8e`，并已推送到候选分支 `release-candidate/stage8-continuation-2026-12-07`。本段为后续验收快照文档更新。

**单项 MCP 定向回归和最终源码类型检查 VERIFIED；源码独立审查无静态阻断；运行证据独审为 RUNTIME_EVIDENCE_LIMITED。** 在候选 HEAD `756bb1483d8b5cb7083c5fb305b1ce63a207ba3c` 上，MCP 候选重试现比较当前有效备份派生出的项目、消息、修订、引用指纹和来源身份。相同绑定的重试保留 `already-submitted`；有效 v5 备份里未引用消息变化并同步更新指纹后，相同幂等键被拒绝。可选 `sourceId: undefined` 与 JSON 持久化时省略该键会先归一化，未知对象键仍拒绝，引用范围的 `start/end` 仍必需。原有 `taskId`/`claimId` 检查保持。

最终过滤用例 `MCP update retry rejects changed evidence binding` **VERIFIED 1/1**，exit 0、30.592 秒；测试检查现有泛化 JSON-RPC 错误、子进程 stderr 中的比较器拒绝原因，并确认收件箱完整 UTF-8 文本不变。`npm run check` **VERIFIED** 于最终两份源码输入，exit 0、21.110 秒。之前另两次该用例失败分别暴露可选来源键归一化缺陷及测试对 MCP 错误输出通道的误预期；两次都保留在[结构化失败记录](evidence/ultimate-stage5/evidence-binding-idempotency-20261208/prior-failed-attempts.json)，但其原始 stdout/stderr 没有单独存档、不可恢复其原始字节。早先的第一轮类型检查也保留为历史记录，它的测试哈希早于最终断言；最终检查见 [check-run-2](evidence/ultimate-stage5/evidence-binding-idempotency-20261208/check-run-2.json)。

[源码独立审查](evidence/ultimate-stage5/evidence-binding-idempotency-20261208/independent-source-review.json)报告 `NO_STATIC_BLOCKER`。[运行证据独审](evidence/ultimate-stage5/evidence-binding-idempotency-20261208/independent-runtime-evidence-review.json)核对了通过用例、稳定输入身份和最终类型检查，但仍为 `RUNTIME_EVIDENCE_LIMITED`（SHA-256 `0e36d1039dc69b4d9d2c6c0a480ee743539324e1be65efdbeb26729694e0678f9`），因为历史失败的原始日志不可复核。详细执行、哈希与 TAP 见[阶段报告](phase-reports/ultimate-stage5-update-task-link-idempotency.md)及[证据目录](evidence/ultimate-stage5/evidence-binding-idempotency-20261208/)。收件箱保持性使用 UTF-8 解码后的字符串相等，不是原始字节比较；该用例使用合成 v5 备份和本地 MCP 子进程，临时 bundle 由测试 hook 构建。本增量没有验证生产 `dist-cli`、完整套件、浏览器、其他平台或真实 AI 客户端。

阶段 5 仍 **CONDITIONAL PASS**，产品仍 **INCOMPLETE**。既有全套失败、WorkBuddy P1、真实客户端授权限制与 Stage 9 阻断均保留；本检查点不改变任何历史状态，也不代表完整产品验收通过。

**暂存 whitespace 检查例外：** `git diff --cached --check` 在哈希绑定的原始 `check-run-1.stdout.txt` 和 `check-run-2.stdout.txt` 各发现一个 EOF 空白行。为保留原始输出和记录的日志哈希，这两份 stdout 字节未作修改。其余所有暂存文件均无 whitespace 问题；因此整体暂存检查仍有这两项，不得表述为无警告通过。

## 后续 Stage 8 记忆来源选择器分页检查点 — 2026-12-08

实现提交 `8a3f31b510e665c405d0c8b9c7c475b5c13fb7ae` 与证据元数据更正提交 `5ee718e913aa93aed5670339e97b99f7425171aa` 已推送至候选分支 `release-candidate/stage8-continuation-2026-12-07`。本检查点只补充记忆证据来源和上下文来源筛选器的客户端搜索与分页，**不改变本快照的整体验收状态**。

`npm run check` 通过；一个 Chromium 定向流程最终通过 **1/1**。首次运行失败在测试辅助断言未计入设计要求保留的跨页已选项，修正断言后同一用例通过。Playwright 配置启动预览时也执行了 `npm run build:web`；没有独立运行包含 CLI 的 `npm run build`。独立代码审查未发现阻断。合成的 105 会话流程验证两个控件各自 30 项分页、查询和翻页状态独立、搜索/分页后已选项保留、切换项目后重置，以及生成上下文仍可引用最旧会话的历史 v1 证据。数据减少后的页码夹紧未单独运行；Firefox/WebKit、完整套件、人工辅助技术检查和真实客户端仍未验证。分页仅限制控件渲染的选项数，不减少读取或内存占用。详见[阶段报告](phase-reports/ultimate-stage8-memory-source-picker-pagination.md)及[证据](evidence/ultimate-stage8/memory-source-picker-pagination-20261208/)。

**当前总状态仍为 INCOMPLETE；阶段 8 仍为 IN PROGRESS，阶段 9 仍未完成。本检查点不是整体验收通过，也不允许宣布 `THREADPACK DEVELOPMENT COMPLETE`。**

## 后续 Stage 7 Windows ACL 历史失败定向复现 — 2026-12-08

基线候选 HEAD `fb2c2c44430c6e7073a71027a483e94638d1d4d0` 上，当前源码的 Windows ACL 用例过滤复现通过 **1/1**（Node v24.14.1，Windows `10.0.26300.0`，exit 0；用例 17.852 秒，命令总耗时 18.696 秒）。测试使用合成临时目录与临时 CLI bundle，没有访问真实注册表或凭据，也没有修改 ACL 产品策略。

该结果仅说明这次单项未重现历史问题。保留的 Windows 完整 Node/MCP **FAILED**（286 通过、1 失败、1 项 POSIX-only 跳过）仍有效：失败发生在首次合成 `issueMcpClient()` 的临时注册表 ACL 保护，早于宽 ACL 拒绝断言，耗时 7.895 秒，只有通用安全异常可复核。原 PowerShell 异常与输出无法恢复，因此历史根因 **仍 NOT VERIFIED**。本次没有运行 `npm run check`、完整 Node/MCP、生产 build 或浏览器套件。

复现证据提交 `d3681cfce303e120b04a0ec45599d00134337684` 已推送至候选分支。详见[阶段诊断报告](phase-reports/ultimate-stage7-windows-acl-diagnostics.md)和[单项复现证据](evidence/ultimate-stage7/windows-acl-reproduction-20261208/)。Stage 7 保持 **IN PROGRESS**，已知 WorkBuddy P1 和真实 Stage 9 外部阻断保持开放；总状态仍 **INCOMPLETE**，本定向通过不改变上述结论。

## 后续 Stage 8 存储层来源分页检查点 — 2026-12-08

记忆来源选择器已从内存全量列表改为存储层分页：每页 30 个轻量标题项，标题搜索和页码各自独立，页外已选项继续保留；上下文、ZIP 和过期证据提示按引用 ID 读取会话状态。精确总数及标题子串查询仍线性扫描 `sessions` 元数据，不读取 revisions，不声明 O(页大小) 存储读取性能。ZIP 导出新增上下文生成时与当前会话标题/版本一致性检查。

`npm run check` **PASSED，退出 0**；单条 Chromium 合成 105 会话流程最终 **PASSED 1/1**，覆盖存储 API 页码夹紧、标题搜索、项目隔离、仅 sessions 事务、两个选择器独立性和历史 v1 上下文 ZIP 引用。首次检查报出 5 个 TypeScript 错误后修复；首次浏览器执行因测试错误期待夹紧末页的已选项还出现在页外列表而 FAILED，修正为验证页内存在且不重复固定后通过。Playwright 预览命令同时执行 `npm run build:web`。独立审查子代理因模型 reasoning 配置被环境拒绝启动，本轮独审 **NOT VERIFIED**；其他浏览器、完整套件、人工辅助技术、真实客户端及包含本改动的新包均未验证。见[报告补充](phase-reports/ultimate-stage8-memory-source-picker-pagination.md)。

阶段 8 仍 **IN PROGRESS**，产品仍 **INCOMPLETE**，阶段 9 真实外部阻断及所有历史失败保持开放。

## Stage 8 lazy-choice review follow-up — 2026-12-08

Independent code review found no blocker and recommended retaining the context source's last resolved session/version when a later selector read errors. The callback now updates only after a successful read. `npm run check` passed again and the focused Chromium flow passed 1/1 again after this correction. The test does not inject that specific read error, so that failure-state display remains runtime-unverified. Stage 8 IN PROGRESS and product INCOMPLETE remain unchanged.

## Stage 8 current-head candidate packaging — 2026-12-08

`npm run package:candidate` completed with observed exit 0 from source commit `d7fd2db67874ef8aa76af0e105213835e1d490c0`. The local candidate is marked **INCOMPLETE**. Independent validation verified all 1,624 tracked input hashes, seven artifacts/files, six checksum entries and source ZIP equality to the fixed Git commit; packaged CLI `--help` exited 0. Raw outer-command output was not retained, and no install, cross-machine or real-client verification was done. Full bounded evidence: [current-head package report](phase-reports/ultimate-stage8-candidate-packaging.md#current-head-candidate-evidence--2026-12-08). Stage 8 remains IN PROGRESS; product remains INCOMPLETE.

## Stage 8 context picker transient read error — 2026-12-08

The focused Chromium flow now injects a single real `IDBIndex.openCursor` failure for the context source picker and verifies that the selected v2 filter, v1/v2 options, and recovery after clearing search all remain correct. The first test attempt failed because its CSS wrapper selector did not exist; the corrected picker-relative locator passed 1/1. `npm run check` also passed. Full project-memory suites and Firefox/WebKit remain NOT VERIFIED. See the updated memory source picker report and evidence checkpoint.

## Stage 8 visibility recovery and current-head candidate checkpoint — 2026-12-08

The memory expiry clock's synthetic `visibilitychange` recovery is now covered in Chromium: hidden state held the saved fact/context until visibility returned; visible recovery projected expiry and invalidated the old context while preserving draft, focus and IndexedDB snapshots. The focused `memory-expiry-clock.spec.ts` run passed 1/1; its web build and TypeScript check passed. This does not verify OS-level background suspension, other browsers, cleanup paths or the full Stage 8 suite. Separately, a local `INCOMPLETE` package built from source `371435478a371a878a3c15bf2fd31ef5061d1f20`; build exited 0 and 10 scoped package checks passed. No install, cross-machine run, upload or deployment occurred. Stage 8 remains **IN PROGRESS**, Stage 9 remains **NOT STARTED / externally blocked**, and product acceptance remains **INCOMPLETE**.

## Stage 8 storage-estimate diagnostics correction — 2026-12-08

The system-diagnostics status now distinguishes a missing storage-estimate API (`unsupported`) from a rejected call (`unavailable`). The status shown in the UI and written to the support report comes from the same field. Two focused Chromium cases passed: one checks the rejected call in both UI and downloaded report; the other checks the missing-API UI state. Full suites, other browsers and host-level storage eviction remain unverified. Stage 8 remains IN PROGRESS; product acceptance remains INCOMPLETE.

## Stage 8 generated MCP setup check invocation — 2026-12-09

The MCP setup guide now generates a one-time local `threadpack mcp --check` invocation from the same backup, project, inbox, connection-log, authentication-environment and permission arguments as the selected client configuration. Users can choose PowerShell or POSIX output and copy the command, or copy argv JSON when conservative PowerShell quoting cannot safely produce a shell line. The UI states that authenticated checks require the named token environment variable in the process running the check; no token value is included in the invocation. `npm run check`, the focused `tests/mcp-check-command.test.ts` (3/3), and `git diff --check` passed. No browser, external-client, or Electron runtime was exercised; this verifies command construction, not client connectivity. Stage 8 remains IN PROGRESS and product acceptance INCOMPLETE.

## Stage 8 desktop revocation result visibility — 2026-12-09

After a successful client revocation, the registry panel now keeps the rows visible, marks the target row revoked with its revocation time, and clears all handles from the old registry revision so no stale rotate/revoke action remains available. A focused Chromium run of `tests/browser/mcp-setup-isolation.spec.ts -g "MCP registry keeps the revoked row visible"` passed 1/1 in 44.5 seconds after correcting an unrelated button-count expectation in the new test. `npm run check` and `git diff --check` passed. The browser test uses a mocked desktop host; native Electron IPC, confirmation and runtime remain NOT VERIFIED. Stage 8 remains IN PROGRESS and product acceptance INCOMPLETE.

## Stage 8 desktop issue and rotation result visibility — 2026-12-09

After managed credential issue or rotation succeeds, the registry panel now applies the returned sanitized client summary instead of clearing the list: issue appends the new client, and rotation replaces the matching row. It clears old-revision handles from other rows while retaining the fresh handle returned for the changed client. A focused Chromium renderer flow with a mocked desktop host passed 1/1, covering issue, rotate, returned-row visibility, updated timestamp and stale-action invalidation, including a subsequent rotation using the newly returned handle. `npm run check` and `git diff --check` passed. Native Electron confirmation/IPC/secret delivery remain NOT VERIFIED. Stage 8 remains IN PROGRESS and product acceptance INCOMPLETE.

## Stage 8 empty task coordination state — 2026-12-09

The project detail now keeps the task coordination section visible after claims finish loading, including a localized empty state when a project has no claim activity. Loading and failed-read states remain separate. The focused first-project setup Chromium flow passed 1/1 with the empty-state assertion and reload persistence; `npm run check` and `git diff --check` passed. This does not establish full task-management usability or external-client coordination. Stage 8 remains IN PROGRESS and product acceptance INCOMPLETE.
