# MCP 项目上下文文本预算

## 适用范围

`threadpack_project_context` 的 `budget` 限制最终 `content[0].text.length`，单位为 JavaScript UTF-16 code units。默认值为 12,000，合法范围为 1,000–100,000。来源头、固定信任说明、记忆正文、历史账本、任务认领及覆盖摘要均计入这一个文本额度。项目上下文资源读取复用相同组合器，额度为默认的 12,000。

模型 token 数、UTF-8 字节数、JSON 序列化开销和 `structuredContent` 大小使用不同计量。本契约不为这些量设定上限。客户端应结合自身输入限制决定请求预算，并检查遗漏信号；只比较文本长度不能证明整条协议响应或模型上下文有界。

## 模块职责

- `src/projects/memory-context.ts` 继续负责统一投影、筛选、事实优先级、完整正文块和 delta。新增的可选 `reservedCharacters` 默认为零，为 MCP 包装段预留字符；原浏览器调用使用原有默认行为。
- `cli/mcp-context-output.ts` 组合固定信任说明、来源头、生成正文、完整历史/认领 JSON 块和覆盖摘要，验证最终字符总数。工具和资源路由共享此实现。
- `cli/mcp-server.ts` 保留权限校验、备份读取、信任投影、完整投影索引和协议结构。静态备份不能证明生命周期事件在本机已认证，客户端标签和临时认领也不能证明身份或工作完成。

## 纳入和遗漏

固定信任说明及覆盖摘要优先保留。生成器使用预留后余额按原有优先级纳入完整块。历史账本和任务认领也以完整记录为单位纳入，JSON 使用能包围记录内容的动态围栏。无法容纳的记录明确计入遗漏，最终字符串不做尾部截断。

`terminalHistoryCandidateCount` 统计本次筛选及 delta 资格下、历史 20 条上限和正文预算筛选之前的终态候选。旧 `generated.terminalHistory`、其 20 条结构化边界和 delta 的实际发送语义保留。覆盖摘要分别说明正文历史、账本章节和 delta 遗漏，避免把“未发送”解释为“没有历史”。

工具响应新增：

```ts
textBudget: {
  limit: number;
  usedCharacters: number; // 等于最终 content[0].text.length
  unit: 'utf-16-code-units';
  scope: 'content[0].text';
  structuredContentBounded: false;
  terminalHistory: {
    totalCount: number;
    includedIds: string[];
    omittedCount: number;
  };
  activeTaskClaims: {
    totalCount: number;
    includedClaimIds: string[];
    omittedCount: number;
  };
}
```

`includedIds` 和 `includedClaimIds` 指对应附加章节实际发出的完整记录，`omittedCount` 等于该章节候选总数减去实际纳入数。原正文生成器的 `usedCharacters` 仍表示其自身正文长度。旧结构化历史、活动认领及完整 `projectionIndex` 保留，客户端可继续使用该索引作为增量 baseline。资源读取的遗漏说明写在资源文本中，沿用现有 MCP 资源协议。

## 决策记录

1. **预算计入最终文本。** 原路由在有界正文后无预算追加历史、认领及来源头，允许最终文本超过请求值。共享组合器使计量与模型看到的该文本一致。
2. **保留整块记录。** 尾部截断可能切断事实、JSON 围栏或安全说明。预算不足时省略完整记录并报告覆盖范围。
3. **保留完整结构化索引。** 索引供后续 delta 比较使用，直接截断会产生错误的删除或变更判断。后续若要限制整体响应，应提供显式分页或索引检索契约，并单独验证其完整性。
4. **预留参数默认关闭。** 复用原有事实与 delta 筛选，避免对生成后的 Markdown 再解析。非法预留值报错，避免通过静默回退绕过预算。

定向实现和验证证据由阶段报告记录；本架构契约本身不构成已通过验收的证据。
