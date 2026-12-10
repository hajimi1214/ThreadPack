# 本地 INCOMPLETE 候选包

本文说明如何使用已复制的候选包，以及如何在受控的 `release-candidate/*` 源码 checkout 生成包。打包入口把一次本地生产构建、完整受跟踪输入清单、源码归档和产物哈希关联起来。它不发布版本，产物状态始终为 **INCOMPLETE**。[产品验收快照](../release/threadpack-final-product-acceptance.md)中的未完成项继续有效。

**已验证离线使用的历史候选：`ThreadPack-1.7.1-fd84296-INCOMPLETE`，固定源码 commit `fd842964d5d81ce76beee2cb27e9b044d3a663ad`、tree `731dc2b6de1346aeee4cb82f8027223063df63bb`。一次构建/打包 exit 0；七文件独立副本校验通过，已从该副本完成一次真实 `file://` Chromium 六步骤流程及一小份 JSON→JSONL 转换。包与产品仍为 INCOMPLETE；这不是全局安装或 Stage 9 验收。命令、哈希、CLI 原始 recorder 失败与只读补充结论见[离线使用报告](../release/phase-reports/ultimate-stage8-candidate-offline-use.md)。当前本地候选为 `release/candidates/ThreadPack-1.7.1-999ebb8-INCOMPLETE`，固定源码 commit `999ebb8030a452d5e083ecc30d9346bc2661ecf2`；一次构建/打包已完成，目录含 7 个文件，`candidate-manifest.json` 与 `SHA256SUMS.txt` 均存在。该包尚未安装、未在 checkout 外独立副本中进行 UI 使用、也未发布；产品验收仍为 INCOMPLETE。此前候选 `3ffd312` 的打包记录见[候选打包报告](../release/phase-reports/ultimate-stage8-candidate-packaging.md)。**

首轮历史记录：Windows 冻结 fixture 3/3 和一次真实本地生产构建/打包均已 VERIFIED。旧包固定来源为 `80e2f9874e255fd8390e94973dc1033a00a41493`，tree 为 `082b256ba7681aa92dd1cd91dfdf4ef5aeb942ab`；命令退出码 0，用时 44.6039843 秒，十项约定包校验已完成。首轮 fixture 的来源门禁 FAILED，以及独立检查项 P2 的额外字节相等断言 FAILED 均保留，未改写为通过。范围和原始证据见[阶段报告](../release/phase-reports/ultimate-stage8-candidate-packaging.md)。旧包七文件在本轮打包与 CLI 使用后保持不变。

## 直接使用已复制候选包

本轮包位于 checkout 的 `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/`；实际使用的是 checkout 外的七文件完整副本：

```text
C:\Users\30317\.cache\threadpack-candidate-fd84296-hugg8q6z\
```

核对该目录的 `candidate-manifest.json` 来源完整 SHA、`status: INCOMPLETE` 和 `SHA256SUMS.txt` 后，在 Chromium 中打开 `ThreadPack-1.7.1.html`。本轮实际 URL 为 `file:///C:/Users/30317/.cache/threadpack-candidate-fd84296-hugg8q6z/ThreadPack-1.7.1.html`，没有本地 HTTP 服务。HTML 的 SHA-256 应为 `597a37c1ee067453c88e4617b41ee32a85e7d17347772b19d5007a83da7ff6cf`；完整文件清单见[独立包审查](../release/evidence/ultimate-stage8/candidate-offline-use-20261208/independent-package-review.json)。使用 HTML 不需要解压源码 ZIP 或安装 npm 依赖；CLI 需要本地 Node.js。本轮副本和 CLI 工作目录的祖先目录没有 `node_modules`，但没有通过 OS 禁止或追踪源码访问。

最小项目流程：导入会话 JSON，在「项目」中填写项目名称并「新建项目」，再「保存当前会话」。导入同一稳定来源 ID 的修订会话后再次保存，可在「版本历史」核对旧版与新版。添加事实时选定历史「证据版本」「引用消息」及「原文摘录」，然后「保存并待审」。详细操作见[记忆审阅指南](project-memory-review.md)。

通过「下载备份」保存完整项目备份；在独立、空的浏览器存储上下文中「恢复备份」，完成预检后恢复为独立项目。本轮实际下载和恢复的是合成数据：一会话、两历史版本、一条待审记忆，备份 v9 为 12,504 字节。页面重新加载与两个新上下文的恢复已验证；浏览器进程重启、存储驱逐、真实历史备份迁移、签名确认、OPFS 和原生文件授权尚未由该流程验证。普通导入会规范化引用消息 ID，本轮目标为 `message-3`，原平台 ID 保留在来源信息中。

## 包内 CLI 的最小转换示例

已运行的 `synthetic.json` 内容为：

```json
{"messages":[{"role":"user","content":"PACKAGE_SMOKE_你好"},{"role":"assistant","content":"PACKAGE_REPLY"}]}
```

本轮真实工作目录和命令如下；已有 `converted.jsonl` 保留供复核，不覆盖它。另做转换时使用自己的输入和尚不存在的输出路径。

```powershell
Set-Location -LiteralPath 'C:\Users\30317\.cache\threadpack-cli-fd84296-6663a8_7'
& 'E:\node\node.exe' 'C:\Users\30317\.cache\threadpack-candidate-fd84296-hugg8q6z\threadpack-1.7.1.mjs' synthetic.json --format jsonl --out converted.jsonl --language en
```

该唯一一次 CLI 调用 exit 0，输出 564 字节、两条消息，角色顺序、正文和 Unicode 均匹配。原 recorder 因错误查找大写 `Exported`，而实际正常诊断是小写 `exported`，汇总状态仍为 **FAILED**。保留原件后，只读补充检查 13/13 与独立审查支持本次小型转换通过；没有再次运行 CLI，也未将原 recorder 改为通过。详见[原记录](../release/evidence/ultimate-stage8/candidate-offline-use-20261208/cli-conversion-execution-run-1.json)及[只读补充](../release/evidence/ultimate-stage8/candidate-offline-use-20261208/cli-conversion-addendum-run-1.json)。

## 从源码生成候选包

准备好 Git、[项目要求的 Node.js/npm 与依赖](../../README.zh-CN.md#安装与使用)。该入口使用 checkout 中现有的 `node_modules`，不会运行 `npm ci`，也不会替你提交或清理文件。先将需要进入候选包的源码、测试与文档审查并提交到独立候选分支；保留其他 worktree 的已有修改。

在该 checkout 根目录检查身份和状态：

```powershell
git branch --show-current
git rev-parse HEAD
git status --short
```

确认当前分支为 `release-candidate/*`、所有已跟踪修改已处理，再执行一次：

```powershell
npm run package:candidate
```

不要预先另跑一遍 `npm run build`。该命令自行调用一次 `npm run build`，包含 TypeScript、Web 与 CLI 生产构建。它不接收参数，没有跳过构建、覆盖已有输出或自选输出目录的选项。

成功输出位于：

```text
release/candidates/ThreadPack-<version>-<commit前7位>-INCOMPLETE/
```

上方是名称格式。已完成离线使用的历史目录 `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` 包含 1,418 项输入记录、五个产物、六项 checksum、共七个文件；首轮 `release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE/` 包含 1,286 项输入记录。目录名只有短 SHA；核对来源必须读取 manifest 内的完整 `source.commit`。只有保留了命令**退出码 0** 的记录，且 `candidate-manifest.json` 与 `SHA256SUMS.txt` 同时存在、各项字节数和 SHA-256 匹配，才算**本地打包完成**；仍不代表产品验收完成。两个目录均被 Git 忽略，包本身未上传、未全局安装、未正式发布；独立副本离线使用证据仅对应 `fd84296`。`3ffd312` 的打包与验证范围见[候选打包报告](../release/phase-reports/ultimate-stage8-candidate-packaging.md)，尚无 checkout 外独立副本真实 UI 使用验证。

首轮从旧包 CLI 实际执行过一次以下帮助命令，退出码 0，stdout 5,368 字节、stderr 0 字节；这只验证 `80e2f98` 旧包帮助输出，不是 `fd84296` 的 JSONL 转换，也不代表 `3ffd312` 已有独立副本真实 UI 使用：

```powershell
node .\release\candidates\ThreadPack-1.7.1-80e2f98-INCOMPLETE\threadpack-1.7.1.mjs --help
```

已有候选目录不能覆盖重跑。包的来源不会随工作区或报告 HEAD 更新；分页等后续改动不在旧 `80e2f98` 包内。本节 `fd84296` 包的来源固定为 `fd842964d5d81ce76beee2cb27e9b044d3a663ad`，本轮稍后提交的运行证据和本文档不在该源码 ZIP 中，不能把证据提交 SHA 当作包源码 SHA。

## 运行前检查

| 条件 | 脚本行为与处理方式 |
| --- | --- |
| checkout / 分支 | 仅接受脚本所在普通 Git checkout 的 `release-candidate/*` 分支；不在 main 或 detached HEAD 上打包。 |
| 已跟踪输入 | 拒绝暂存或未暂存的已跟踪变更、未合并项、`skip-worktree` 和 `assume-unchanged`。先审查并提交需要打包的内容，不要用隐藏 index 标志绕过。 |
| 构建目录附加文件 | `src`、`cli`、`public`、`scripts`、`tests` 下额外的 untracked **或 ignored** 文件均拒绝。先将私有材料安全保留到该范围外，不要为通过检查直接删除或提交秘密。 |
| 根目录附加文件 | 拒绝未跟踪或 ignored 的额外根目录文件。`.env*` 仅允许 `.env.example`；被拒绝的本地环境文件只检查名称、不读取内容。已受跟踪的 `.env.example` 仍按普通输入哈希。 |
| 依赖及其他目录 | 不递归扫描或归档 `node_modules`。构建目录外的未跟踪本地 evidence 可以保留，但不会进入源码 ZIP；这不是任意外部依赖都已证明安全的保证。 |
| 环境覆盖 | 拒绝 `VITE_*`、`TS_NODE_*`、`TSX_*`，以及 `NODE_OPTIONS`、`NODE_PATH`、`NODE_ENV`、`BABEL_ENV`、`ESBUILD_BINARY_PATH`、`npm_config_script_shell`、`npm_config_node_options`，变量名检查不区分大小写；仅按名称拒绝，不记录值。请在专用构建会话中处理需要移除的覆盖，不要打印秘密值。 |
| 文件类型 | 受读取的输入须为普通文件，输入路径与输出父目录不能借符号链接跳转。 |
| 已有输出 | 同版本与 SHA7 的候选目录存在即拒绝，完整包和失败残留都不复用、不覆盖。若需重做，先保全旧目录并使用独立干净 checkout；脚本不会自动清理。 |

这些检查限制本地误混输入，不能证明 Node/npm、用户 npm 配置、依赖文件或所有主机环境可信，也不能抵御同一用户的恶意并发修改。它不是隔离构建或跨机器字节可复现构建。

## 包内文件与来源

| 文件 | 来源 / 含义 |
| --- | --- |
| `ThreadPack-<version>.html` | 本次 `npm run build` 后的 `dist/index.html`。 |
| `threadpack-<version>.mjs` | 本次构建后的 `dist-cli/threadpack.mjs`。 |
| `LICENSE.txt` | 受跟踪 `LICENSE` 的原始字节。 |
| `third-party-licenses.txt` | 受跟踪 `public/third-party-licenses.txt` 的原始字节。 |
| `ThreadPack-<version>-source.zip` | 使用本次冻结的完整 commit SHA 执行 `git archive`；不是事后重新读取可能变化的 `HEAD`，也不是递归复制工作区。 |
| `candidate-manifest.json` | 来源 commit/tree/branch、版本、全部受跟踪普通文件的字节数及 SHA-256、构建时间/命令/退出码、Node/npm 版本、五个产物的字节数及哈希、限制说明。 |
| `SHA256SUMS.txt` | 五个产物加 manifest 的六项 SHA-256。该文件不自签名、不认证发布者，也不哈希自身。 |

源码 ZIP 只包含 Git 归档所选提交中的内容，遵循仓库的 archive 行为；现有 `node_modules`、忽略的构建目录、私有未跟踪材料不会因为存在本地就被复制进去。manifest 的 `inputs` 列表覆盖全部受跟踪普通文件，包括测试和文档；它记录本机工作区实际字节，不把它与 Git 的换行转换后 blob 字节混为一谈。

首轮独立检查原记录为 9 项 VERIFIED、额外检查项 P2 FAILED，因为它还要求 raw worktree 与 ZIP 字节相等。后续补充证据精确证明一份历史 JSON 的 42 处 CRLF→LF 转换解释了全部差异：原始 1,446 字节，固定 Git blob 与 ZIP 均为 1,404 字节。原失败记录保留；十项约定校验分别核对全部 raw 输入和固定 SHA 归档，并未把这个额外断言改写为通过。详见[原记录](../release/evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-independent-validation-run-1.json)、[补充解释](../release/evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-independent-validation-addendum-run-1.json)与[最终范围摘要](../release/evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-validation-summary.json)。`fd84296` 包的 1,418 项 raw 输入与固定 Git 归档仍是两种字节范围；[本轮独立审查](../release/evidence/ultimate-stage8/candidate-offline-use-20261208/independent-package-review.json)分别校验两者，32 项检查全部成立。

## 核对与失败处理

脚本在构建前取得 commit、tree、branch 和输入快照，构建后及打包过程中重复核对。它捕获产物字节、写入独占创建的新目录、回读核对长度/哈希，并复核源产物与输入快照。manifest 和 checksum 在最后写入并回读。

拿到目录后先检查命令退出状态和两份末尾文件，再按 `SHA256SUMS.txt` 核对每个条目，并按 manifest 核对五个产物的名称、字节数与哈希。确认 manifest 来源是预期的**实现提交**，`build.command` 为 `npm run build`、`build.exitCode` 为 0、`status` 仍为 `INCOMPLETE`。后续新增测试报告或证据的提交不会自动成为这个包的源码提交。

预检拒绝不会启动构建。构建失败可能留下普通 `dist`/`dist-cli` 构建结果；写包途中失败则可能留下部分候选目录。最后复核发生在 manifest/checksum 写入之后，因此失败时也可能已经留下两份文件，甚至当时仍能匹配哈希；没有退出码 0 的成功记录仍不算完成。保留错误与残留供检查，脚本不删除、不覆盖、不自动重试。缺少完成文件或任何哈希不符也应标为未完成；不要手工补齐 manifest 来伪造成功。

## 与正式发布的区别

这是独立的本地入口，不改动[现有正式发布脚本](../../scripts/package-release.mjs)及[tag 发布工作流](../../.github/workflows/release.yml)。正式工作流先检验版本 tag，再安装依赖、测试、构建和发布；本命令不创建 tag、不上传 GitHub、不发布 npm、不部署，也不运行单元/MCP/浏览器产品测试或真实客户端验收。

仅在本机直接调用旧发布脚本时，它会复制当前忽略的 `dist`/`dist-cli`，同时归档 `HEAD`；旧产物和当前源码可能不匹配。新的候选入口处理该本地来源一致性风险，并不据此断言既有 tag CI 已发生错配，也不将 WorkBuddy P1 或完整产品缺口视为已关闭。

实现来源：[候选脚本](../../scripts/package-candidate.mjs)、[package scripts](../../package.json)、[合成测试](../../tests/package-candidate.test.ts)。实际执行记录和范围见[阶段报告](../release/phase-reports/ultimate-stage8-candidate-packaging.md)。
