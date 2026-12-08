# MCP stdio 输出背压与终止契约

状态：**已实现；2026-12-08 等待期限跟进的定向测试 4/4 通过**。生产等待期限固定为 60 秒。来源为 [output gate](../../cli/mcp-output-gate.ts) 与 [服务集成](../../cli/mcp-server.ts)；构建、类型检查和运行边界见[阶段报告](../release/phase-reports/ultimate-stage7-mcp-output-backpressure.md)。

## 对接方需要知道什么

客户端仍发送以 LF 分隔的 JSON-RPC，并持续读取 stdout 的 JSONL 响应。例如发送下列请求及实际 LF：

```json
{"jsonrpc":"2.0","id":1,"method":"ping"}
```

正常响应及其末尾 LF 保持为：

```json
{"jsonrpc":"2.0","id":1,"result":{}}
```

当 stdout 的 `writableNeedDrain` 为 true，服务会等待输出恢复，再分派下一输入帧；单次 drain 等待最多 60 秒。关闭 stdin 后，服务等待先前输出的写回调完成；EOF 写回调屏障也最多等待 60 秒。任一输出等待超时都会使传输进入终止态、销毁 stdout，并通过服务的 terminal 回调销毁 stdin。超时错误使用与其他终止状态相同的安全文本。

期限只约束 `ready()` 的 drain 等待和 `finish()` 的写回调屏障，不覆盖业务处理、文件/日志 I/O、mutation 或其他计算。60 秒不是请求总时限，也不表示对端应用已经解析或保存响应。

这项行为应用于活动 MCP stdio 循环。现有 `--check` 提前返回、CLI help、认证、写权限及协议响应内容未改；[输入分帧上限](mcp-input-framing.md)继续独立生效。

## 内部 API 与服务调用顺序

`createMcpOutputGate(output: Writable, onTerminal: () => void, waitTimeoutMs = 60_000)` 接收服务拥有写入生命周期的输出流，返回以下内部方法。第三个参数仅供内部测试注入短期限，不是 MCP 工具或客户端配置参数；生产调用使用固定 60 秒。

| 方法 | 契约 |
| --- | --- |
| `assertOpen(): void` | 检查已观察的终止标志以及 `errored`、`closed`、`destroyed`、`writableEnded`。终止时抛出固定安全 Error。 |
| `ready(): Promise<void>` | 先检查终止状态；仅在 `writableNeedDrain` 仍为 true 时等待，最多 60 秒。注册 drain 监听后重新检查标志，避免漏掉较早发生的 drain；成功或拒绝均清理该等待项。测试可通过内部参数注入短期限。 |
| `finish(): Promise<void>` | 复用同一个 Promise，先等待 ready，再追加一次零字节写回调屏障，最多等待 60 秒；它会等待先前输出回调，包括返回 true、未触发 drain 的写入。屏障不表示对端应用已经解析或保存响应。 |
| `dispose(): void` | 幂等地请求清理。必要时为仍待完成的较小写入安排屏障，保留 error/close 观察到 stdout 终止，再延后移除 gate 监听。普通 disposal 本身不 end/destroy 输出流；它安排的等待若超时，仍按超时终止规则销毁输出。 |

服务在 logger/stdin 活动前创建 gate，并让首次 terminal 回调销毁该服务拥有的 stdin。gate 的等待超时还会销毁 stdout。构造时先安装 error/close 观察，再检查已有终止状态；不需要等下一条请求才能发现已经 closed 的流。terminal 回调至多一次，回调异常不逃出事件监听器，所有等待者会被唤醒。超时或已观察的传输终止都会拒绝为固定安全错误 `MCP output transport closed.`。

每个取得的输入帧分派前调用 `assertOpen()`；普通、空白和超限帧处理后都 `await ready()`，然后才继续下一帧。正常 EOF 调用 `finish()`。业务错误准备写协议错误前也先检查输出，避免在已终止的传输上再写错误响应。外层 catch 重新检查 gate，将相关输入 AbortError/流详情替换为安全错误；finally 保留 logger 清理并保证 gate disposal。

## 安全错误与清理边界

gate 暴露的内部错误固定为 `MCP output transport closed.`，不透出原始 Writable error 文本。顶层 [CLI 错误处理](../../cli/index.ts)仍使用现有通用本地化诊断，不能把该内部文字当作实际 stderr 的固定字面值。logger 清理遇到独立文件错误时仍可能替换先前异常，gate disposal 依然执行。

失败写回调可以早于异步 `_destroy` 的 error/close 事件。超时触发销毁后，`dispose()` 不会在 stdout 终止前卸除 error/close 观察器；收到相应事件或观察到 closed 后，再延后移除 gate 监听。对于构造前已 errored、`autoDestroy: false`、`closed: false` 且永不再发 error/close 的自定义 Writable，保守清理可能一直保留观察器；这种对象不属于此处活动 `process.stdout` 的拥有写入生命周期。

没有写入时，远端物理管道断连未必立即成为 Node 可观察状态；本契约不保证即时探测所有 OS pipe 断连。它只对已可观察的终止状态/error/close 作出上述保证。

## 验证与资源范围

CLI-only build 和共享 TypeScript check 已成功，源码/测试独立静态审查无剩余 blocker。初版遗漏构造时已终止状态检查，由静态审查发现并在正式构建和运行前修正；这不是一次运行失败。唯一一次定向测试 **3/3 通过**：两组使用生产 gate 与受控真实 Writable，分别验证 drain/EOF 回调屏障，以及终止/延迟错误/监听清理；另一组使用真实构建 CLI 验证混合协议响应顺序、正常 EOF 和小型旧完整上下文。

受控的真实 Writable 检验 gate 的 drain、回调和事件顺序；它不等于真实 MCP 进程遭遇慢消费者。正常读取 stdout 的 CLI 混合协议用例也不证明真实服务慢消费者阻塞、idle stdout 本地销毁或远端物理断连已验证。停止服务拥有的 idle stdin 仍为源码审查结论。构建 CLI 用例核对合成 backup/inbox 字节及目录内容不变；fixture 建立与清理仍有文件系统活动。实际覆盖见[报告](../release/phase-reports/ultimate-stage7-mcp-output-backpressure.md)。

本增量限制跨响应继续分派，不限制单条旧完整响应、序列化分配、已取得输入 chunk、全部输出路径或进程总 heap/RSS。既有[文本预算](mcp-text-budget.md)仍只作用于其约定输出。没有重打包；固定 `ThreadPack-1.7.1-fd84296-INCOMPLETE` 包不含本轮源码。
