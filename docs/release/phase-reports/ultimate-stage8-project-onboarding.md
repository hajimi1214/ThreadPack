# ThreadPack 阶段 8 产品体验检查点：首次项目设置

日期：2026-12-01

候选分支：`release-candidate/third-round-stage5-baseline`

阶段8首次设置检查点开始提交：`f35ec38be359e0f29d3bfdde5e5d5598f2c1fa3d`

## 结论

**阶段 8 为 IN PROGRESS。本报告仅验收首次项目设置检查点，不代表完整产品体验已完成。**

首次创建项目时，用户现在可以在同一表单填写名称、当前状态和重要记录。项目名称输入框获得初始焦点，摘要和重要记录可留空。项目和这些初始值通过同一个 IndexedDB 写事务保存。创建后再次打开或刷新页面会恢复相同内容。无活动项目但保留归档项目时，界面继续显示归档恢复列表和快速创建入口，不将其识别为首次使用。

界面提示覆盖英文、简体中文、日语、法语和西班牙语。已有项目时仍使用单行快速创建入口。

当项目没有已保存会话、当前也没有已导入对话时，空状态说明了如何返回工作台、导入对话并保存到项目。返回操作会关闭项目库，不更改项目或工作台数据。五种语言的空状态和导航动作都有隔离浏览器上下文回归。空状态的说明和按钮样式与搜索无结果、加载提示分别处理。

本检查点还纠正了阶段 7 报告中对 IPv6 CSP 来源的错误结论。当前生产 CSP 不声明 Chromium 拒绝的 `http://[::1]` 来源，AI 端点校验拒绝 IPv6 回环 HTTP 地址。Chromium、Firefox 和 WebKit 均通过当前生产构建的 CSP 回归。

这次 CSP 修正尚未在 Linux 主机重新运行。已提交的 Linux 注册表和 inbox 验证覆盖较早的 CSP 源码状态，因此不作为这项 HTML 和端点兼容改动的 Linux 验证证据。

## 实现范围

- 首个本地项目提供项目名称、当前状态和重要记录字段，并将键盘焦点放在项目名称输入框。
- `createProject` 接受可选初始摘要和重要记录，复用当前项目字段限制并在写入前拒绝无效字段。
- 首次引导仅在没有活动项目和归档项目时出现。
- 空项目会话列表说明如何导入会话，并可用本地化按钮返回工作台。
- 项目库窄视口布局、归档恢复、项目历史、备份及 MCP 配置入口保留回归覆盖。
- 删除失去调用点的 `projectEmpty` 本地化文案，避免旧空状态和引导文案并存。
- 开发入口从仓库根许可证文档读取应用内文本，并测试它与公共下载版本一致，修复 Vite 开发服务器拒绝从 `public/` 目录使用 `?raw` 导入的问题。
- 阶段 7 CSP 去掉无效的 IPv6 回环来源表达式，拒绝对应的 HTTP 端点，并更新安全边界文档。

## 当前验证

| 验证项 | 结果 | 证据 |
| --- | --- | --- |
| TypeScript 检查 | VERIFIED，退出码 0 | `docs/release/evidence/ultimate-stage8/windows-type-check-20261201.txt` |
| Node/MCP 单测 | VERIFIED，最终全量串行复跑 268 通过、0 失败、1 个 POSIX 专项跳过。首轮全量运行有 266 通过、2 失败、1 跳过。两个失败用例随后分别隔离重跑均通过 1/1，后续全量串行复跑通过。 | `windows-unit-tests-20261201.txt`, `windows-unit-tests-20261201-attempt-1.txt`, `mcp-candidate-update-isolated-20261201.txt`, `mcp-enospc-recovery-isolated-20261201.txt` |
| Web 与 CLI 生产构建 | VERIFIED，生产 Web 与 CLI 构建通过 | `docs/release/evidence/ultimate-stage8/windows-production-build-20261201.txt` |
| 项目库 Chromium 浏览器回归 | VERIFIED，12/12 通过，包含首次创建/重载、多语言引导、五语言空项目下一步及文本对比度、归档恢复、项目历史、备份、窄视口及 MCP 配置 | `docs/release/evidence/ultimate-stage8/project-library-chromium-20261201.txt` |
| 五语言空项目下一步单项复核 | VERIFIED，5/5 浏览器上下文通过 | `docs/release/evidence/ultimate-stage8/project-library-empty-next-step-20261201.txt` |
| 生产 CSP Chromium | VERIFIED，1/1 通过，无浏览器无效来源警告 | `docs/release/evidence/ultimate-stage8/csp-chromium-20261201.txt` |
| 生产 CSP Firefox | VERIFIED，1/1 通过，无浏览器无效来源警告 | `docs/release/evidence/ultimate-stage8/csp-firefox-20261201.txt` |
| 生产 CSP WebKit | VERIFIED，1/1 通过，无浏览器无效来源警告 | `docs/release/evidence/ultimate-stage8/csp-webkit-20261201.txt` |
| AI 提案证据与 CSP 浏览器流程 | VERIFIED，Chromium 1/1 通过 | `docs/release/evidence/ultimate-stage8/ai-extraction-chromium-20261201.txt` |
| 桌面和窄视口布局复核 | VERIFIED，实际浏览器截图经缩略图拼图检查 | `docs/release/evidence/ultimate-stage8/first-project-layout-desktop.png`, `first-project-layout-mobile.png` |
| 开发服务器启动和项目库打开 | VERIFIED，Chromium 冒烟检查无控制台错误、页面异常或网络请求错误 | `docs/release/evidence/ultimate-stage8/development-server-smoke-20261201.txt` |
| 阶段 7 已提交证据清单 | VERIFIED，按 Git 提交字节核对 21 项 SHA-256 | `docs/release/evidence/ultimate-stage7/inbox-persistence-faults/SHA256SUMS.txt` |
| 阶段 8 本检查点证据 | VERIFIED，16 个日志和图像文件 SHA-256 与清单相符 | `docs/release/evidence/ultimate-stage8/SHA256SUMS.txt` |

生产构建生成的 HTML 为单文件 Web 产物，Playwright 使用同一 Vite 生产预览构建运行浏览器检查。AI 端点回归请求被 Playwright 本地路由截获，未联系外部服务。

阶段8有两次被中断的全量 Node/MCP 执行。它们的日志没有测试汇总，被保留为未完成尝试且未计为通过。最终报告仅引用有完整汇总的全量结果，以及可复核的隔离回归。

证据文本按 UTF-8/LF 保存，并移除命令输出中纯格式性的行末空白。测试名称、结果、摘要、错误信息及堆栈内容保留。`SHA256SUMS.txt` 校验提交后的证据文件字节。

## 尚未验收的阶段 8 工作

以下能力仍需各自实现和验证，不能依据本检查点标记为通过：

- 安装、首次启动、项目连接和客户端配置的完整引导。
- 数据迁移、备份恢复的用户向导及失败恢复指引。
- 面向用户的故障诊断和可复现错误报告。
- 项目历史、记忆生命周期、证据、冲突和任务管理的整体易用性检查。
- 全部阶段 8 页面、五种语言以及键盘和辅助技术的完整验收。

阶段 6 的 WorkBuddy 本地访问边界 P1 及真实跨客户端读写与人工审核闭环仍开放。阶段 7 的真实磁盘耗尽、任意崩溃边界、多小时性能、其他 POSIX 文件系统 ACL 行为和同一操作系统用户隔离仍未验证。当前阶段不宣称阶段 6、阶段 7 或整体产品目标完成。

## 下一步入口

沿阶段 8 的剩余体验要求继续推进，并在报告和证据齐备后更新路线图和验收矩阵。真实 WorkBuddy、Codex 或其他账号交互按原任务书的授权条件处理，合成测试不会替代真实客户端验收。
