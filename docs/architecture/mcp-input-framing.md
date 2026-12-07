# MCP stdio 输入分帧契约

状态：**源码已实现，定向测试 3/3 通过**。本契约来自 [framer](../../cli/mcp-input-framer.ts) 与 [stdio 服务入口](../../cli/mcp-server.ts)，实际执行状态见[阶段报告](../release/phase-reports/ultimate-stage7-mcp-input-framing.md)。这不是新的 MCP 工具、CLI 参数或总进程资源配额。

## 快速对接

客户端仍通过 stdin 发送以 LF 分隔的 JSON-RPC 请求，通过 stdout 接收 JSONL 响应。单条输入在移除外围空白之前，最多包含 **1,048,576 个 UTF-16 code unit**，分隔用的 LF 不计入。普通请求示例：

```json
{"jsonrpc":"2.0","id":"example","method":"ping"}
```

在该 JSON 后发送实际 LF，响应为：

```json
{"jsonrpc":"2.0","id":"example","result":{}}
```

请求仍依次 `await` 处理。`notifications/initialized` 不产生响应；空行与限额内的纯空白行在 `trim()` 后被忽略。EOF 时，限额内尚未带 LF 的非空尾行仍进入原处理路径。

## 长度与错误响应

`process.stdin.setEncoding('utf8')` 保留，framer 接收已解码字符串，按 JavaScript `.length` 计数，不按 UTF-8 字节或 Unicode 码点计数。例如 `中` 计 1，`🙂` 计 2。CR 和外围空白计入原始行长度；CRLF 中只有 LF 是分隔符，CR 留在长度内，随后由原有 `trim()` 去除。

| 原始输入 | 分帧结果 |
| --- | --- |
| 恰好 1,048,576 个 code unit，再跟 LF | 长度门禁允许；是否为有效 JSON-RPC 由原处理器判断。 |
| 超过上限，尚未发送 LF | 一发现越界即产生一次超限错误，不等待 LF。 |
| 超限行的后续内容，直到第一个 LF | 全部丢弃，不作为新请求执行，也不重复报告该行超限。 |
| 终止超限行的 LF 后出现合法新行 | 恢复正常分帧，继续串行处理。 |
| 丢弃状态下到达 EOF | 尾部不执行，不额外产生错误。 |

每条超限原始行对应固定响应，响应末尾带 LF：

```json
{"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"Request is too large."}}
```

该错误不解析或回显输入中的 ID、方法或正文。例如客户端发送一条超限、无 LF 的空白输入，会立即收到上述错误；随后即使继续发送一段看似合法的 `ping` JSON，在其后的第一个 LF 到来前仍属于被丢弃的同一行。只有再下一行才可作为新请求处理。客户端应终止被拒绝行，再单独发送要重试的请求。

## 实现与兼容边界

framer 在切片或拼接之前比较当前段长度与剩余额度，待完成行缓冲 `pending` 不超过上限。越界时清空缓冲并进入丢弃状态，直到 LF。已有 `handle()` 的长度检查仍保留，但原始输入限额先于 `trim()` 执行。

因此，过去可能被 `trim()` 清空或缩短后接受的巨大空白行、巨大外围空白请求，现在会先因原始长度超限而拒绝。CR 计入上限也适用于恰好处于边界的 CRLF 输入。正常范围内的 CRLF、外围空白、UTF-8 解码、EOF 尾行和串行处理保持原路径。

这个上限只约束 framer 保留的当前待完成行，不限制已经交给它的单个 chunk、Node stream 内部缓冲、已完成请求/响应分配、旧工具输出、整个进程内存、累计输入/连接数或运行时长。响应 backpressure 和长期负载未由此更改。它不是完整拒绝服务防护、性能指标或外部客户端兼容性结论；既有[文本预算](mcp-text-budget.md)是另一项输出约束。

## 验证与变更说明

本轮 CLI-only 构建和共享 TypeScript 检查均 exit 0，源码/测试独立静态审查无 blocker。唯一一次定向测试 **3/3 通过**：纯 framer 边界与两个实际构建 CLI stdio 子进程分别覆盖超限恢复、分段 UTF-8 写入、CRLF、通知、响应顺序和 EOF。两个子进程场景核对合成 backup/inbox 原始字节不变且目录无额外文件；这不表示整个文件系统无活动。实际 pipe 多次写入不控制 OS 如何合并或拆分读块，helper 的字符串分块另有明确断言。范围、源码哈希与原始执行证据见[阶段报告](../release/phase-reports/ultimate-stage7-mcp-input-framing.md)。

本次新增原始输入行限额与丢弃恢复契约，没有重建候选包。固定 `ThreadPack-1.7.1-fd84296-INCOMPLETE` 包不含本轮源码，不能用于验证此行为。
