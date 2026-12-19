# 阶段 6 检查点：MCP 配置示例默认不嵌入令牌

日期：2026-11-30

仓库：`hajimi1214/ThreadPack`

候选分支：`release-candidate/third-round-stage5-baseline`

开始基线：`e36ebcfd278903093b5f132919011692b4cef9f3`

源码与测试提交：`d4fdcef9329ab8cdfbe4c188b8d7c62f22f7046e`

## 结论

配置向导的安全默认检查点 **VERIFIED**。生成的认证配置仍传递客户端 ID、注册表路径和令牌环境变量名，但默认不包含 bearer token。用户可以显式选择把令牌放入生成配置。页面提示该操作会把令牌写入客户端配置和剪贴板。

阶段 6 总体仍为 **IN PROGRESS**。没有修改或读取任何真实 AI 客户端设置，也没有执行真实 WorkBuddy、Codex 或 Claude Code 调用。此前记录的 WorkBuddy 本地文件访问边界 P1、候选审核和跨客户端接续均未关闭。

## 实现范围

- `McpSetupGuide` 默认仅生成令牌环境变量名，不生成 `env` 值。
- 用户勾选嵌入选项后才显示一次性令牌字段，并将该值加入配置片段。
- Codex TOML 与 WorkBuddy/通用 JSON 都覆盖默认不嵌入及显式嵌入行为。
- 英语、西班牙语、法语、日语和中文均说明受保护的包装器或密钥管理器、重启客户端及嵌入的配置/剪贴板后果。
- 中英文 README、MCP 集成架构说明、路线图、验收矩阵和阶段6报告已更新。

用户仍须让客户端启动的 MCP 进程获得对应环境变量。`threadpack mcp --check` 只检查运行该命令的进程环境。它不能证明桌面 AI 客户端启动服务时继承了该变量。

## 验证

| 检查 | 结果 |
| --- | --- |
| 项目库 Chromium 浏览器套件 | **VERIFIED**，8/8 通过。 |
| 新增的配置向导专项 | **VERIFIED**，最终版本 1/1 通过，覆盖 Codex 默认不含 `env` 块、JSON 默认不含 token、显式嵌入写入 token 以及取消嵌入后再次移除 token。 |
| TypeScript 检查 | **VERIFIED**，`npm run check` 退出码 0。 |
| Node/MCP 单元套件 | **VERIFIED**，`npm test` 265/265 通过，0 失败，0 跳过。 |
| Web 和 CLI 生产构建 | **VERIFIED**，`npm run build` 成功。 |
| Git 差异空白检查 | **VERIFIED**，`git diff --check` 通过。 |

项目库 8/8 运行在加入最后一个 TOML 默认环境块断言前完成。新增断言及整个配置向导用例在后续隔离运行 1/1 通过。日志和 SHA-256 清单位于 `docs/release/evidence/ultimate-stage6/token-safe-client-config/`。测试只使用合成令牌 `A` 重复字符，没有真实凭据。

## 限制与未验证事项

- **NOT VERIFIED**，WorkBuddy、Codex、Claude Code 桌面进程对父环境或包装器变量的继承行为。
- **NOT VERIFIED**，各外部客户端当前版本对生成格式的实际接受和启动。
- 显式嵌入选项会将 token 保存到配置片段和剪贴板，只有用户主动选择才启用。
- 此实现不会清理或改动既有客户端配置。
- 真实 WorkBuddy 本地文件访问边界 P1、真实候选审核及跨客户端读取仍按照原阶段6报告保持开放。

原始 `main` HEAD 和工作区未修改。本检查点没有将客户端配置示例冒充为真实连接验证，也没有把阶段6标记为完成。

### Launcher permission-surface probe

The Windows launcher probe now requests the MCP tool list and a read-only project snapshot, then checks that the candidate-update and task-coordination tools match the setup flags. It does not invoke either write-capable tool. A mismatch blocks configuration output and uses the existing revoke-and-cleanup path. The sanitized receipt reports only these two booleans and the local snapshot version; external account identity remains unverified.

- Windows setup rollback harness passes **1/1**, including permission-mismatch revocation and credential/launcher cleanup; TypeScript check passes.
- The authenticated-launcher integration test skips on this D-drive host because its ancestor ACL does not meet the registry policy. Real WorkBuddy/Codex configuration loading and identity remain unverified.
