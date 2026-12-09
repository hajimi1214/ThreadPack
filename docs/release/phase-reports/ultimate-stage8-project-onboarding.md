# ThreadPack 阶段 8 产品体验检查点：项目引导、备份迁移与系统诊断

日期：2026-12-02

候选分支：`release-candidate/third-round-stage5-baseline`

阶段8首次设置检查点开始提交：`f35ec38be359e0f29d3bfdde5e5d5598f2c1fa3d`

备份恢复确认检查点源码与浏览器测试提交：`ed5960cd433225e1a5a660b12a7c93aaee961ef8`

系统诊断源码、浏览器测试与验证日志提交：`47dd0be7c79a85abe3d3777c9a71b45f7bd2f431`

备份迁移引导源码、浏览器测试与验证日志提交：`b3bad2a7aa45b16d8e9356a4eed14830c6bbbad5`

局部可访问性与诊断只读检查源码、测试和日志提交：`e6282638ec9ac1c84f01df80df1028c3e8f3ee5c`

记忆冲突比较界面、浏览器回归、报告与证据提交：`b54f795206913669599aa486f5185e26da1a701a`

备份内容预检、扫描取消与恢复进度源码及测试提交：`c07a8fed525aa4b735733470deac2d77e18c0772`

记忆状态历史时间线检查点提交：`23f89ab2204d8456d8600cf01c336d21b1cb82ae`

可复现支持报告检查点提交：`fad64e525e6c925d0a380505a5c87d67d7a29010`

当前标签页支持事件快照与五语言隐私提示源码、测试和证据提交：`b56093cb879780723c26b13ae03cfb14b6427944`

恢复前语义迁移预览源码、测试、报告与证据检查点提交：`37c26b6765f84a2e3b3fc46b4713bae8afbb6513`

交接预览键盘滚动与候选编辑证据标签源码、测试和证据检查点提交：`55ad6b6dc69f6ac2860cfde32760933a0362eb83`

备份来源名称预览与跨重载共享状态端到端检查点提交：`ad8bf06300174cfb7dfc7a889a790e6badef5a45`

记忆搜索可访问名称、状态时间线对比度和全站跳过导航检查点的源码与浏览器验证已完成。

本检查点覆盖的记忆页面浏览器回归、跳过导航语言流程、生产构建及 Windows Node/MCP 单测现已全部完成验证。

## 2026-12-09 迁移收据与客户端凭据安全

迁移成功摘要现在可下载未签名的 JSON 收据，记录结果、项目标识、源/目标版本、完成时间、记录计数及验证与信任边界；不含备份路径、项目正文、证据摘录、token 或 source-chain hash。新增的收据下载断言及 v6/v7 非空 update/claim 迁移回归已写入，但本轮未运行 Playwright，均为 **NOT VERIFIED**；v8 非空签名信任链也仍未覆盖。`npm run check` 与 `git diff --check` 通过。

MCP 客户端设置不再接受或嵌入 bearer token，生成的配置仅包含环境变量名，复制配置不会带出 token；五语言提示和架构说明已同步。类型检查与差异检查通过，依赖浏览器的凭据配置回归未运行，Electron 原生对话框的真实运行时行为仍未验证。阶段 8 仍为 **IN PROGRESS**，产品验收仍为 **INCOMPLETE**。

交接预览键盘滚动和候选编辑证据字段名称检查点的源码、浏览器回归与生产构建现已完成验证。

备份来源名称预览与跨重载共享状态端到端检查点已完成验证。

## 结论

**阶段 8 为 IN PROGRESS。本报告记录首次项目设置、备份恢复确认、备份迁移引导、系统诊断、局部键盘和辅助技术无障碍、记忆冲突比较、记忆状态历史时间线、可复现支持报告及当前标签页事件快照，以及备份预检、语义迁移预览和恢复进度检查点，不代表完整产品体验已完成。**

首次创建项目时，用户现在可以在同一表单填写名称、当前状态和重要记录。项目名称输入框获得初始焦点，摘要和重要记录可留空。项目和这些初始值通过同一个 IndexedDB 写事务保存。创建后再次打开或刷新页面会恢复相同内容。无活动项目但保留归档项目时，界面继续显示归档恢复列表和快速创建入口，不将其识别为首次使用。

界面提示覆盖英文、简体中文、日语、法语和西班牙语。已有项目时仍使用单行快速创建入口。

当项目没有已保存会话、当前也没有已导入对话时，空状态说明了如何返回工作台、导入对话并保存到项目。返回操作会关闭项目库，不更改项目或工作台数据。五种语言的空状态和导航动作都有隔离浏览器上下文回归。空状态的说明和按钮样式与搜索无结果、加载提示分别处理。

## 备份恢复确认检查点

备份恢复在选择文件后先执行只读预检，再要求用户确认导入。预检逐条读取 UTF-8 JSONL，核对 v1–v9 头部、记录类型、每类实际记录数与头部声明，以及 v9 有序记录链、清单和迁移记录指纹。扫描成功后，恢复预览显示经验证并规范化的备份项目名称、所选文件名和文件大小。分类摘要显示版本、总记录数、会话、历史、记忆、候选更新、任务、信任及迁移记录数量，不显示项目摘要、重要记录或记录正文。它能在进入恢复阶段前发现格式、声明计数和 v9 清单问题，但不是对全部事实内容、证据绑定或签名信任链的最终验证。恢复按钮只在预检通过后启用，完整记录校验仍在恢复时执行。导入的信任记录继续标为未验证。

扫描界面显示按字节进度，支持取消扫描和重试读取失败。确认恢复后显示逐条记录处理进度及最终验证状态。取消扫描不会创建项目。恢复失败保留源文件和安全错误说明，原项目数据保持不变。大文件场景验证覆盖 4.4 MiB 项目备份。页面级中断后，用户可以重新选择保留的原文件；ThreadPack 会从已写入检查点重放并校验前缀，再续传尚未提交的记录。进程强杀、断电、磁盘耗尽及任意 IndexedDB 崩溃点后的恢复仍未验证。

项目库新增本地系统诊断。用户可以检查 IndexedDB、Web Crypto、安全上下文、共享项目文件和更新收件箱文件 API、浏览器来源存储估值及持久化状态。诊断下载由用户手动触发。JSON 报告包含项目数量和能力状态，不读取会话正文，不包含项目名称、文件路径、凭据或堆栈。IndexedDB 缺失时会如实显示不可用并将项目数量置为未知。项目计数使用只读存储查询，不触发常规项目列表为清理过期恢复暂存而进行的写入。

恢复面板补充了 v1–v9 迁移指引。它限定适用文件为 ThreadPack 项目备份，说明 v1–v8 将迁移到当前格式并作为独立项目导入，旧确认及导入签名历史不因此获得本机认证。用户应保留原文件；页面级中断后重新选择该文件时，恢复会校验已写入的前缀并继续。版本和记录数预检不是完整的数据迁移向导；操作系统进程终止、断电、磁盘耗尽后的续传仍未验证。

## 备份预检与恢复进度检查点

文件选择后，项目库通过逐行流读取在本机预检。它拒绝无效 UTF-8/JSONL、未知记录类型、不支持的版本、与头部不符的记录数，以及不匹配的 v9 manifest。对于 v9，清单记录链与分类计数必须与扫描记录一致，已有迁移记录的指纹和迁移 ID 也会验证。旧版 v1–v8 没有 manifest，只能根据版本、记录类型和声明计数做预检。成功结果包含规范化的头部项目名称、版本、记录总数及类别计数。恢复面板另行展示所选文件名和文件大小，不显示项目摘要、重要记录或记录正文。

预检通过后才开放恢复确认。扫描显示读取字节进度并接受取消信号，文件解析失败时可以重试扫描。恢复时按已处理记录显示进度。完整项目事实、来源证据和签名信任链验证仍在恢复事务中完成。SHA-256 manifest 是备份内部一致性检查，不会把文件变成本机已认证来源，导入信任继续保持 untrusted。项目暂存失败会执行清理，已有项目不被覆盖。

单元回归覆盖旧格式计数、v9 manifest 链和计数拒绝、取消后的 AbortError。生产预览中的 4.4 MiB v9 备份在 Chromium、Firefox 和 WebKit 均可观察扫描进度、版本和完整性清单状态、逐条恢复进度，并最终只发布一个导入项目。五种语言的预检结果、解析失败提示和扫描重试在三个浏览器各通过。此次验证没有测量更大文件的峰值内存，也没有在浏览器进程被终止或磁盘耗尽时恢复同一导入游标。

局部界面检查修复了项目历史搜索输入框的焦点环。窄屏验证覆盖了备份恢复说明和操作区。系统诊断项目计数改用只读的项目存储查询，测试放入仍在恢复中的合成项目后确认诊断不清理该记录。说明字号略作提高以增强可读性。

本轮局部可访问性回归验证了 Chromium 全套项目库 16/16、Firefox 3/3 和 WebKit 3/3。覆盖搜索焦点指示、360px 恢复说明和诊断状态。该结果不代表所有页面或完整辅助技术兼容性验收。

记忆冲突比较检查点让用户展开关联事实，直接比较双方陈述、状态、类别和来源，并显示相关确认信任或终态历史标签。摘要可通过键盘聚焦并按 Enter 展开。360px 视口下详情保持在视口内，内容没有横向溢出。原 Chromium 全量回归为 30/31，唯一失败是并发恢复测试选择文件后没有确认新版恢复预览。测试现在让两个浏览器页面分别确认预览后再验证并发幂等，隔离用例和最终完整套件均通过。当前 `project-memory.spec.ts` 串行运行 32/32，冲突替代流程在 Chromium、Firefox 和 WebKit 各通过 1/1。初次使用 `--project=chromium` 的命令因仓库用 `THREADPACK_BROWSER` 选择项目而未启动测试，相关输出保存在 `project-memory-concurrent-chromium-20261201.txt`，之后用正确配置重跑。

本检查点还纠正了阶段 7 报告中对 IPv6 CSP 来源的错误结论。当前生产 CSP 不声明 Chromium 拒绝的 `http://[::1]` 来源，AI 端点校验拒绝 IPv6 回环 HTTP 地址。Chromium、Firefox 和 WebKit 均通过当前生产构建的 CSP 回归。

这次 CSP 修正尚未在 Linux 主机重新运行。已提交的 Linux 注册表和 inbox 验证覆盖较早的 CSP 源码状态，因此不作为这项 HTML 和端点兼容改动的 Linux 验证证据。

## 实现范围

- 首个本地项目提供项目名称、当前状态和重要记录字段，并将键盘焦点放在项目名称输入框。
- `createProject` 接受可选初始摘要和重要记录，复用当前项目字段限制并在写入前拒绝无效字段。
- 首次引导仅在没有活动项目和归档项目时出现。
- 空项目会话列表说明如何导入会话，并可用本地化按钮返回工作台。
- 备份恢复需要用户明确确认，恢复为独立项目，保留原备份文件，并在失败时显示安全的重试说明和可展开的校验详情。
- 在确认导入前进行只读的 v1–v9 JSONL 结构预检，核对记录类型、声明计数和 v9 manifest，并显示分类计数摘要。
- 预检通过后显示已校验备份头部中的项目名称。只把文件名、项目名称和大小显示在本地恢复预览，摘要、重要记录和记忆正文不会进入预检结果。
- 预检从记忆记录汇总 AI 来源且声明为已确认的条数，说明这些记录在导入后会显示为待审查，并指出导入确认在本机未经认证。此为来源字段预览，完整记录校验和证据绑定仍由恢复流程执行。
- 扫描和恢复界面显示进度；扫描可取消或重试。恢复处理失败时保留原文件并清理失败的暂存项目。
- 系统诊断可以检查本地浏览器能力并导出不含项目内容的 JSON 报告。
- 支持报告要求用户填写问题概述和复现步骤后才允许下载，并包含用户文字、ThreadPack 版本、浏览器信息、本地能力诊断及最多 100 条当前标签页固定事件代码和时间戳。事件缓冲只存于标签页内存，错误文字、项目数据、路径、凭据和堆栈不在事件日志中记录。
- 备份恢复面板会说明支持版本、旧版迁移和信任边界，并说明页面中断后重新选择原文件，系统会校验已保存前缀后续传。
- 项目搜索具有清晰键盘焦点提示，恢复说明在窄视口下不产生横向溢出。
- 记忆冲突详情可展开比较关联事实的陈述、状态、类别、来源和信任标签，并支持键盘激活。
- 记忆事实卡片可展开状态历史，按当前界面语言显示日期时间；仅能与本机可信事件链逐项匹配的状态事件标为已认证。导入后尚未在本机重新建立信任的事件明确标为未认证。仅根据过期日期投影的状态会单独注明，说明文字提醒状态变化本身不独立验证事实。
- 记忆上下文搜索框现有本地化可访问名称。状态时间线说明、认证状态及日期文字使用满足至少 4.5:1 对比度的颜色，并保留窄屏换行。全站新增键盘可访问的跳过导航链接，跳转到有程序化焦点的主要内容区域。
- 记忆上下文搜索框现有本地化可访问名称。状态时间线说明、认证状态及日期文字使用满足至少 4.5:1 对比度的颜色，并保留窄屏换行。
- 文本和 Markdown 交接预览作为带可访问名称的键盘可聚焦区域，长内容可以用 PageDown 滚动。候选编辑中的证据引用与原文摘录使用不同的现有本地化标签。
- 项目库窄视口布局、归档恢复、项目历史、备份及 MCP 配置入口保留回归覆盖。
- 删除失去调用点的 `projectEmpty` 本地化文案，避免旧空状态和引导文案并存。
- 开发入口从仓库根许可证文档读取应用内文本，并测试它与公共下载版本一致，修复 Vite 开发服务器拒绝从 `public/` 目录使用 `?raw` 导入的问题。
- 阶段 7 CSP 去掉无效的 IPv6 回环来源表达式，拒绝对应的 HTTP 端点，并更新安全边界文档。

## 当前验证

| 验证项 | 结果 | 证据 |
| --- | --- | --- |
| TypeScript 检查 | VERIFIED，退出码 0 | `docs/release/evidence/ultimate-stage8/windows-type-check-backup-preflight-20261201.txt` |
| Node/MCP 单测 | VERIFIED，最新全量串行 273 项中 272 通过、0 失败、1 个 POSIX 专项跳过，退出码 0，用时约 612 秒。既往间歇性子进程失败及隔离重跑另有完整记录 | `docs/release/evidence/ultimate-stage8/windows-unit-tests-memory-accessibility-20261202.txt` |
| Web 与 CLI 生产构建 | VERIFIED，包含 TypeScript 检查、生产 Web 和 CLI 构建，命令退出码 0 | `docs/release/evidence/ultimate-stage8/windows-production-build-memory-status-history-20261202.txt` |
| 项目库 Chromium 浏览器回归 | VERIFIED，串行 16/16 通过。增加扫描摘要和坏备份预检失败/重试/取消，既有首次创建、多语言、诊断隐私、搜索焦点、窄屏、归档和 MCP 配置回归仍通过。并行稳定性仍 NOT VERIFIED | `docs/release/evidence/ultimate-stage8/backup-preflight-project-library-chromium-20261201.txt` |
| 项目记忆 Chromium 浏览器回归 | VERIFIED，当前 `project-memory.spec.ts` 串行 32/32 通过，含 4.4 MiB v9 大文件预检进度、恢复进度、清单拒绝和失败后恢复回归 | `docs/release/evidence/ultimate-stage8/backup-preflight-project-memory-chromium-20261201.txt` |
| 记忆状态历史时间线浏览器回归 | VERIFIED，Chromium 项目记忆全套 32/32；拒绝和过期时间线在 Chromium 2/2、Firefox 1/1、WebKit 1/1 通过。Chromium 覆盖 360px 布局、五种语言、本机认证与导入后未认证状态 | `memory-status-history-project-memory-chromium-final-20261202.txt`, `memory-status-history-lifecycle-chromium-final-20261202.txt`, `memory-status-history-lifecycle-firefox-final-20261202.txt`, `memory-status-history-lifecycle-webkit-final-20261202.txt`, `memory-status-history-authentication-chromium-rerun-20261202.txt`, `memory-status-history-authentication-firefox-20261202.txt`, `memory-status-history-authentication-webkit-20261202.txt` |
| 记忆搜索名称和时间线对比度辅助技术切片 | VERIFIED，按访问名称定位的记忆搜索覆盖英文、简体中文、日语、法语和西班牙语；Chromium 完整记忆套件 33/33，Firefox 和 WebKit 的搜索名称与对比度关键回归各 2/2。Playwright 实算时间线文字对比度不少于 4.5:1，并检查最小 9px 字号 | `accessibility-memory-keyboard-chromium-20261202.txt`, `accessibility-project-memory-chromium-20261202.txt`, `accessibility-memory-firefox-20261202.txt`, `accessibility-memory-webkit-20261202.txt` |
| 全站键盘跳过导航切片 | VERIFIED，五种语言主流程均验证 Tab 可见焦点、Enter 跳转和主内容焦点。该语言套件 7/8。一个既有存储语言回退测试在完整运行中出现一次 `page.goto` 导航中断，隔离重跑 1/1 通过，故将该用例列为一次性波动而不是全套全绿 | `accessibility-skip-link-languages-chromium-20261202.txt`, `accessibility-skip-link-language-fallback-chromium-20261202.txt` |
| 记忆页面无障碍完整回归 | VERIFIED，Chromium 记忆套件 33/33。五语言记忆搜索访问名称、键盘打开状态时间线、信任标签及过期历史投影均有断言 | `accessibility-project-memory-chromium-20261202.txt` |
| 记忆无障碍检查点类型检查与生产构建 | VERIFIED，TypeScript、生产 Web 与 CLI 构建通过 | `windows-production-build-memory-accessibility-20261202.txt` |
| 记忆无障碍检查点 Node/MCP 单测 | VERIFIED，273 项中 272 通过、0 失败、1 个 POSIX 专项跳过，退出码 0，用时约 598 秒 | `windows-unit-tests-memory-accessibility-20261202.txt` |
| 长交接预览键盘滚动 | VERIFIED，文本和 Markdown 两种预览中均验证 Tab 聚焦、PageDown 增加预览滚动位置及继续 Tab 离开。Chromium、Firefox、WebKit 各 1/1 | `accessibility-handoff-keyboard-chromium-final-20261202.txt`, `accessibility-handoff-keyboard-firefox-final-20261202.txt`, `accessibility-handoff-keyboard-webkit-20261202.txt` |
| 候选编辑证据字段访问名称与协作流程 | VERIFIED，Chromium MCP 任务认领、提交候选、按“文件路径或结果引用”和“原文摘录”独立定位编辑、接受冲突、导出与确认备份恢复 1/1 | `accessibility-candidate-evidence-labels-coordination-chromium-20261202.txt` |
| 本检查点 TypeScript 与生产构建 | VERIFIED，`npm run build` 退出码 0，覆盖 TypeScript、单文件 Web 和 CLI 生产构建 | `windows-production-build-handoff-a11y-20261202.txt` |
| 备份来源名称预览 | VERIFIED，项目预检单测 20/20；Chromium 项目库用例 2/2，覆盖与原始文件名不同的备份文件、五种语言名称标签，以及项目摘要、重要记录与事实正文不进入预检结果；TypeScript 与 Web/CLI 构建通过 | `backup-project-name-unit-20261202.txt`, `backup-project-name-preview-chromium-20261202.txt`, `windows-production-build-backup-project-name-20261202.txt` |
| 共享项目重载与恢复全流程 | VERIFIED，Chromium 1/1。显式重新选择目标项目后验证页面重载恢复本地文件连接，随后完成 MCP 候选提交、冲突审阅、接受/撤销/拒绝、备份确认导入和恢复历史检查 | `shared-project-reload-selection-chromium-final-20261202.txt` |
| MCP 引导步骤与格式回归 | VERIFIED，Chromium 2/2（包含配置格式和设置顺序）；五种语言的键盘展开、引导文字及 390px 布局在 Chromium、Firefox、WebKit 各 1/1 | `mcp-guide-locales-keyboard-chromium-20261202.txt`, `mcp-guide-locales-keyboard-firefox-20261202.txt`, `mcp-guide-locales-keyboard-webkit-20261202.txt` |
| 当前 Chromium 项目库完整回归 | VERIFIED，17/17 串行通过，覆盖备份来源名称预览、五语言文案、MCP 引导和既有项目管理流程 | `backup-project-name-project-library-chromium-full-20261202.txt` |
| MCP 引导 TypeScript 检查 | VERIFIED，`npm run check` 退出码 0 | `windows-type-check-mcp-guide-20261202.txt` |
| MCP 引导生产构建 | VERIFIED，`npm run build` 退出码 0，Web 与 CLI 构建完成 | `windows-production-build-mcp-guide-20261202.txt` |
| 支持报告早期运行事件检查点（历史） | VERIFIED，当时事件日志单测 2/2；早期 Chromium 报告隐私回归 1/1。后续新增事件代码与错误路径覆盖见本报告 final3 行 | `support-runtime-events-unit-20261202.txt`, `support-runtime-events-chromium-final-20261202.txt` |
| 支持报告早期完整 Windows Node/MCP 套件（历史） | VERIFIED，275 项中 274 通过、0 失败、1 个 POSIX 专项跳过，退出码 0；被后续 277 项套件取代 | `windows-unit-tests-support-runtime-events-20261202.txt` |
| 支持报告早期 Chromium 项目库套件（历史） | VERIFIED，17/17 串行通过；当前 final3 全套结果见下行 | `support-runtime-events-project-library-chromium-20261202.txt` |
| 支持报告及多语言隐私提示 TypeScript 与生产构建 | VERIFIED，当前候选 `npm run check` 和 `npm run build` 退出码 0 | `support-runtime-events-final3/windows-type-check-support-runtime-events-final6-20261202.txt`, `support-runtime-events-final3/windows-production-build-support-runtime-events-final3-20261202.txt` |
| 支持报告事件改动 TypeScript 与生产构建（历史检查点） | VERIFIED，当时 TypeScript、单文件 Web 和 CLI 构建通过；当前 final3 构建见上行 | `windows-production-build-support-runtime-events-20261202.txt` |
| 阶段 8早期证据包清单（历史） | NOT VERIFIED，该清单当时列出 172 项，计划在后续暂存后核对；该待办不代表 SHA 校验已通过。后续记录过另一个159项证据检查点；本次支持事件 final3 日志使用独立 SHA 清单 | `docs/release/evidence/ultimate-stage8/SHA256SUMS.txt`, `docs/release/evidence/ultimate-stage8/support-runtime-events-final3/SHA256SUMS.txt` |
| 支持报告及运行事件快照浏览器回归 | VERIFIED，当前候选 Chromium 项目库套件 17/17；支持报告隐私与事件代码及五语言隐私提示回归在 Chromium、Firefox、WebKit 各 1/1。测试覆盖工作台剪贴板错误、记忆证据校验错误、项目字段错误、损坏备份预检错误、未处理浏览器错误/拒绝，验证下载字段、事件时间，以及错误文字、堆栈、项目名称/正文/状态/重要记录不进入报告 | `support-runtime-events-final3/support-runtime-events-project-library-chromium-final6-20261202.txt`, `support-runtime-events-final3/support-runtime-events-report-chromium-final6-20261202.txt`, `support-runtime-events-final3/support-runtime-events-report-firefox-final6-20261202.txt`, `support-runtime-events-final3/support-runtime-events-report-webkit-final6-20261202.txt`; all log hashes in `support-runtime-events-final3/SHA256SUMS.txt` |
| 恢复前语义迁移预览 | VERIFIED，预检以不含正文、事实主题或证据引用的汇总显示目标版本及 AI 来源且声明为已确认的事实计数，并说明恢复时仍有效的记录将进入待审查投影，已过期记录仍保留为历史。Chromium 项目库 16/16（包含 360px 窄屏无溢出）、记忆全套 32/32及 AI 确认转换复核 1/1；Firefox、WebKit 的五语言预检和 AI 声明确认转换各 2/2 | `migration-preview-project-library-chromium-final-20261202.txt`, `migration-preview-project-memory-chromium-20261202.txt`, `migration-preview-project-memory-chromium-final-20261202.txt`, `migration-preview-firefox-20261202.txt`, `migration-preview-webkit-20261202.txt`, `migration-preview-unit-focused-20261202.txt` |
| 备份预检摘要与失败重试五语言界面 | VERIFIED，英文、简体中文、日语、法语和西班牙语均验证有效扫描摘要、损坏文件失败说明及重试反馈。Chromium、Firefox、WebKit 各 1/1 | `backup-preflight-locales-chromium-20261201.txt`, `backup-preflight-locales-firefox-20261201.txt`, `backup-preflight-locales-webkit-20261201.txt` |
| v9 清单拒绝及大文件扫描/恢复进度 Firefox | VERIFIED，2/2 通过 | `backup-preflight-memory-firefox-20261201.txt` |
| v9 清单拒绝及大文件扫描/恢复进度 WebKit | VERIFIED，2/2 通过 | `backup-preflight-memory-webkit-20261201.txt` |
| 当前候选类型检查与生产构建 | VERIFIED，最新候选源码通过 TypeScript 检查、生产 Web 与 CLI 构建 | `windows-production-build-memory-accessibility-20261202.txt` |
| 支持报告早期 TypeScript 与生产构建（历史） | VERIFIED，当时 TypeScript、生产 Web 与 CLI 构建通过；当前候选 final3 构建见下行 | `windows-production-build-support-runtime-events-20261202.txt` |
| 支持事件日志 Node/MCP 单测 | VERIFIED，日志单测 4/4 通过；当前完整 Windows Node/MCP 套件为 277 项中 276 通过、0 失败、1 个 POSIX 专项跳过，退出码 0。 | `support-runtime-events-final3/support-runtime-events-unit-final-20261202.txt`, `support-runtime-events-final3/windows-unit-tests-support-runtime-events-final3-20261202.txt` |
| 语义迁移预览检查点 Node/MCP 单测 | VERIFIED，最新两次完整串行运行均为 273 项中 272 通过、0 失败、1 个 POSIX 专项跳过，退出码 0，用时约 586 秒和 603 秒。更早的两类间歇失败、隔离复跑及限制另行记录 | `windows-unit-tests-migration-preview-final-20261202.txt`, `windows-unit-tests-migration-preview-final2-20261202.txt`, `windows-unit-tests-migration-preview-attempt-20261202.txt`, `migration-preview-full-suite-retry-review-20261202.md`, `migration-preview-mcp-inbox-eight-client-final-20261202.txt`, `migration-preview-mcp-task-lease-isolated-20261202.txt` |
| 语义迁移预览检查点类型检查与生产构建 | VERIFIED，TypeScript、生产 Web 和 CLI 构建均通过 | `windows-production-build-migration-preview-20261202.txt` |
| 冲突详情键盘和 360px 布局 | VERIFIED，替代审查流程在 Chromium、Firefox、WebKit 各 1/1 通过 | `project-memory-conflict-details-responsive-chromium-20261201.txt`, `project-memory-conflict-details-responsive-firefox-20261201.txt`, `project-memory-conflict-details-responsive-webkit-20261201.txt` |
| 冲突详情检查点类型检查、Node/MCP 和生产构建 | VERIFIED，当时的 Windows 类型检查通过；269 项 Node/MCP 测试 268 通过、0 失败、1 个 POSIX 专项跳过；生产 Web 与 CLI 构建通过 | `windows-type-check-memory-conflict-details-20261201.txt`, `windows-unit-tests-memory-conflict-details-20261201.txt`, `windows-production-build-memory-conflict-details-20261201.txt` |
| 焦点环、窄屏恢复及诊断流程 Firefox | VERIFIED，3/3 通过 | `docs/release/evidence/ultimate-stage8/project-library-accessibility-review-firefox-final-20261201.txt` |
| 焦点环、窄屏恢复及诊断流程 WebKit | VERIFIED，3/3 通过 | `docs/release/evidence/ultimate-stage8/project-library-accessibility-review-webkit-final-20261201.txt` |
| 备份迁移说明、恢复流程及五语言文案 Firefox | VERIFIED，2/2 通过 | `docs/release/evidence/ultimate-stage8/project-library-migration-guide-firefox-20261201.txt` |
| 备份迁移说明、恢复流程及五语言文案 WebKit | VERIFIED，2/2 通过 | `docs/release/evidence/ultimate-stage8/project-library-migration-guide-webkit-20261201.txt` |
| 五语言词典检查 | VERIFIED，2/2 通过 | `docs/release/evidence/ultimate-stage8/i18n-migration-guide-20261201.txt` |
| 五语言空项目下一步单项复核 | VERIFIED，5/5 浏览器上下文通过 | `docs/release/evidence/ultimate-stage8/project-library-empty-next-step-20261201.txt` |
| 焦点可见性与窄屏恢复面板 | VERIFIED，Chromium 项目库全套 16/16，搜索框焦点环与窄屏恢复面板各有明确断言；Firefox、WebKit 关键组各 3/3 通过 | `project-library-accessibility-review-chromium-final-20261201.txt`, `project-library-accessibility-review-firefox-final-20261201.txt`, `project-library-accessibility-review-webkit-final-20261201.txt` |
| 生产 CSP Chromium | VERIFIED，1/1 通过，无浏览器无效来源警告 | `docs/release/evidence/ultimate-stage8/csp-chromium-20261201.txt` |
| 生产 CSP Firefox | VERIFIED，1/1 通过，无浏览器无效来源警告 | `docs/release/evidence/ultimate-stage8/csp-firefox-20261201.txt` |
| 生产 CSP WebKit | VERIFIED，1/1 通过，无浏览器无效来源警告 | `docs/release/evidence/ultimate-stage8/csp-webkit-20261201.txt` |
| AI 提案证据与 CSP 浏览器流程 | VERIFIED，Chromium 1/1 通过 | `docs/release/evidence/ultimate-stage8/ai-extraction-chromium-20261201.txt` |
| 桌面和窄视口布局复核 | VERIFIED，实际浏览器截图经缩略图拼图检查 | `docs/release/evidence/ultimate-stage8/first-project-layout-desktop.png`, `first-project-layout-mobile.png` |
| 开发服务器启动和项目库打开 | VERIFIED，Chromium 冒烟检查无控制台错误、页面异常或网络请求错误 | `docs/release/evidence/ultimate-stage8/development-server-smoke-20261201.txt` |
| 阶段 7 已提交证据清单 | VERIFIED，按 Git 提交字节核对 21 项 SHA-256 | `docs/release/evidence/ultimate-stage7/inbox-persistence-faults/SHA256SUMS.txt` |
| 阶段 8 本检查点证据 | VERIFIED，159 个证据文件的 SHA-256 均与暂存 Git 对象字节相符，0 项差异 | `docs/release/evidence/ultimate-stage8/SHA256SUMS.txt` |

生产构建生成的 HTML 为单文件 Web 产物，Playwright 使用同一 Vite 生产预览构建运行浏览器检查。AI 端点回归请求被 Playwright 本地路由截获，未联系外部服务。

阶段8有两次被中断的全量 Node/MCP 执行。它们的日志没有测试汇总，被保留为未完成尝试且未计为通过。备份预检开发中的失败尝试和纠正记录在 `backup-preflight-failure-review-20261201.md`。其中 Node 夹具、语言测试夹具和完整项目历史测试都在修正后通过隔离与最终全套运行。较早的 Chromium 项目库并行运行有三个失败用例，三项隔离重跑和当时的完整串行套件均通过。当前候选没有重新运行并行浏览器套件，并行稳定性仍为 NOT VERIFIED。

本轮最终两次全量 Node/MCP 套件均通过。此前有三次全量尝试出现两类间歇失败。一次长时间 task-lease 子进程响应在 JSON 解析时截断，另两次八客户端并发测试有子进程以退出码 1 结束。task-lease 解析失败来自子进程响应，不是 inbox JSONL 数据损坏。受限的 task-lease 和八客户端用例隔离重跑均通过。八客户端测试现在会在断言失败时附带各子进程退出码、stdout 和 stderr。历史失败保留于 `docs/release/evidence/ultimate-stage8/windows-unit-tests-migration-preview-attempt-20261202.txt`，task-lease 失败的可见控制台结果摘要和限制记录于 `docs/release/evidence/ultimate-stage8/migration-preview-full-suite-retry-review-20261202.md`。最终两次完整运行通过，但更长时间和更高并发下的稳定性仍未验证。

记忆状态时间线使用已有的生命周期记录，不改变事实状态或签名事件。首次完整 Chromium 记忆套件运行中，新增时间线说明使一项旧断言的 `.locator('p')` 同时匹配事实陈述与时间线说明，结果为 31/32。断言已改为只选择事实正文，隔离回归和后续全套均通过。时间线仅在事实状态历史包含多条记录时展开。历史缺失时界面不会展示推导出的状态变更事件。界面只在状态事件与本机已验证事件的 ID、哈希、密钥、对象和目标状态全部匹配时显示本机认证标记。它不把状态历史本身当作事实或证据的独立验证。

语义迁移预览从流式预检读取每条 `memory` 记录的来源和声明状态，只输出 AI 来源且声明已确认的记录数量。预检说明恢复时仍有效的记录会显示为待审查，已过期记录仍保留为历史，并指出导入确认尚未在本机认证。目标版本、清单状态、记录分类计数和此数量不会包含项目名称、记忆主题、陈述或证据引用。测试用的 v9 清单即使一致，也不能替代恢复时的完整事实、证据绑定和信任链验证。Chromium 项目库初次全套有 15/16 通过，唯一失败是旧的 `.locator('p')` 同时命中原预检摘要和新增迁移说明，缩窄定位后该套件通过。随后按过期事实投影边界修订了文案，项目库全套中两个断言仍期待旧文案，另一次记忆回归也残留旧信任提示预期。更新对应选择器和文案断言后，最终 Chromium 项目库套件 16/16、记忆 AI 声明确认复核 1/1 通过，Firefox 和 WebKit 的五语言预检与 AI 复核各 2/2 通过。每次失败尝试及修正后的日志均保留。AI 声明确认的真实逐条完整性仍在恢复阶段校验，语义预览只反映源备份声明，真实历史备份兼容性仍未验证。

证据文本按 UTF-8/LF 保存，并移除命令输出中纯格式性的行末空白。测试名称、结果、摘要、错误信息及堆栈内容保留。`SHA256SUMS.txt` 校验提交后的证据文件字节。

## 尚未验收的阶段 8 工作

以下能力仍需各自实现和验证，不能依据本检查点标记为通过：

- 安装、首次启动、项目连接和客户端配置的完整引导。2026-12-10 新增首次使用三步向导，提供本地会话导入/粘贴/示例、首项目入口，以及指向项目库 MCP 指南的客户端配置说明；旧版已有语言偏好的用户不会被重新展示新手向导。向导文案覆盖五种语言。`npm run check`、五语言字典测试 2/2 和生产 Web/CLI 构建通过。回归 spec 覆盖首次出现、安装帮助回退、首项目创建后 MCP 指南展开、步骤导航、关闭持久化和旧用户跳过，但未运行。曾用不符合本项目浏览器规则的本机 Edge 操作检查步进时发现 React 插入错误，加入按步骤重建动作区的修复；该浏览器操作不作为验收证据，修复后的 UI 运行仍 **NOT VERIFIED**。真实 PWA 安装提示及外部客户端连接也仍 **NOT VERIFIED**，因此完整引导保持未验收。
- 真实历史备份验收及超出页面中断范围的恢复可靠性。备份向导现在包含只读预检、匿名逐条记忆状态预览、显式恢复确认、记录进度和导入结果摘要。结果显示源/目标格式、各类已验证记录数、v9 清单或旧版记录验证方式，以及导入签名历史的设备信任状态。完整结构、跨记录关系、证据绑定和签名信任链仍在用户确认后执行恢复时验证，预检不生成会话或事实正文的逐字段差异。页面中断续传由持久检查点支持，用户重选原文件后系统重放并验证已写入前缀。真实历史备份兼容性、进程强杀、断电、磁盘耗尽及任意 IndexedDB 崩溃点后的恢复仍未验证。
- 支持报告现可包含问题概述、复现步骤、ThreadPack 版本、浏览器 User-Agent、本地能力诊断，以及同源打开标签页共享的最多 100 条固定事件代码和时间戳。事件在当前标签页会话的 `sessionStorage` 中保留，页面刷新后可恢复；storage 不可用时当前页内存日志仍可用。全局捕获未处理的浏览器错误和拒绝；工作台错误提示、项目库操作/预检错误与项目记忆错误会记录固定代码。报告不自动包含项目名称、对话正文、项目状态、重要记录、文件路径、凭据、原始错误消息或堆栈。导出前仍需用户显式填写摘要和复现步骤并点击下载。当前事件不是跨客户端关联的时间线，支持报告格式为 v2。此同步和刷新恢复经单测验证，尚未做浏览器/Electron runtime 验证。
- 项目历史、记忆生命周期、证据、冲突和任务管理的整体易用性检查。
- 全部阶段 8 页面、五种语言以及键盘和辅助技术的完整验收。当前只完成项目库部分键盘焦点、局部文案和窄屏检查。

记忆无障碍检查点由独立审查发现并修复两个局部缺口。上下文搜索框加入可本地化的可访问名称，浏览器测试按访问名称填写并检查五种界面语言。状态时间线说明、认证状态和日期颜色加深至对浅色底至少 4.5:1 的实算对比度，字号至少 9px。测试直接读取浏览器计算样式并计算对比度。Chromium 完整记忆套件通过 33/33，包含键盘打开时间线、窄屏与本机/导入信任状态；Firefox、WebKit关键回归各 2/2。全站跳过导航链接支持五种语言，并在 Chromium 验证键盘焦点、可见性及激活后的主内容焦点。语言套件为 7/8，唯一失败是既有回退用例导航偶发中止，单项重跑 1/1 通过。上述浏览器结果是有限页面与流程检查，不代表屏幕阅读器或完整全站辅助技术验收。

后续无障碍切片修复了交接预览独立滚动区域无法通过键盘进入，以及候选编辑中证据引用和摘录字段标签重复的问题。纯文本 `<pre>` 和 Markdown 根节点现在都是带“交接预览”可访问名称的 `region`，可以用 Tab 聚焦并以 PageDown 滚动。候选编辑复用五种语言均已有的文件/结果引用和原文摘录标签。更新后的预览回归在 Chromium、Firefox 和 WebKit 各通过 1/1。Chromium MCP 项目协作流程通过 1/1，实际经过候选编辑、接受冲突和备份预检确认。跨重载共享文件用例最初未在项目库重新选择被测共享项目，之后续用的是最近更新的隔离项目。更新项目选择后，又发现测试缺少冲突详情限定器和新恢复确认步骤。最终修正测试并在 Chromium 1/1 跑完整共享、候选审查、备份恢复与历史流程通过。早期三次 WebKit/定位尝试的失败输出均保留，最终 WebKit 键盘用例重跑通过。构建检查覆盖 TypeScript、Web 与 CLI 生产构建。完整辅助技术、屏幕阅读器及全站键盘验收仍未完成。

恢复前预检还显示经过验证的备份项目名称，帮助用户辨认重命名的导出文件。只有名称进入恢复预览，项目摘要、重要记录及事实正文仍不进入预检结果。Chromium 用重命名后的 JSONL 文件名测试了五种语言和隐私边界，项目记忆单测 20/20，项目库浏览器测试 2/2，TypeScript 和 Web/CLI 生产构建通过。名称以纯文本呈现，预检只读取已经过格式校验的头部字段。

跨重载共享文件用例现已通过 Chromium 1/1。第一次通过恢复预览重构后的测试遗漏了重新选择目标项目，页面恢复时按最近更新时间选中了另一个项目。随后一次运行暴露了冲突详情令旧文本过滤器匹配两张记忆卡片的问题，下一次运行暴露备份恢复测试遗漏显式确认。修复项目选择、正文定位和确认步骤后，整条流程验证了刷新后连接状态、MCP 候选审阅、冲突历史、下载备份及恢复副本。三次失败尝试和最终日志均已保留。

MCP 设置引导现在提供本地化分步说明，按安装 CLI、选择共享文件路径、应用配置并重启客户端、运行 `threadpack mcp --check` 的顺序引导用户。文案明确本地检查不代表桌面客户端已连接或调用工具。五语言浏览器测试以键盘展开/收起引导，核验四个步骤且在 390px 视口无横向溢出，Chromium、Firefox、WebKit 各 1/1。Chromium 同时复核 Codex、Claude Code、WorkBuddy 和通用 JSON 配置格式，包含只读默认值。TypeScript 检查、生产 Web 与 CLI 构建通过。此引导仍不等同于干净环境安装或真实客户端连接验收。

恢复预览和 MCP 设置引导改动后的完整 Chromium 项目库回归通过 17/17。

客户端引导步骤、五语言测试和生产构建检查点提交：`23ed1a4cfe855dd9ade9454d64fe2e17529bee79`

恢复预览及客户端引导后的完整 Chromium 项目库回归检查点提交：`023b654b589ba3fd6ed2ed6c5e572e6af83c9498`

阶段 6 的 WorkBuddy 本地访问边界 P1 及真实跨客户端读写与人工审核闭环仍开放。阶段 7 的真实磁盘耗尽、任意崩溃边界、多小时性能、其他 POSIX 文件系统 ACL 行为和同一操作系统用户隔离仍未验证。当前阶段不宣称阶段 6、阶段 7 或整体产品目标完成。

## 下一步入口

继续沿阶段 8 的剩余体验要求推进，优先处理真实历史备份兼容性、整体记忆与任务体验审查及完整辅助技术验收。逐条迁移投影和页面级恢复续传已有独立检查点；它们不等于完整迁移向导，也不证明进程强杀、断电或磁盘耗尽后的恢复。真实 WorkBuddy、Codex 或其他账号交互按原任务书的授权条件处理，合成测试不会替代真实客户端验收。

## 2026-12-03：逐条记忆迁移预览

本检查点把原有声明级计数扩展成匿名逐条记忆状态预览。预检开始时捕获固定时间，并对每条 memory 记录验证 SHA-256 内容指纹、类别/来源/状态枚举、创建时间及可选过期时间。预览规则与导入后的只读状态投影一致：扫描时仍有效的 AI 来源 confirmed 显示为 needs-review；已到期的非终态显示为 expired；用户来源 confirmed 保留其生命周期显示状态，但导入确认仍未在本机认证；已有终态保持历史状态，生命周期事件仍未认证。预览是解释性投影，不回写备份或已导入数据；恢复流程会重新读取原文件并继续完整结构、跨记录关系、证据绑定和签名链验证。

返回结果每条只保留 5 个枚举字节；备份头限制最多 100,000 条记忆，因此摘要数据上限为 500 KB。界面以备份顺序编号，每页最多渲染 50 条。预览省略事实 ID、项目 ID、主题、陈述、证据引用/摘录、指纹和签名载荷。说明文案显示按扫描开始时间计算，并提示在恢复前可能到期。中、英、日、法、西五种语言均有逐条文案和固定状态标签。

验收结果：

- **VERIFIED**：Windows 类型检查 `npm run check` 退出码 0。
- **VERIFIED**：完整 Node/MCP 套件 278 项中 277 通过、0 失败、1 个 POSIX 专项跳过，退出码 0，运行约 579 秒。该跳过测试针对 POSIX 文件权限，Windows 上不适用。
- **VERIFIED**：聚焦语言及项目记忆 Node 测试 23/23。
- **VERIFIED**：生产 Web 与 CLI 构建通过，日志位于本检查点证据目录。
- **VERIFIED**：Chromium 项目库串行回归 18/18，包含 360px 窄屏、五语言逐条文案、隐私哨兵、55 条记忆分页、取消/重试和现有项目流程。
- **VERIFIED**：Chromium AI 声明确认为已确认的导入流程 1/1；预览显示 needs-review，随后实际恢复也呈现为需要审查。
- **VERIFIED**：Firefox 和 WebKit 各通过逐条记忆分页及五语言恢复流程 2/2。
- **VERIFIED**：单测覆盖 v2–v8 与 v9 的记忆行、过期边界、终态优先级、用户确认未认证、损坏指纹/类别拒绝和正文/ID/证据不泄露。
- **VERIFIED**：独立只读复核未发现阻断性状态语义、隐私或内存上限问题。

本轮有一次项目库浏览器运行使用了旧的英文文案断言，17/18 通过。更新断言后，最终串行套件 18/18 通过；首次展开逐条 `<details>` 的记忆恢复测试也因列表默认折叠而失败，修正为显式展开后通过。另一次并行启动 Playwright 因固定端口 4318 被另一个预览服务器占用而未能启动，该运行未计为测试结果。失败与最终复验日志均保存在证据目录，没有把失败尝试计作通过。

**NOT VERIFIED**：真实历史 v1–v9 备份语料的兼容性；浏览器/进程任意崩溃后的持久化断点续传；大型备份在内存压力与磁盘耗尽下的行为；屏幕阅读器、全站键盘和完整辅助技术；完整阶段 8 及阶段 6/7/9 的开放验收。此项只补齐逐条迁移投影，不是完整迁移向导或恢复续传。阶段 8 与长期产品目标仍未完成。

实现、测试与证据提交：`609e2ee090dd3c3c4e331de720fa848f93b74968`。验收报告、路线图、架构、迁移策略和矩阵文档提交：`65afcdd8821c236a2817282dee07588d32b320b8`。Firefox/WebKit 补充回归与更新的哈希清单保存在同一证据目录。证据索引：`docs/release/evidence/ultimate-stage8/migration-preview-per-fact-20261203/SHA256SUMS.txt`。

## 2026-12-03：并发恢复暂存租约

只读恢复审查发现一项数据一致性竞态：旧流程仅按 `restoringSince` 是否早于 24 小时回收暂存，没有续租。另一标签页若在长恢复运行超过该阈值后读取项目列表，可以删除暂存项目和此前写入的会话/revision；旧写入事务没有核对暂存所有权，仍可能继续写记录并最终发布缺少历史的项目。

现有恢复在创建独立暂存项目时分配本地租约令牌和到期时间。会话、revision、记忆/候选/任务批次、信任记录及最后发布事务都会在同一个 IndexedDB 读写事务内检查令牌并续租。长扫描每小时续租一次。暂存清理也锁定 `projects` store，只回收已到期租约；没有租约字段的旧暂存记录继续沿用 24 小时回收规则。若清理先删除暂存，后续写入因令牌或项目记录缺失而中止；若写入先续租，清理会看见新期限并保留暂存。异常清理只删除当前令牌拥有的暂存项目。

验收结果：

- **VERIFIED**：双标签页 Chromium 回归将时间推进 25 小时，并在另一标签页打开项目库；活动恢复暂存（含已写入 session）仍隐藏于项目列表且保持租约。恢复随后完整发布 1 个项目，session/revision 计数、迁移记录均完整，发布后不再保留 lease 字段。
- **VERIFIED**：旧版 lease-less 过期暂存仍按 24 小时清理；带过期租约的暂存也被回收。清理后从保留的原文件恢复成功。
- **VERIFIED**：完整项目记忆 Chromium 套件 41/41、完整项目库 Chromium 套件 18/18。
- **VERIFIED**：聚焦记忆/生命周期 Node 单测 25/25，Windows TypeScript 检查通过。
- **VERIFIED**：Windows Node/MCP 278 项中 277 通过、0 失败、1 项 POSIX 专项跳过；类型检查和生产 Web/CLI 构建通过。
- **VERIFIED**：独立只读复审确认所有恢复写入和最终发布均在同事务检查租约；清理与写入经共享 `projects` store 串行化。

两次早期端到端尝试的断言问题已保留在本节证据：一处把已有的 `Memory project` 计入恢复项目数量，一处在新恢复尚未发布时选中了既有项目。更新为按暂存 ID 和实际导入项目定位后，两标签页回归及全部最终套件通过。

**NOT VERIFIED**：Firefox/WebKit 上的租约并发专项回归；浏览器进程被强杀、操作系统崩溃/断电、磁盘耗尽、任意 IndexedDB 提交崩溃点和真实长时间设备运行。该租约只避免活动恢复暂存被过期清理；独立检查点已验证页面级中断后的前缀校验续传，用户仍须重新选择原文件。上述进程/操作系统故障下的恢复仍未验证。

本检查点源码、测试和 7 项哈希验证证据提交：`8352b13b5865240082a66c0e59dac05902078bba`。证据索引：`docs/release/evidence/ultimate-stage8/restore-lease-20261203/SHA256SUMS.txt`。架构、迁移策略、路线图、验收矩阵和阶段报告在后续文档检查点提交。

## 2026-12-03：任务进度卡片与备份扫描完成播报

任务记忆卡片现在在审查状态旁单独显示 `taskState` 标签，例如“需要审查 · 进行中”或“需要审查 · 受阻”。标签只出现在 task 类事实；它不改变事实 lifecycle status、证据关系或信任状态。使用既有五语言任务状态词条，并在 360px 视口验证无页面横向溢出。

备份预检完成提示现在是独立命名的 `role="status"`，用于播报简短的扫描完成状态。含有最多 50 条记忆的详情和翻页列表不包含在 live status 内，避免每次翻页播报整页记录。浏览器测试逐语言核对该 status role 和逐条内容。

验收结果：

- **VERIFIED**：任务进度与审查状态分开展示，普通 preference 记录不出现 task progress badge；中、英、日、法、西五种语言和 360px 布局通过。
- **VERIFIED**：该任务卡片用例在 Chromium、Firefox、WebKit 各 1/1 通过。
- **VERIFIED**：备份扫描完成的命名状态 role、五语言备份预检/逐条预览在 Chromium、Firefox、WebKit 各 1/1 通过。
- **VERIFIED**：当前完整 Chromium 项目记忆 42/42、项目库 18/18；TypeScript 与生产 Web/CLI 构建通过。

早期浏览器测试尝试分别因表单定位未选中可用消息、语言切换后仍复用语言相关的 dialog 名称定位器而失败；改为选择首个有效消息并使用稳定事实容器定位后，最终测试通过。一次 Firefox 多语言恢复运行超过该既有测试 30 秒默认时间上限，页面已走完整个西班牙语流程但 runner 超时；延长此多流程测试预算后 Firefox 27.5 秒通过，WebKit 30.9 秒通过。这些尝试未作为通过证据计数，输出保存在该检查点证据目录。

**NOT VERIFIED**：屏幕阅读器与辅助技术组合、人工辅助技术检查、全站键盘导航、完整阶段 8 与整体产品验收。ARIA role 和浏览器可访问树断言不代替手工屏幕阅读器验收。

该 UI 检查点源码与测试提交：`374e86d1480a17596e0db00d7da6286c5e6e34f6`。证据索引 `docs/release/evidence/ultimate-stage8/task-progress-status-20261203/SHA256SUMS.txt` 的 11 个条目已核验。路线图、验收矩阵和本阶段报告在后续文档检查点提交中同步更新。

## 2026-12-03：任务认领历史状态

任务认领状态实现、五语言文案与浏览器/Node 回归提交：`edf05f949549dcc5e083ca5a2550187d797891d2`。任务协作复核发现，认领历史接口返回 claimed、renewed、released 的每条事件，但 UI 只判断 `active` 和 action `released`；因此被续租取代的旧事件以及任务当前不可认领时的最新 lease 都被错误显示为“已过期或失效”。

现在 `listProjectTaskClaims` 为每条历史事件计算五种显示状态：最新的有效认领为 active，最新 released 事件为 released，已到时间为 expired，较早事件为 superseded，仍在有效期内但任务目前未确认、有冲突、已完成或受阻为 task-ineligible。对 task-ineligible 的提示明确租约仍保留到释放或到期。renew 时旧的 claimed/renewed event 仍有历史记录，但不再冒充当前所有者；浏览器 Context/Tasks 仍只列当前可参与任务的 active claims。外部客户端标签仍是未验证协调元数据。

验收结果：

- **VERIFIED**：状态推导 Node 回归覆盖 active、superseded、released、expired、unconfirmed/conflicted/done/blocked 的 task-ineligible 五类行为，独立用例 1/1；完整 `tests/project-memory.test.ts` 26/26。
- **VERIFIED**：Chromium 共享文件 + MCP candidate review 浏览器流程 1/1；覆盖 claim → renew → 旧事件标 superseded → 接受冲突候选后任务标为 task-ineligible → 显式 release 导入共享快照 → 备份和恢复后保留历史。
- **VERIFIED**：Windows TypeScript 检查和生产 Web/CLI 构建通过。
- **FAILED，不能记为全量通过**：Windows `npm test` 283 项中 281 通过、1 失败、1 项 POSIX-only 跳过。唯一失败是 `MCP task leases prevent duplicate owners and bind result proposals to an active claim` 在 Windows MCP client registry ACL 子进程中失败；独立重跑该用例 1/1 通过。ACL/子进程宿主稳定性仍 NOT VERIFIED。
- **NOT VERIFIED**：Firefox/WebKit 完整共享文件 + MCP 协作流程、自动因 task-ineligible 释放租约策略、真实客户端身份认证及整体阶段 8/9 验收。

三次协调浏览器早期尝试发现共享快照文件要等浏览器端导入 inbox release 后才包含释放事件。第一次在候选审查前过早刷新 inbox，第二次检查 toast 后立即读取快照，均未证明持久化 release。最终用例显式检查 inbox，再等待共享快照包含对应 release event 后通过。所有尝试均保留在 `docs/release/evidence/ultimate-stage8/task-claim-state-20261203/`。本检查点不把 MCP 临时 claim 看成 authenticated client identity，也不在 task 状态改变时自动伪造 release 事件。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-03：页面级恢复续传说明与跨浏览器复核

恢复指引源码与五语言浏览器测试提交：`51ba1e8`。恢复指引曾说中断后必须从头开始，与阶段 3 已验证的页面级检查点实现不符。五种语言现在说明用户需重新选择原文件，ThreadPack 会从头重放并验证已保存前缀后继续；同时明确进程强杀、断电和磁盘耗尽后的恢复没有验证。本检查点只改文案和浏览器断言，不修改恢复事务。

验收结果：

- **VERIFIED**：五语言恢复说明及本地化字典完整性；Playwright 项目库流程在 Chromium、Firefox、WebKit 各 1/1 通过。
- **VERIFIED**：同一条已保存前缀回放、篡改前缀拒绝和重新选原文件续传流程在 Chromium、Firefox、WebKit 各 1/1 通过。
- **VERIFIED**：Windows `npm run check`、生产 Web/CLI 构建及五语言字典 Node 回归 1/1 通过。
- **NOT VERIFIED**：浏览器进程强杀、操作系统崩溃/断电、磁盘耗尽、任意 IndexedDB 写入崩溃点、真实历史备份语料、完整阶段 8 与整体产品验收。全量 Node/MCP 套件未为仅文案/断言改动重跑；不得将本检查点描述为全量套件通过。

日志与 SHA-256 清单见 `docs/release/evidence/ultimate-stage8/restore-resume-guidance-20261203/`。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-03：界面状态本地化、诊断重试与文字可读性

独立阶段 8 UI 审查发现三个可以本地修复并验证的缺口。项目记忆上下文摘要硬编码显示英文 `Projection v1`。重复运行本地诊断前没有清空上一次的 `diagnosticReport`，因此这次诊断失败时，旧结果仍可能出现并作为当前报告下载。项目库首次引导、项目列表、会话元数据、归档状态和历史等辅助文字在白色界面上使用了低对比度的浅色文本和 8–10px 字号。

投影版本标签现在使用完整的五语言字典。每次开始诊断都会清除上一个成功结果；本次检查失败后下载报告的区域会保持隐藏，直到用户重新运行诊断成功。项目库受影响的辅助文字颜色加深至 `#5a6d86`，对应元数据字号提升到 10–11px。新增浏览器回归按最近不透明背景计算对比度，并检查 360px 页面及对话框无横向溢出。

实现和验证结果如下：

- **VERIFIED**：上一次诊断成功后注入 `navigator.storage` 访问失败，再次诊断会清除旧结果并隐藏报告下载入口。Chromium 单流程通过。
- **VERIFIED**：项目记忆上下文版本摘要在英文、简中、日语、法语、西语逐项断言。Chromium、Firefox、WebKit 通过。
- **VERIFIED**：项目列表/详情日期、归档标题/说明、会话元数据、历史、首次引导和空项目下一步说明实算对比度均至少 4.5:1；360px 页面及对话框无水平溢出。Chromium、Firefox、WebKit 均通过。
- **VERIFIED**：Chromium 聚焦浏览器回归 3/3；Firefox、WebKit 各 2/2。五语言字典 Node 测试 1/1、Windows 类型检查和生产 Web/CLI 构建通过。
- **VERIFIED**：两次独立完整 Windows Node/MCP 套件均为 283 项中 282 通过、0 失败、1 项 POSIX-only 权限测试按平台跳过，运行时间分别约 543 秒和 522 秒。
- **NOT VERIFIED**：人工屏幕阅读器、辅助技术组合、全站键盘审计、Firefox/WebKit 诊断故障注入、并行浏览器稳定性，以及完整阶段 8 和最终产品验收。浏览器可访问树、颜色计算及单个页面流程不能替代这些验收。

实现、测试和样式提交：`e92a29b4405cb21c3e364a048a6f4c9a4f1fd20c`。所有执行日志与 SHA-256 清单位于 `docs/release/evidence/ultimate-stage8/ui-consistency-20261203/`。早期两次浏览器尝试中，一次选择器同时匹配了记忆面板和会话空状态，另一次在旧报告被正确移除后仍期待下载按钮显示为 disabled。测试已分别缩小定位范围，并断言下载入口已消失；最终验证结果以上述最终日志为准。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-03：对比度断言补充复验

在上述证据提交前，又将首次引导对话框中的项目隐私说明和敏感备份提示加入对比度检查。敏感备份提示的 `#8c715f` 在白色背景上的当前计算值为 4.52:1。最终 Chromium 项目库浏览器套件通过 **19/19**；新增对比度断言在 Chromium、Firefox、WebKit 各通过 **1/1**。Windows Node/MCP 套件复跑通过 **282/283**，失败 0，另 1 项 POSIX-only 权限测试按平台跳过，运行时间约 528 秒。隔离候选 worktree 的 TypeScript 检查和生产 Web/CLI 构建通过。

一次最初的 Playwright 命令因未设置配置所需的 `THREADPACK_BROWSER=chromium` 而未选择任何项目，未运行测试；修正浏览器选择后，19 项全部通过。历史对比度尝试中还出现过定位超时和 strict-mode 多元素匹配。虽然文件名为 `library-contrast-chromium-final.txt`，该日志本身仍是一次失败尝试；后续通过日志是 `chromium-focused-pre-footnote-check.txt` 的 3/3、最终 Chromium 项目库 19/19，以及三浏览器新增对比度断言各 1/1。该命令错误、失败尝试和最终日志均保存在证据目录。更新的 `SHA256SUMS.txt` 对目录中的每个证据文件计算哈希。屏幕阅读器、人工辅助技术审查、全站键盘导航和完整产品验收仍为 **NOT VERIFIED**。

本次扩展的双提示对比度断言、三浏览器回归和 SHA-256 清单提交为 `80ba404a14a254641072f276d541bf3881619aed`。

## 2026-12-03：系统诊断与支持报告对比度

系统诊断和报告事件列表原先分别用 `#7b8798`、`#71839b` 显示不支持状态及事件代码，对应背景上的小字号对比度约 3.58:1 和 3.87:1。状态现在使用 `#596d87`，事件代码改为 9px 的 `#5a6d86`。复用支持报告真实流程并显式模拟文件选择器不受支持，确保两个状态和固定事件代码都进入可见报告预览。

- **VERIFIED**：诊断不支持状态 2 项与最近事件记录的对比度断言在 Chromium、Firefox、WebKit 各通过 1/1。
- **VERIFIED**：最终 Windows Chromium 项目库浏览器套件通过 19/19；TypeScript 检查和生产 Web/CLI 构建通过。
- **VERIFIED**：完整 Windows `npm test` 共 283 项，282 通过、0 失败、1 项 POSIX-only 测试按平台跳过，退出码 0。
- **NOT VERIFIED**：完整无障碍验收、人工辅助技术审查、屏幕阅读器及全站键盘覆盖、浏览器并行稳定性和完整阶段 8/整体产品验收。

日志及逐文件 SHA-256 清单见 `docs/release/evidence/ultimate-stage8/diagnostics-contrast-20261203/`。项目记忆的有效祖先透明度断言和最终 50/50 Chromium 回归日志见 `docs/release/evidence/ultimate-stage8/memory-contrast-review-20261203/`。

## 2026-12-03：密钥撤销前显式确认

密钥列表中的签名密钥撤销按钮现在先展示确认提示，说明撤销会保留已有签名历史；用户可取消，或再明确确认。提示及按钮补齐英文、简体中文、日语、法语、西班牙语文案。取消路径不会调用撤销接口，确认路径仍写入已有的 `identity.key-revoked` 签名事件并刷新本地信任摘要。

- **VERIFIED**：现有签名信任生命周期浏览器回归已扩展为核对五种语言的确认提示与按钮、取消后撤销密钥仍在列表、确认后密钥从活跃列表移除，且已有已签名事件历史仍保留。Chromium、Firefox、WebKit 各通过 1/1。
- **VERIFIED**：最终完整 Chromium 项目记忆套件 50/50；Windows 全量 Node/MCP 283 项中 282 通过、0 失败、1 项 POSIX-only 测试按平台跳过，退出码 0；`npm run check` 与生产 Web/CLI 构建通过。
- **NOT VERIFIED**：屏幕阅读器与人工辅助技术检查、全站键盘导航、Firefox/WebKit 完整项目记忆套件和完整阶段 8/整体产品验收。

Playwright 首次运行因 webServer 子进程退出码 `3221226505` 未运行测试，日志保留在 `key-revocation-confirmation-20261203-chromium-localized-final2.txt`。之后单独构建当前 Web 产物并复用本机预览服务器，才执行了上述定向跨浏览器回归和完整 Chromium 回归。测试与构建日志位于 `docs/release/evidence/ultimate-stage8/key-revocation-confirmation-20261203/`。首次因随界面语言切换导致 dialog 名称失效的用例定位失败也保留在旧日志中，最终使用不依赖当前翻译的面板定位器通过。

## 2026-12-04：拒绝事实前显式确认

事实拒绝会把当前候选写成拒绝终态，并记录签名生命周期事件。记忆卡片现在先显示本地化确认提示，说明该事实仍保留在项目历史中。取消会保持原状态，只有再次点击确认才会调用拒绝状态写入。该路径不改变其他状态转换，也保留签名链原子写入逻辑。

- **VERIFIED**：Chromium 的冲突事实流程逐项检查英文、简体中文、日语、法语、西班牙语确认提示和按钮。每种语言下取消后候选仍为 `Needs Review`，冲突提示仍显示。随后确认拒绝，候选进入 `Rejected`，冲突提示消失，上下文仍保留有效事实而省略冲突记录。定向用例通过 1/1。
- **VERIFIED**：完整 Chromium 项目记忆浏览器套件通过 50/50。
- **VERIFIED**：TypeScript 检查通过。Windows 全量 Node/MCP 共 283 项，282 通过、0 失败、1 项 POSIX-only 权限测试按平台跳过，退出码 0。生产 Web/CLI 构建通过。
- **NOT VERIFIED**：拒绝确认单独的 Firefox/WebKit 流程、屏幕阅读器与人工辅助技术检查、完整全站无障碍验收、完整阶段 8 和整体产品验收。

完整 Chromium 项目记忆套件、定向冲突与拒绝流程、Node/MCP 和构建结果保存在 `docs/release/evidence/ultimate-stage8/memory-rejection-confirmation-20261204/`。先前几次拒绝确认浏览器尝试中的 locator 严格匹配问题也已保留，最终测试改为按事实正文定位唯一卡片。旧的拒绝按钮调用均更新为通过显式确认辅助流程，所有最终 50 个记忆浏览器测试通过。

补充：Playwright 配置的 webServer 启动曾以 Windows 进程状态 `3221226505` 退出，产生的用例没有运行，不计作测试结果。随后从最终源码重新构建 Web 产物并使用本机预览服务器完成了 Chromium、Firefox、WebKit 定向回归和完整 Chromium 套件。初期确认流程测试也有多次因重复按钮和未限定的历史事实 locator 而失败，修正为限定 `.memory-fact-actions` 和精确事实陈述后，最终流程通过。以上日志均收录在本检查点证据目录。

## 2026-12-04：撤销已确认事实前显式确认

已确认事实的撤销会终止当前确认状态并写入签名生命周期事件。事实卡片现在先说明撤销后事实会留在项目历史中，用户再次确认后才执行撤销；取消保持 `confirmed` 状态。确认路径仍使用现有原子事务，历史事件与事实状态一起提交。

- **VERIFIED**：事实卡片与证据对比度、签名撤销本地化流程、撤销事务中断原子性三项定向浏览器回归在 Chromium 通过 3/3。
- **VERIFIED**：密钥撤销确认的集成生命周期用例在 Chromium、Firefox、WebKit 各通过 1/1，五语言密钥提示已逐条检查。
- **VERIFIED**：完整 Chromium 项目记忆套件通过 50/50；全量 Windows `npm test` 283 项中 282 通过、0 失败、1 项 POSIX-only ACL 测试按平台跳过；TypeScript 与完整 Web/CLI 生产构建通过。
- **NOT VERIFIED**：屏幕阅读器、人工辅助技术检查、全站键盘验收及完整阶段 8/整体产品验收。

证据目录为 `docs/release/evidence/ultimate-stage8/memory-revoke-confirmation-20261204/`。期间 webServer 早期崩溃、过期预览和不唯一 locator 失败尝试均保留。最终完整 Chromium 结果使用从最终源码重建的预览服务器复跑，不将未启动或失败尝试计入通过。

后续复核发现，同一个事实卡片对比度浏览器测试也覆盖确认撤销提示：Firefox 和 WebKit 各通过 1/1。该流程在五种语言中逐一检查撤销提示及确认/取消按钮文案，每种语言均执行取消并确认事实仍处于 confirmed，随后切回英语执行撤销并检查历史记录。该测试没有在每种语言下执行最终确认按钮。两份运行日志及其哈希已纳入 `docs/release/evidence/ultimate-stage8/memory-revoke-confirmation-20261204/`，见该目录 `SHA256SUMS.txt`。此结果更新本报告先前关于 Firefox/WebKit 事实撤销确认尚未验证的状态。人工辅助技术和完整阶段 8/整体产品验收仍为 **NOT VERIFIED**。代码及 Chromium、Node/MCP、类型检查和生产构建证据提交：`ac15da4b79e59776bfa3695250fc684c6a45f79a`。

## 2026-12-03：事实卡片与项目记忆对比度回归

上一轮对比度扫描后，将同一颜色对比度测试方法扩展到项目事实生命周期卡片和记忆面板。扫描发现原始记忆状态与来源元数据使用 `#8291a5`（白底约 3.21:1），证据绑定说明使用 `#7c8ba0`（白底约 3.47:1），签名确认标签使用 `#62738b`（`#f4f6fa` 底约 4.47:1），终态卡片的 `opacity: .72` 使徽标文字落到约 3.64:1。现在这些文字使用满足 4.5:1 的前景色；终态以很浅的背景区分而不降低整体透明度。证据区和危险提示字号同步由 8px 提到 9px。

最终验证结果如下：

- **VERIFIED**：新增浏览器测试创建本地可信事实，检查事实状态/来源、证据区和状态时间线；撤销事实后再次检查终态卡片；并检查信任说明、上下文筛选和生成的上下文摘要。对比度以最近不透明祖先颜色计算。
- **VERIFIED**：上述定向浏览器测试在 Chromium、Firefox、WebKit 各通过 1/1；完整 Chromium 项目记忆套件通过 50/50。
- **VERIFIED**：Windows 全量 `npm test` 共 283 项，282 通过、0 失败、1 项 POSIX-only 权限测试按平台跳过，退出码 0。TypeScript 检查和生产 Web/CLI 构建通过。
- **NOT VERIFIED**：人工屏幕阅读器与辅助技术审查、全站键盘导航、全站其它面板的完整颜色对比度审计、浏览器并行压力稳定性以及完整阶段 8/整体产品验收。

开发期间多次初始测试发现真实对比度失败，分别定位到状态/来源文字、来源绑定说明和撤销徽标；修正后 Chromium 定向回归通过。一次跨浏览器扩展测试还误选中“事实来源”摘要作为状态历史，改为显式展开时间线后最终测试通过。已在最终代码和有效透明度断言下复跑完整 Chromium 记忆套件 **50/50**。所有失败运行均保留于 `docs/release/evidence/ultimate-stage8/memory-contrast-review-20261203/`。该证据目录的哈希清单在最终提交前生成。

## 2026-12-04：MCP 元数据活动查看

项目库的 MCP 配置指南增加了一个可选的本地日志查看面板。用户选择此前通过 `--connection-log` 创建的 JSONL 文件后，当前标签页最多读取 4 MiB，并严格校验完整 UTF-8 JSONL、格式版本、事件名和 ISO 时间。面板只显示最近客户端事件的固定类别和时间；客户端声明名称、ID、工具名、查询参数、文件名和其他任意字段不会进入页面。空日志、仅服务器生命周期记录、损坏/不支持日志分别显示固定说明。旧活动按日志时间展示，界面明确说明它不代表当前仍连接。

- **VERIFIED**：纯解析器测试通过 5/5，覆盖最近客户端事件、服务端专有记录、旧时间戳、隐私字段排除、格式/UTF-8/截断失败和 4 MiB 上限。
- **VERIFIED**：项目库 Chromium 浏览器套件通过 20/20，完整项目记忆套件通过 50/50；新增流程检查五语言状态和按钮、旧日志时间、记录隐私、鼠标/键盘文件选择取消、焦点样式、损坏与空日志，以及 390px 无横向溢出。定向活动流程在 Chromium、Firefox、WebKit 各通过 1/1。
- **VERIFIED**：全量 Windows `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试按平台跳过。TypeScript 检查和完整生产 Web/CLI 构建通过。
- **NOT VERIFIED**：屏幕阅读器/人工辅助技术、其他操作系统、超大备份和长期运行、真实客户端安装/启动与连接，以及完整阶段 8/阶段 6/阶段 9 验收。

证据与哈希清单：`docs/release/evidence/ultimate-stage8/mcp-observed-activity-20261204/`。默认 4318 测试端口已由其他工作区占用，本检查点使用基于当前候选构建的 4326 本地生产预览服务器；运行日志记录了该执行方式。页面读取基于用户主动选择的文件，不访问系统日志路径或监控客户端进程，因此不能验证客户端身份或实时连接状态。

## 2026-12-04：备份迁移结果摘要

备份恢复流程现在会保留经预检得到的源格式、目标格式、项目名、完整记录数量和分类型计数，并在恢复成功后显示结果面板。新恢复显示目标项目和 v9 清单/旧版逐记录校验结果；页面级续传显示已恢复完成；相同来源再次导入则说明打开了此前项目且未替换后续本地修改。结果还明确导入的确认和生命周期签名不会自动获得本机信任。导入后用户仍可立即打开恢复的项目，或关闭结果说明。

- **VERIFIED**：v9 备份的成功导入摘要在 Chromium、Firefox 和 WebKit 各通过 1/1。五种语言检查了结果标题、项目名、v9→v9 路径、会话/历史/记忆/候选更新/任务/信任/迁移计数、清单验证和信任说明；390px 视口无水平溢出，并可关闭摘要。
- **VERIFIED**：v2 遗留备份显示 v2→v9、逐记录验证且不存在 v9 清单的摘要，并继续以 needs-review 导入 AI 声明的 confirmed 事实。完整 Chromium 项目记忆套件通过 50/50。
- **VERIFIED**：已导入来源重开摘要说明保留后续本地事实；页面级续传显示“中断后继续并完成”，目标项目包含完整迁移记录。对应补充流程在 Chromium 通过 2/2。
- **VERIFIED**：Windows 全量 `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试按平台跳过；TypeScript 检查及生产 Web/CLI 构建通过。
- **NOT VERIFIED**：真实历史备份语料兼容性、进程强杀/断电/磁盘耗尽/任意事务崩溃恢复、屏幕阅读器与人工辅助技术，以及完整阶段 8/整体产品验收。

证据和 SHA-256 清单：`docs/release/evidence/ultimate-stage8/migration-result-20261204/`。结果摘要覆盖测试夹具的预检、用户确认、逐条恢复、版本/记录计数和导入结果；它不替代真实历史备份及操作系统级故障验收。

## 2026-12-04：项目记忆与任务浏览筛选

项目记忆面板增加独立浏览筛选，支持按主题/陈述搜索、记忆类别、生命周期状态及 taskState 筛选。组合筛选即时更新匹配数量和卡片列表；taskState 筛选仅保留 task 类事实。无结果时显示明确的空状态。浏览器端筛选不写入数据库，不改变记忆状态、证据关系、任务认领或可信事件；新增记忆后仍由原状态和审查流程管理。

- **VERIFIED**：Chromium、Firefox、WebKit 定向浏览器流程各通过 1/1。回归组合搜索“blocked migration”、任务类别、in-progress/blocked taskState 与 confirmed 生命周期状态，检查偏好事实筛除、零结果状态、五种语言的控件名称和对比度，以及 360px 视口无水平溢出。
- **VERIFIED**：完整 Chromium 项目记忆套件 51/51；项目库套件 21/21；Windows 全量 `npm test` 288 项中 287 通过、0 失败、1 项 POSIX-only ACL 测试按平台跳过；TypeScript 检查和生产 Web/CLI 构建通过。
- **NOT VERIFIED**：屏幕阅读器/人工辅助技术、全站完整可访问性、其他操作系统、并行压力稳定性、完整任务与记忆易用性审查，以及阶段 8 和整体产品验收。

证据与 SHA-256 清单：`docs/release/evidence/ultimate-stage8/memory-browse-filters-20261204/`。首次 Chromium 尝试的嵌套 `getByLabel` 控件定位超时，之后以筛选区内控件顺序定位并继续断言可访问名称。首次 WebKit 尝试发现在保存后未等待异步卡片写入，下一次尝试又立即访问尚未渲染的任务进度下拉框。修正为保存后等待目标卡片可见、任务类别改变后等待进度下拉框可见后，三浏览器专项均通过。Playwright 临时失败上下文在后续通过运行后清理，仓库证据不包含这些原始失败 trace；此处记录失败原因与修正，不将其列为通过结果。

## 2026-12-04：任务卡片更新入口

项目记忆卡片此前把任务和普通事实都显示相同的“更正或替换”操作。任务卡片现在使用明确的“更新任务”动词，打开现有候选更正表单并预填当前 taskState。用户取消时保留原记忆和进度；确认修改仍沿用已验证事实的替换/确认工作流，不直接覆盖已签名事实。

- **VERIFIED**：任务卡片入口流程在 Chromium、Firefox、WebKit 各通过 1/1，五语言核验专用操作标签，预填 in-progress，取消后原事实仍为 needs-review 且进度仍为 in-progress。
- **VERIFIED**：独立任务进度更新流程在 Chromium、Firefox、WebKit 各通过 1/1。通过 UI 把已签名任务从 in-progress 更新为 blocked，检查旧事实被撤销并标为 superseded，新事实通过 supersedes 互链并得到新的已认证签名，原会话证据引用保持一致，信任事件顺序和序号正确。页面重载后旧状态、历史和新进度仍正确。
- **VERIFIED**：完整 Chromium 项目记忆套件通过 52/52；Windows `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试跳过；`npm run build` 中 TypeScript 检查、生产 Web 构建及 CLI 构建通过。
- **NOT VERIFIED**：真实用户跨客户端接续、屏幕阅读器和人工辅助技术评审，以及阶段 8/6/9 完整验收。Firefox 的完整项目记忆套件和其他操作系统仍未验证。

初次 Chromium 尝试把应用生成的会话 ID 当作固定值，已改为比较初始与更新后的真实证据引用。WebKit 首次尝试的卡片定位只命中旧状态；诊断确认签名替换仍在进行时需使用更长的等待窗口。最终三引擎专项均通过。失败与最终日志均保留在 `docs/release/evidence/ultimate-stage8/task-update-guidance-20261204/`，SHA-256 清单在该目录内。代码、测试和验收证据提交：`02b1ec8d4d65e08350d44e1a99d346ecdda88918`。记忆及任务整体易用性审查仍未完成，阶段 8 仍为 **IN PROGRESS**。

## 2026-12-04：任务认领历史动作标签

项目库此前显示租约推导状态、客户端申报标签和时间，但未指出每条历史事件是认领、续租还是释放。现在根据已有的事件 action 字段显示独立动作标签，并支持英语、简体中文、日语、法语和西班牙语。

- **VERIFIED**：Chromium 项目协作流程 2/2。租约到期流程检查全部五语言的认领动作标签；完整 MCP 认领/续租/释放、候选审查和备份恢复流程检查全部五语言中的三类动作标签。
- **VERIFIED**：Firefox 和 WebKit 各运行到期浏览器流程 1/1。该流程不覆盖协作历史标签的全套浏览器和语言组合。
- **VERIFIED**：Windows `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试跳过；TypeScript、生产 Web 和 CLI 构建通过。
- **NOT VERIFIED**：Firefox/WebKit 完整 MCP 协作流程、真实客户端身份认证、辅助技术人工评审及完整阶段 8/9 验收。

首次 Chromium 运行发现测试读取了页面上存在重复标签的区域而不是协作区，修正定位后完整协作流程通过。早期未通过日志一并保存在 `docs/release/evidence/ultimate-stage8/task-claim-action-labels-20261204/`，后续补入 SHA-256 清单。实现、测试和验收证据提交：`35db952b`。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-04：记忆过期日期本地化

记忆卡片的可选过期日期此前使用系统默认区域设置格式。现在根据当前应用语言显示日期，并通过 `<time datetime="…">` 暴露标准化时间值。

- **VERIFIED**：过期事实 UI 流程在 Chromium、Firefox、WebKit 各通过 1/1。测试在同一事实卡片切换英语、简体中文、日语、法语、西班牙语，核对 HTML `lang` 与 `Intl.DateTimeFormat` 的 medium 日期格式一致。
- **VERIFIED**：完整 Chromium 项目记忆套件通过 52/52；Windows `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试跳过；TypeScript 及生产 Web/CLI 构建通过。
- **NOT VERIFIED**：完整 Firefox/WebKit 项目记忆套件、其他操作系统、辅助技术人工评审及完整阶段 8/9 验收。

早期浏览器断言选中了同一卡片中的状态历史 `<time>` 元素，后改为从卡片数据读取最后一个语义日期节点，并把长期过期事实流程的超时设为 90 秒。最终三引擎均通过。执行日志和 SHA-256 清单见 `docs/release/evidence/ultimate-stage8/memory-expiry-date-localization-20261204/`。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-05：本地日历过期日期修正

在 UTC 西侧时区，用户按本地日期选择的 `23:59:59` 保存为 UTC 后可能属于次日。重新编辑时用 UTC 日期预填会偏晚一天，日期控件的最早日期也可能在本地当天最后一秒错误地跳到将来的 UTC 日。现在输入值和最早可选日都按浏览器本地日历计算；当本地当天的有效期时间已过去，最早日期会移到下一本地日。

- **VERIFIED**：`America/Los_Angeles` 浏览器时区下，任务创建及签名替换流程验证创建日期、日终 UTC 跨日后的预填、临近日终的最早可选日期，以及替换后 `expiresAt` 时间戳与原始事实相同。Chromium、Firefox、WebKit 专项各通过 1/1。
- **VERIFIED**：完整 Chromium 项目记忆套件通过 53/53；Windows `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试跳过；TypeScript 检查及生产 Web/CLI 构建通过。
- **NOT VERIFIED**：所有 IANA 时区及历史时区数据库边界的穷举、完整 Firefox/WebKit 项目记忆套件、其他操作系统、辅助技术人工评审及完整阶段 8/9 验收。

只读审查指出本地日终之后日期控件仍可能允许当天，已一并修正并覆盖 `23:59:59.001` 边界。跨 UTC 日期回归和该日终边界均在洛杉矶时区验证。最终日志及 SHA-256 清单见 `docs/release/evidence/ultimate-stage8/memory-expiry-local-calendar-20261205/`。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-04：任务租约到期后的界面更新

项目库此前只在加载任务列表时重新推导认领状态。未连接 MCP 更新收件箱时，打开的项目库可能在租约到期后继续显示“认领中”。现在为最近到期的 active lease 设置一次性本地刷新，到期时重读任务认领记录；此刷新只更新展示状态，不写入自动 release 事件。

- **VERIFIED**：通过 MCP 创建带 60 秒期限的任务认领事件，纳入合法项目备份并恢复为独立项目副本。未连接更新收件箱时，Chromium、Firefox、WebKit 的打开页面各通过 1/1，浏览器时钟越过租期后显示 expired，页面未重载。
- **VERIFIED**：完整 Chromium 任务协作浏览器文件通过 2/2，覆盖自然到期及既有 claim、renew、release、候选审核、备份恢复流程。
- **VERIFIED**：Windows `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试跳过；`npm run check` 及 `npm run build` 的 TypeScript、生产 Web 和 CLI 构建通过。
- **NOT VERIFIED**：实际外部客户端部署和真实身份认证、task-ineligible 状态自动释放策略、Firefox/WebKit 完整共享文件 + MCP 流程、辅助技术人工验收及完整阶段 8/9。

早期尝试发现固定时钟 API 不推进 `Date.now()`。一次通过的早期用例仍连接着 inbox，因此没有证明断开 inbox 时的自动刷新，未计入验收。后续改为从 MCP inbox 取真实 lease 事件，更新备份记录链并恢复隔离副本，再断开 inbox 验证页面计时器。相关失败、未计入验收的早期通过日志和最终日志均保存在 `docs/release/evidence/ultimate-stage8/task-claim-expiry-20261204/`，最终 SHA-256 清单按提交后的 Git 对象字节生成。代码、测试与报告提交：`ddb55e85ed521080d76a8b5a696c0e591eabdb3c`。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-05：事实生命周期关联摘要

记忆事实卡片现在显示替代关系两端各自的类别、主题和当前状态。重新考虑记录也显示其终结历史对象。五种语言均提供对应说明，无法读取关联事实时显示固定的不可用标签。此信息由项目当前记忆投影读取，不会更改事实状态或信任记录。

- **VERIFIED**：Chromium 与 Firefox 的两项受影响浏览器流程各通过 2/2。覆盖双向替代摘要、终结记录重新考虑摘要、五种界面语言，以及拒绝事实备份导入后的关系摘要。
- **VERIFIED**：Windows 全量 `npm test` 共 288 项，287 通过、0 失败、1 项 POSIX-only ACL 测试按平台跳过；TypeScript 检查和生产 Web/CLI 构建通过。
- **FAILED**：Firefox 完整项目记忆套件使用 Playwright 默认 8 workers 运行，53 项中 17 通过、35 失败、1 项因 Firefox 不支持所需 OPFS 能力而跳过，退出码为 1。失败日志包含确认后记忆卡片缺失和交互超时。本结果未确定失败根因，也不证明 Firefox 全套兼容。
- **VERIFIED** — 已恢复 2026-12-05 的 Firefox 单 worker 完整项目记忆日志。53 项中 52 通过、1 项因所需 OPFS 能力而跳过，总耗时 8.4 分钟。`test-results/.last-run.json` 与日志的最后修改时间同为 2026-12-05 17:03:14，保存的状态为 `passed`、`failedTests=[]`。该记录对应实现提交 `9255feb20eeab3330a689862962689f8a80fe0c3`，证据检查点的父提交为 `04115399036fa6c432ef10a5fd324a8b851a354f`。原执行会话已无法恢复，原始进程退出码尚未追回。
- **VERIFIED** — 2026-12-06 的单 worker Chromium 完整项目记忆套件通过 53/53，耗时 5.6 分钟，进程退出码为 0。该运行从父提交 `04115399036fa6c432ef10a5fd324a8b851a354f` 的源码构建并加载预览产物，对应关联摘要实现 `9255feb20eeab3330a689862962689f8a80fe0c3`。随后进行的焦点与异步测试等待改动尚未包含在此运行中。
- **NOT VERIFIED** — 关联摘要实现上的完整 WebKit 项目记忆套件、后续焦点与异步测试等待改动的完整回归、三浏览器并行稳定性、辅助技术人工评审及完整阶段 8/9 验收。

本次证据完整性复核发现，原有两级清单中三份关联摘要日志的旧哈希使用工作区 CRLF 字节，而 Git 提交对象使用 LF。已将对应六处清单条目修正为 Git canonical blob 的 SHA-256。三份原日志内容保留，新补入的 Firefox 和 Chromium 串行日志规范为 LF。

通过日志、完整 Firefox 失败日志及其 SHA-256 清单见 `docs/release/evidence/ultimate-stage8/memory-linked-lifecycle-summary-20261205/`。实现与受影响测试提交为 `9255feb20eeab3330a689862962689f8a80fe0c3`。阶段 8 仍为 **IN PROGRESS**。

## 2026-12-06 记忆表单键盘焦点与异步完成屏障

新增事实、修改任务、更正和重新考虑表单打开后，主题输入框通过布局阶段 effect 获得焦点。取消和成功保存后，焦点在写入与记忆刷新完成后回到原触发按钮。原按钮已随旧事实离开当前列表时，焦点回到新增事实按钮。新增入口使用 `aria-expanded` 与 `aria-controls` 关联原生表单区域。独立审查确认，初次聚焦只在表单打开状态变化时执行。

浏览器测试为事实卡片使用稳定的 `data-fact-id`，拒绝辅助流程默认等待该事实显示为 rejected 后继续。故障注入拒绝显式关闭成功等待，继续检查原状态、签名链和事件完整回滚，再执行正常重试。替代与重新考虑流程等待保存表单关闭，相关输入逐项核对值。过期签名创建只在已观测的异步完成边界使用 30 秒等待。恢复租约测试用显式释放屏障控制暂停的读取，并在 finally 释放和关闭第二标签页。

- **VERIFIED** — 初始被动焦点实现的四项定向流程在 Chromium、Firefox、WebKit 各通过 4/4。
- **FAILED** — 初始完整 WebKit 项目记忆套件为 47 通过、5 失败、1 项 OPFS 能力跳过，退出码 1。trace 审查记录了三次 fill 返回后控件仍为空或保留旧值，以及保存、拒绝尚未完成时继续检查或导出的竞争。
- **FAILED** — 将初次聚焦改为 `useLayoutEffect` 后、完成等待辅助流程修正前，五个失败用例各重复两遍的结果为 4 通过、6 失败，退出码 1。
- **VERIFIED** — 布局焦点、稳定事实标识、真实完成等待和精确输入断言修正后的十项定向测试，在 Chromium、Firefox 各通过 10/10，退出码 0。
- **FAILED** — 同轮 WebKit 十项中 9 通过、1 失败，退出码 1。任务卡片用例已通过焦点断言，在中文阶段耗尽原 30 秒整项预算。原完整 WebKit 的五个失败用例在此轮各通过一次。
- **VERIFIED** — 仅将该任务卡片整项预算改为 90 秒后，WebKit 单独重复两遍均通过全部断言，分别耗时 20.5 秒和 18.3 秒，退出码 0。
- **VERIFIED** — 最终 Panel blob 为 `807dc7bb76f3ef9adf0fda8b39622f6415c4c653`，旧项目记忆 spec blob 为 `da0860282062da38635e6ef5cd0e1d1360701bfa`。最终类型检查与完整生产 Web/CLI 构建均通过，退出码 0。早期焦点版本的完整 Windows Node/MCP 为 287 通过、0 失败、1 项 POSIX-only 跳过。最终布局焦点、标识和完成等待字节未重跑完整 Node/MCP 套件。
- **NOT VERIFIED** — 最终实现上的完整三浏览器项目记忆套件、并行稳定性、人工屏幕阅读器与辅助技术、全站键盘和完整阶段 8/9 验收。

证据位于 `docs/release/evidence/ultimate-stage8/memory-form-keyboard-20261206/`。原 `tested-source.txt` 保留初始被动焦点版本标识，`source-final.txt` 记录最终 blob 和各轮日志的源版本边界。所有失败日志保留，串行专项复核分别记录。两级 SHA-256 清单按 Git canonical LF blob 字节计算。三份 WebKit 失败日志和两份构建日志中的 26 处原始诊断行尾空格保留，源码、测试、文档和清单的限定空白检查通过。更正和重新考虑流程的原证据字段继承缺陷仍待下一检查点修复与验证。阶段 8 维持 **IN PROGRESS**。

## 2026-12-06 更正与重新考虑时保留来源证据

任务更新、更正和重新考虑现在从原事实初始化主证据，保留历史会话版本、原消息和精确摘录，以及仓库路径、提交号、测试命令和观察内容。辅助证据按原顺序保留，沿用最多 20 项的上限。保存前重新核对已保存来源，产生新的证据身份并清除旧关系判断和提案权限。事实和会话 revision 的存储快照会在最终写入事务内再次比较，来源缺失、变化或绑定不符时拒绝发布。切换证据类型会清空隐藏主字段，取消或折叠会重置草稿。超过第 100 条的原选中消息仍可选择，旧异步读取不会覆盖另一任务编辑器。

- **VERIFIED** — 最终证据编辑专项在 Chromium、Firefox 各通过完整 10/10，退出码均为 0。覆盖历史非首条消息、仓库/测试/无来源字段、2/5/6/20 项有序引用、修改主证据保留辅助来源、重新考虑、来源竞争、保存 revision 竞争、草稿清理和延迟读取。
- **FAILED** — 首轮 Chromium、Firefox 各 9 通过、1 失败，WebKit 为 7 通过、3 失败，退出码均为 1。原 textarea locator 修正为 role-based textbox 后，Chromium 和 Firefox 完整复跑通过。WebKit 单独复跑该用例仍失败，退出码为 1。原 textarea 断言已通过，后续 `test-progress` 卡片的“更新任务”点击持续报告元素不稳定，180 秒后超时。原有 WebKit 另两项点击失败一并保留。
- **DIAGNOSTIC** — WebKit 数值采样记录到外层对话框 scrollTop 在 1305 与 1306 之间交替。临时 gutter 和整数高度均仍出现交替。第二轮对照中，仅对外层对话框临时禁用 overflow anchoring 的两次试验保持 scrollTop 为 1264 并完成点击，两个基线和两个仅改内层列表的试验仍出现交替，其中两个超时。第二轮为 4 通过、2 失败，退出码 1。本检查点保留实验记录，生产 CSS 尚未应用该候选改动。
- **VERIFIED** — Windows 全量 Node/MCP 为 287 通过、0 失败、1 项 POSIX-only 跳过，退出码 0，运行于 Panel blob `7212f6cfea79b76244bb11eec5113359e0191b99`。此后生产变更为一个 retained-evidence class 和三行 CSS。最终 Panel blob `aa087f2a36cf8b879b02e69dbe91c043f962bc58` 的 TypeScript 与完整 Web/CLI 生产构建均通过，退出码 0。
- **NOT VERIFIED** — 最终展示字节上的全量 Node/MCP 重跑、完整三浏览器项目记忆套件、生产 WebKit 抖动修复、并行稳定性、人工辅助技术、全站键盘及完整阶段 8/9 验收。

证据位于 `docs/release/evidence/ultimate-stage8/memory-evidence-editing-20261206/`。`source-final.txt` 和 `source-blobs.tsv` 记录最终源码、各轮 spec 和验证范围，两级清单使用 Git canonical LF blob SHA-256。全部早期失败和一次 No tests found 命令发现失败均保留。Playwright trace 和临时诊断脚本留在本地 `test-results`，本检查点只纳入文本日志和数值记录。WebKit 验收维持 **FAILED**，阶段 8 维持 **IN PROGRESS**。

独立代码审查未发现本批新增阻断。后续还需评估同一 revision 的多条引用造成的重复读取、哈希和解析成本，并补充 `evidenceSource` 畸形参数、跨项目来源、重复 ID 和 AI 来源参数的直接拒绝回归。这两项保留为后续工作。

## 2026-12-06 MCP 配置指南项目隔离与复制状态

项目库按带 `mcp-setup` 前缀的项目 key 挂载配置指南。切换 A→B→A 时，路径、客户端格式、身份、registry、token 设置、权限、复制反馈和已选元数据日志恢复默认。复制操作绑定当前配置与操作代次，等待期间禁止重复请求，配置变化或指南卸载后使旧回调失效并清理成功提示计时器。剪贴板拒绝或 API 缺失时显示失败提示，用户可重试。生产成功提示持续 1800 毫秒。

- **VERIFIED** — 最终八项专项在 Chromium、Firefox、WebKit 均为 8/8，实际退出码均为 0，分别耗时 54.9 秒、1.7 分钟和 2.0 分钟。包含五项新隔离/复制回归与三项既有指南、五语言键盘和元数据日志隐私流程。
- **FAILED** — 初始修复在三引擎均为 6 通过、2 失败，退出码 1。Guide 新增 key 与同父 MemoryPanel key 重复，导致旧指南残留和两元素严格匹配错误。此问题属于生产缺陷，已以专用 key 前缀修正，并增加指南数量为 1 的断言。
- **FAILED** — key 修正轮 Chromium 为 8/8、退出码 0，Firefox 和 WebKit 均为 7 通过、1 失败、退出码 1。Firefox 的关闭指南用例未观察到预期 timer cancel，原始失败的精确根因仍未确证。WebKit 同用例在第二轮 reject 流程耗尽整项 30 秒预算。随后测试以暂停时钟固定计时器尚未到期的前提、轮询观察 cleanup，并将该项整项预算设为 90 秒，最终三引擎复跑通过。
- **DIAGNOSTIC** — Firefox 独立 timer 诊断的自然时钟和暂停时钟两项均通过，退出码 0，并观察到实际取消事件。原失败 trace 缺少 fire/cleanup 事件，尚不能确认自然到期或 cleanup 延迟是原失败原因。另一次隐藏空列表可见性诊断超时作为 fixture 失败保留。
- **VERIFIED** — 最终 TypeScript 检查退出码 0，key 修正后的完整生产 Web/CLI 构建退出码 0。最终测试使用 Guide blob `1360cc398d115b2b8a915c0f8a6ebb28ce217411`、Library blob `5dd680a7ae9deb1f2a9b3f0c5a18afc9c07600e7` 和 spec blob `f470b614acaeb6d8b8820d925f949d19b17f3036`。预览返回的 index 与最终生产产物 SHA-256 均为 `fa56d67cc742d0c71b8d4e5d5f56d3c9e1f43222d6cfd4f70ad92bf57f02a2d3`。
- **NOT VERIFIED** — 真实系统剪贴板权限与写入、真实外部客户端安装和连接、完整 Node/MCP 重跑、人工屏幕阅读器和 live announcement、StrictMode 开发双挂载、render/effect 瞬时窗口独立覆盖、完整浏览器套件、全站可访问性和完整阶段 8/9 验收。

剪贴板用例使用合成 deferred API 注入并显式 resolve/reject，配合 Playwright 时钟和 timer spy 验证应用状态。证据位于 `docs/release/evidence/ultimate-stage8/mcp-setup-isolation-20261206/`。原始 pre-fix 日志保留命令发现、两个 locator fixture 尝试以及最后真实 A→B 路径串用失败，初次 timer-spy 类型检查退出码 2 也一并保留。`source-frozen.txt`、`source-key-fix.txt`、`source-final.txt` 和 `checkpoint-metadata.txt` 记录各轮范围，`source-blobs.tsv` 与两级清单使用 Git canonical LF blob SHA-256。阶段 8 维持 **IN PROGRESS**。

## 2026-12-06 WebKit 外层滚动锚定修复与四文件回归

项目库对话框 `.dialog.project-dialog` 增加 `overflow-anchor:none`，内层 `.memory-fact-list` 保持原样。生产改动提交为 `1ee20598b59bbe57b7322b3a32fd129f4a45b3ff`，CSS Git blob 为 `5cbe46cc90983d72339eef50e5f08a5795274bbf`。独立代码审查未发现阻断问题。此对话框内容变化时，浏览器不再自动补偿外层 `scrollTop`，阅读位置可能随布局变化移动。

- **VERIFIED** — `npm run build` 完成 TypeScript、Web 和 CLI 生产构建，退出码 0。预览 HTTP 状态为 200；构建后记录的 11 个 `dist` 文件 SHA-256 在浏览器测试后保持一致，测试复用同一构建产物。
- **VERIFIED** — WebKit 数值诊断的 baseline 重复 10/10 通过。十轮外层对话框 `scrollTop` 均为 1264，先前观测到的 1305/1306 交替没有复现。
- **VERIFIED** — 此前三条 WebKit 点击失败用例各重复两次，共 6/6 通过。完整 `memory-evidence-editing.spec.ts` 的十项也在后续四文件 WebKit 全套中通过。
- **VERIFIED** — 四个相关文件共发现 89 项，分别为项目记忆 53 项、证据编辑 10 项、项目库 21 项和 MCP 配置隔离 5 项。Chromium 单 worker 全套通过 89/89，退出码 0。
- **FAILED** — WebKit 单 worker 全套为 83 通过、5 失败、1 项 OPFS 能力跳过，退出码 1。失败涉及空项目返回工作台、冲突横幅、AI 提案确认交互、替代冲突事实状态，以及 v9 备份清单拒绝/清洁重试用例。该 v9 用例在 180 秒测试预算耗尽时仍停在第一次“Save for review”点击，按钮仍为 disabled，尚未进入恢复步骤；隔离重跑通过 1/1。五项失败隔离重跑为 4 失败、1 通过。原始全套失败仍保留，隔离通过没有覆盖失败结果。
- **FAILED** — Firefox 单 worker 全套为 86 通过、2 失败、1 项 OPFS 能力跳过，退出码 1。两条失败的全套快照显示 AI 提案仍未出现且分析按钮仍 disabled，以及任务卡片尚未出现、表单仍打开且“Save for review”仍 disabled；AI mock 在提案等待前已返回 HTTP 200/423 bytes。这些是全套失败快照中的观察，不是单独复现。最初的单 worker 隔离复跑通过 2/2；后续串行 CLI 复跑再次使每条用例分别通过 1/1，两个退出码均为 0。全套失败记录仍保留，隔离通过没有覆盖全套结果。
- **NOT VERIFIED** — Firefox 的点击、HTTP 响应及 busy 状态边界仍不能确定阻塞在证据读取、指纹计算、IndexedDB 提交或后续 `listProjectMemory`/刷新阶段，未取得 IndexedDB 请求或事务事件，也没有失败后读库快照。WebKit 五条全套失败的具体原因也未全部定位；现有 trace 不能证明这些状态断言均由 CSS 改动引起。浏览器并行稳定性、屏幕阅读器、全站辅助技术和完整阶段 8/9 验收仍未完成。

浏览器日志、来源边界和哈希清单位于 `docs/release/evidence/ultimate-stage8/memory-evidence-editing-20261206/`。Firefox 定向复跑命令、原始 CLI 输出和退出码记录在 `async-create-firefox-singleworker-20261206.txt`。Playwright trace 与错误上下文保留在本地 `test-results` 中，未纳入 Git。阶段 8 维持 **IN PROGRESS**。

## 2026-12-06 同一 revision 读取缓存与 evidenceSource 拒绝回归

`createProjectMemoryFact` 现在在单次事实创建操作内按 `(projectId, sessionId, version)` 复用 conversation revision 读取 Promise。新输入和保留证据准备流程共用该读取结果，避免同一操作中多次读取、计算 revision 内容摘要并解析同一保存版本。最终 readwrite transaction 仍重读并逐字比较此前记录的 session/revision 快照。缓存不跨创建操作或不同来源版本共享。

新增的 `tests/browser/memory-evidence-source-regression.spec.ts` 通过同源页面直接调用现有 store API，并用真实 IndexedDB 验证重复工作计数和无效输入拒绝。

- **DIAGNOSTIC** — 未优化基线的 Chromium 单 worker spec 首次通过 6/6，退出码 0。三条保留 conversation evidence 指向同一保存 revision 时，计数为 7 次 sessions get、7 次 revisions get、6 次 revision 内容 SHA-256、36 次消息行 JSON 解析。`createProjectMemoryFact` 单次计时为 24.5 ms。该耗时是一次观测，不代表整体性能验收。
- **FAILED** — 缓存后的首次完整 Chromium spec 使用默认 30 秒逐用例预算，4 项通过、跨项目 `evidenceSource` 用例超时、最后一项未运行，退出码 1。trace 显示跨项目拒绝逻辑已返回预期错误，写入前后目标项目事实数均为 0；超时来自测试级预算耗尽，不是该功能断言失败。该失败及 trace 保留。
- **VERIFIED** — 将跨项目诊断用例的逐项预算设为 60 秒后，单独复跑通过 1/1，退出码 0，观察耗时 31.9 秒。完整 Chromium spec 随后通过 6/6，退出码 0。
- **VERIFIED** — 最终 spec 对相同三条引用记录 5 次 sessions get、5 次 revisions get、4 次 revision 内容 SHA-256 和 24 次消息行 JSON 解析。最终 `createProjectMemoryFact` 单次计时为 21.8 ms。与基线相比，主要验证结果是重复读取和解析计数下降。该毫秒值也是单次观测，未用于整体性能结论。最终事实计数为 2，冲突数为 0。
- **VERIFIED** — 畸形 `evidenceSource`、重复选择的 retained evidence ID、来源事实中重复存储的 evidence ID、跨项目来源和 AI-origin `evidenceSource` 五种输入均被拒绝，每项均核对事实数量没有增加。
- **VERIFIED** — `npm run check` 运行 `tsc --noEmit`，退出码 0。
- **NOT VERIFIED** — 此批回归只在 Chromium 的定向 spec 中运行。未运行 Firefox、WebKit 或全项目浏览器/Node/MCP 套件。先前四文件 Firefox 和 WebKit 全套失败结果继续有效，不受本次定向通过覆盖；阶段 8 保持 **IN PROGRESS**。

基线日志、30 秒超时日志、60 秒跨项目单项日志、完整 Chromium 日志与 TypeScript 日志分别为 `evidence-source-regression-chromium-baseline-20261206.txt`、`evidence-source-regression-chromium-final-20261206.txt`、`evidence-source-regression-cross-project-isolated-60000-20261206.txt`、`evidence-source-regression-chromium-complete-60000-20261206.txt` 和 `evidence-source-regression-typescript-check-20261206.txt`，均位于 `docs/release/evidence/ultimate-stage8/memory-evidence-editing-20261206/`。初始 30 秒失败及其本地 trace 保留，未以单项或完整 spec 后续通过覆盖。

## 冲突审阅队列 — 2026-12-07

冲突告警新增“审阅冲突”，进入后清除可能隐藏冲突的筛选，仅展示当前事实中有冲突关联的记录并展开比较。普通待审与终结历史不会仅因状态入队；操作失败保留冲突卡片和错误，重试成功后显示空状态及“查看全部记忆”。五语言、项目切换隔离、失败保留与重试解决的综合 Chromium 流程 1/1 通过，退出码 0。整合 TypeScript 与生产 Web/CLI 构建通过，独立代码审查未发现合入阻断项。中文操作指南为 `docs/usage/project-memory-review.md`。本次未重跑完整套件或 Firefox/WebKit 新流程，完整阶段 8/9、人工无障碍及既有外部客户端 P1 仍未完成。报告：`docs/release/phase-reports/ultimate-stage8-conflict-review-queue.md`。

## Stage 8 project memory timeline — 2026-12-07

A default-collapsed read-only timeline aggregates current and terminal fact status history, displays 50 events per page, preserves per-event authentication disclosure and locates facts after clearing browse filters. Five languages, keyboard navigation, a 390px viewport, project reset and a real signed refresh pass one integrated Chromium flow (1/1, exit 0; 13.44 seconds). TypeScript and production Web/CLI build pass; independent review found no blocking issue. Three failed fixture/locator attempts remain retained. Expiration projection display uses a returned read-only fixture snapshot and does not verify real-time automatic expiry. Firefox/WebKit and broad reruns are NOT VERIFIED. Stage 8/9, historical suite failures and WorkBuddy's P1 remain open. Report: `docs/release/phase-reports/ultimate-stage8-memory-timeline.md`; source and evidence: `timeline-source.json`, `timeline-SHA256SUMS.txt` in the continuation evidence directory. Next product increment: exact saved evidence source viewing.
## Stage 8 saved-revision restore confirmation — 2026-12-07

Historical conversation restoration now requires a scoped five-language confirmation with Cancel focus, Escape and trigger-focus recovery. Opening/cancelling does not write; confirmation preserves append-only history, actual duplicate results, memory references and trust. A synchronous guard prevents duplicate submissions, and an IndexedDB write failure retains the target/error for retry. The new Chromium integrated flow passes 1/1, exit 0 (15.88 seconds); shared final TypeScript and Web/CLI build pass, with no blocking code-review finding. The existing project-library spec received its confirmation-click adjustment but was not rerun; Firefox/WebKit, broad suites and manual accessibility remain NOT VERIFIED. Stage 8/9 and existing external-client/suite boundaries remain open. Report: `docs/release/phase-reports/ultimate-stage8-revision-restore-confirmation.md`.
## Stage 8 saved evidence sources — 2026-12-07

Conversation citations now open their exact saved historical message as read-only text, with retained revision-fingerprint checks, explicit legacy limitations, on-demand 12,000-character chunks, safe retry and obsolete-request isolation. Source-reader helper tests pass 9/9; a single production-UI/IndexedDB Chromium flow passes 1/1 (14.8 seconds), including historical-vs-current separation, HTML text-only rendering, five languages at 390px, real read failure/retry and unchanged memory/trust stores. Shared final TypeScript and production Web/CLI build pass; scoped independent review found no blocker. The first locale-locator execution remains FAILED. The existing locale-triggered project reset is identified separately for repair, not accepted as correct behavior. Firefox/WebKit, broad suites and real-client acceptance remain NOT VERIFIED. Chinese and English guides are available under docs/usage/. Stage 8/9 remain IN PROGRESS. Report: `docs/release/phase-reports/ultimate-stage8-saved-evidence-source.md`.
## MCP final-text budget and language-selection checkpoint — 2026-12-07

MCP project context now budgets the final UTF-16 text, including source header, body, complete ledger/claim records, trust boundaries and omission coverage. Tool/resource routes share composition, retain complete structured indices and expose textBudget with structuredContentBounded=false. New pure tests pass 5/5; real stdio passes 4/4 both before and after a final coverage-label clarification; eleven selected existing generator regressions pass 11/11, with fifteen unselected cases not run. Shared TypeScript/Web/CLI build passes, followed by final CLI build and stdio verification. Whole JSON response and model token limits remain open. Contract and evidence: `docs/architecture/mcp-text-budget.md`, `docs/release/phase-reports/ultimate-stage4-mcp-text-budget.md`.

Locale-triggered project reloads now retain the latest selected active project instead of resetting to the newest one. A new Chromium flow passes 1/1, and the updated source-viewer flow passes 1/1 without reselection workarounds. The first preview startup failure executed zero tests and is retained with its automatic extra web-build record. Independent scoped reviews found no blocker in either increment. No broad suite was rerun. Stage 8/9, real-client acceptance, historical suite failures and WorkBuddy's local-file P1 remain open. Report: `docs/release/phase-reports/ultimate-stage8-language-project-selection.md`.
## Storage-estimate diagnostic classification — 2026-12-08

System diagnostics now distinguish an absent `navigator.storage.estimate()` API (`unsupported`) from an available API whose call rejects (`unavailable`). A returned estimate with at least one finite usage/quota value remains `available`; the status is shared by the UI and the downloaded support report.

The focused Chromium regression covers both rejection and missing-API branches (**2/2 passed**). The rejection case also inspects the downloaded report's `checks.storageEstimate`; the missing-API case verifies the visible status. No full suite or cross-browser run was performed. This fixes a diagnostic label; it does not change local storage, request persistent permission or guarantee backup durability.
