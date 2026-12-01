# ThreadPack 阶段 8 产品体验检查点：项目引导、备份迁移与系统诊断

日期：2026-12-01

候选分支：`release-candidate/third-round-stage5-baseline`

阶段8首次设置检查点开始提交：`f35ec38be359e0f29d3bfdde5e5d5598f2c1fa3d`

备份恢复确认检查点源码与浏览器测试提交：`ed5960cd433225e1a5a660b12a7c93aaee961ef8`

系统诊断源码、浏览器测试与验证日志提交：`47dd0be7c79a85abe3d3777c9a71b45f7bd2f431`

备份迁移引导源码、浏览器测试与验证日志提交：`b3bad2a7aa45b16d8e9356a4eed14830c6bbbad5`

局部可访问性与诊断只读检查源码、测试和日志提交：`e6282638ec9ac1c84f01df80df1028c3e8f3ee5c`

记忆冲突比较界面、浏览器回归、报告与证据提交：`b54f795206913669599aa486f5185e26da1a701a`

## 结论

**阶段 8 为 IN PROGRESS。本报告记录首次项目设置、备份恢复确认、备份迁移引导与系统诊断四个检查点，不代表完整产品体验已完成。**

首次创建项目时，用户现在可以在同一表单填写名称、当前状态和重要记录。项目名称输入框获得初始焦点，摘要和重要记录可留空。项目和这些初始值通过同一个 IndexedDB 写事务保存。创建后再次打开或刷新页面会恢复相同内容。无活动项目但保留归档项目时，界面继续显示归档恢复列表和快速创建入口，不将其识别为首次使用。

界面提示覆盖英文、简体中文、日语、法语和西班牙语。已有项目时仍使用单行快速创建入口。

当项目没有已保存会话、当前也没有已导入对话时，空状态说明了如何返回工作台、导入对话并保存到项目。返回操作会关闭项目库，不更改项目或工作台数据。五种语言的空状态和导航动作都有隔离浏览器上下文回归。空状态的说明和按钮样式与搜索无结果、加载提示分别处理。

## 备份恢复确认检查点

备份恢复现采用两步流程。选择文件后先显示文件名、字节数、独立项目导入说明和信任历史提示。用户明确确认后才调用既有完整校验与恢复逻辑。取消不写入项目，校验失败时保留所选文件以便重试，并将面向用户的失败说明与技术详情分开显示。界面不在完成完整校验前预览备份内部的项目名或记录摘要。

项目库新增本地系统诊断。用户可以检查 IndexedDB、Web Crypto、安全上下文、共享项目文件和更新收件箱文件 API、浏览器来源存储估值及持久化状态。诊断下载由用户手动触发。JSON 报告包含项目数量和能力状态，不读取会话正文，不包含项目名称、文件路径、凭据或堆栈。IndexedDB 缺失时会如实显示不可用并将项目数量置为未知。项目计数使用只读存储查询，不触发常规项目列表为清理过期恢复暂存而进行的写入。

恢复面板补充了 v1–v9 迁移指引。它限定适用文件为 ThreadPack 项目备份，说明 v1–v8 将迁移到当前格式并作为独立项目导入，旧确认及导入签名历史不因此获得本机认证。用户可以保留原文件重新开始失败的恢复。说明明确恢复不能从保存位置续传。该信息是导入前的帮助文案，不是备份内容预检或迁移进度向导。

局部界面检查修复了项目历史搜索输入框的焦点环。窄屏验证覆盖了备份恢复说明和操作区。系统诊断项目计数改用只读的项目存储查询，测试放入仍在恢复中的合成项目后确认诊断不清理该记录。说明字号略作提高以增强可读性。

本轮局部可访问性回归验证了 Chromium 全套项目库 16/16、Firefox 3/3 和 WebKit 3/3。覆盖搜索焦点指示、360px 恢复说明和诊断状态。该结果不代表所有页面或完整辅助技术兼容性验收。

记忆冲突比较检查点让用户展开关联事实，直接比较双方陈述、状态、类别和来源，并显示相关确认信任或终态历史标签。摘要可通过键盘聚焦并按 Enter 展开。360px 视口下详情保持在视口内，内容没有横向溢出。原 Chromium 全量回归为 30/31，唯一失败是并发恢复测试选择文件后没有确认新版恢复预览。测试现在让两个浏览器页面分别确认预览后再验证并发幂等，隔离用例和最终完整套件均通过。当前 `project-memory.spec.ts` 串行运行 31/31，冲突替代流程在 Chromium、Firefox 和 WebKit 各通过 1/1。初次使用 `--project=chromium` 的命令因仓库用 `THREADPACK_BROWSER` 选择项目而未启动测试，相关输出保存在 `project-memory-concurrent-chromium-20261201.txt`，之后用正确配置重跑。

本检查点还纠正了阶段 7 报告中对 IPv6 CSP 来源的错误结论。当前生产 CSP 不声明 Chromium 拒绝的 `http://[::1]` 来源，AI 端点校验拒绝 IPv6 回环 HTTP 地址。Chromium、Firefox 和 WebKit 均通过当前生产构建的 CSP 回归。

这次 CSP 修正尚未在 Linux 主机重新运行。已提交的 Linux 注册表和 inbox 验证覆盖较早的 CSP 源码状态，因此不作为这项 HTML 和端点兼容改动的 Linux 验证证据。

## 实现范围

- 首个本地项目提供项目名称、当前状态和重要记录字段，并将键盘焦点放在项目名称输入框。
- `createProject` 接受可选初始摘要和重要记录，复用当前项目字段限制并在写入前拒绝无效字段。
- 首次引导仅在没有活动项目和归档项目时出现。
- 空项目会话列表说明如何导入会话，并可用本地化按钮返回工作台。
- 备份恢复需要用户明确确认，恢复为独立项目，保留原备份文件，并在失败时显示安全的重试说明和可展开的校验详情。
- 系统诊断可以检查本地浏览器能力并导出不含项目内容的 JSON 报告。
- 备份恢复面板会说明支持版本、旧版迁移和信任边界，并标明中断后需要从原文件重新开始。
- 项目搜索具有清晰键盘焦点提示，恢复说明在窄视口下不产生横向溢出。
- 记忆冲突详情可展开比较关联事实的陈述、状态、类别、来源和信任标签，并支持键盘激活。
- 项目库窄视口布局、归档恢复、项目历史、备份及 MCP 配置入口保留回归覆盖。
- 删除失去调用点的 `projectEmpty` 本地化文案，避免旧空状态和引导文案并存。
- 开发入口从仓库根许可证文档读取应用内文本，并测试它与公共下载版本一致，修复 Vite 开发服务器拒绝从 `public/` 目录使用 `?raw` 导入的问题。
- 阶段 7 CSP 去掉无效的 IPv6 回环来源表达式，拒绝对应的 HTTP 端点，并更新安全边界文档。

## 当前验证

| 验证项 | 结果 | 证据 |
| --- | --- | --- |
| TypeScript 检查 | VERIFIED，退出码 0 | `docs/release/evidence/ultimate-stage8/windows-type-check-accessibility-review-20261201.txt` |
| Node/MCP 单测 | VERIFIED，当前源码全量串行运行 269 项，268 通过、0 失败、1 个 POSIX 专项跳过，退出码 0，耗时约 528 秒。 | `docs/release/evidence/ultimate-stage8/windows-unit-tests-accessibility-review-20261201.txt` |
| Web 与 CLI 生产构建 | VERIFIED，生产 Web 与 CLI 构建通过 | `docs/release/evidence/ultimate-stage8/windows-production-build-accessibility-review-20261201.txt` |
| 项目库 Chromium 浏览器回归 | VERIFIED，串行 16/16 通过，覆盖首次创建/重载、多语言设置、空项目下一步、v1–v9 迁移指引、备份确认/取消/损坏备份重试、诊断报告隐私与不清理暂存项目、可见搜索焦点环、窄屏恢复说明、归档恢复、项目历史及 MCP 配置。首个诊断暂存夹具因使用已超过 24 小时的时间戳而被正常列表清理逻辑清除。将夹具改为当前恢复中状态后，诊断专项与完整套件均通过。此前的完整并行稳定性仍 NOT VERIFIED。 | `project-library-accessibility-review-chromium-attempt-1-20261201.txt`, `project-library-accessibility-review-chromium-final-20261201.txt`, `project-library-diagnostics-readonly-chromium-20261201.txt` |
| 项目记忆 Chromium 浏览器回归 | VERIFIED，当前测试文件串行 31/31 通过。失败的首轮为 30/31，失败来自并发恢复测试未点击预览确认按钮。修正测试后并发用例 1/1，完整套件 31/31 | `project-memory-conflict-details-chromium-final-20261201.txt`, `project-memory-concurrent-chromium-final-20261201.txt`, `project-memory-conflict-details-full-chromium-20261201.txt` |
| 冲突详情键盘和 360px 布局 | VERIFIED，替代审查流程在 Chromium、Firefox、WebKit 各 1/1 通过 | `project-memory-conflict-details-responsive-chromium-20261201.txt`, `project-memory-conflict-details-responsive-firefox-20261201.txt`, `project-memory-conflict-details-responsive-webkit-20261201.txt` |
| 当前候选类型检查、Node/MCP 和生产构建 | VERIFIED，类型检查退出码 0；269 项 Node/MCP 测试 268 通过、0 失败、1 个平台专项跳过；生产 Web 与 CLI 构建通过 | `windows-type-check-memory-conflict-details-20261201.txt`, `windows-unit-tests-memory-conflict-details-20261201.txt`, `windows-production-build-memory-conflict-details-20261201.txt` |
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
| 阶段 8 本检查点证据 | VERIFIED，79 个日志和图像文件的 SHA-256 与已提交 Git 对象字节相符 | `docs/release/evidence/ultimate-stage8/SHA256SUMS.txt` |

生产构建生成的 HTML 为单文件 Web 产物，Playwright 使用同一 Vite 生产预览构建运行浏览器检查。AI 端点回归请求被 Playwright 本地路由截获，未联系外部服务。

阶段8有两次被中断的全量 Node/MCP 执行。它们的日志没有测试汇总，被保留为未完成尝试且未计为通过。此前一次全量运行的两个失败用例分别隔离重跑通过，当前源码的全量串行运行也通过。当前 Chromium 浏览器首次并行运行的三个失败用例保留在尝试日志中，三项隔离重跑和完整串行套件均通过，因此没有将并行稳定性标为通过。

证据文本按 UTF-8/LF 保存，并移除命令输出中纯格式性的行末空白。测试名称、结果、摘要、错误信息及堆栈内容保留。`SHA256SUMS.txt` 校验提交后的证据文件字节。

## 尚未验收的阶段 8 工作

以下能力仍需各自实现和验证，不能依据本检查点标记为通过：

- 安装、首次启动、项目连接和客户端配置的完整引导。
- 完整数据迁移向导、备份内容预检摘要、长时间恢复进度及完整失败恢复指引。当前只显示版本兼容和信任边界说明、所选文件名和大小，不预览内部记录或提供断点续传。
- 面向用户的故障诊断和可复现错误报告。当前报告仅含浏览器能力和项目数量，未实现日志采集、用户备注或可复现错误包。
- 项目历史、记忆生命周期、证据、冲突和任务管理的整体易用性检查。
- 全部阶段 8 页面、五种语言以及键盘和辅助技术的完整验收。当前只完成项目库部分键盘焦点、局部文案和窄屏检查。

阶段 6 的 WorkBuddy 本地访问边界 P1 及真实跨客户端读写与人工审核闭环仍开放。阶段 7 的真实磁盘耗尽、任意崩溃边界、多小时性能、其他 POSIX 文件系统 ACL 行为和同一操作系统用户隔离仍未验证。当前阶段不宣称阶段 6、阶段 7 或整体产品目标完成。

## 下一步入口

沿阶段 8 的剩余体验要求继续推进，优先实现备份内容预检与恢复进度，再扩展诊断以支持可复现错误报告。真实 WorkBuddy、Codex 或其他账号交互按原任务书的授权条件处理，合成测试不会替代真实客户端验收。
