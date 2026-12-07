# 整体有界的 MCP 项目上下文与索引分页

本契约用于新增的两个只读工具。旧 `threadpack_project_context` 保留完整结构化输出兼容性，其 `budget` 仍只约束最终文本；需要限制整体响应时应选择新路径。实际实现与验收状态由阶段报告单独记录。

## 公共响应预算

- `maxBytes` 默认 24,576，范围 4,096–262,144，必须为整数。
- 计量为 `Buffer.byteLength(JSON.stringify({jsonrpc:'2.0', id, result}) + '\n', 'utf8')`，涵盖协议外壳、响应 ID、JSON 转义、文本、结构化字段及末尾 LF。
- `responseBudget` 返回 `limitBytes`、精确的 `usedBytes`、`unit:'utf-8-bytes'` 和 `scope:'jsonrpc-response-line-including-lf'`。自身数字位数参与最终计量；序列化稳定后直接写出该行，不再次包装。
- 两个新工具的请求 ID 限安全整数或至多 200 个 UTF-16 字符的字符串。非法或过长 ID 使用 `id:null` 的固定 `-32600` 错误，避免错误响应回显巨大 ID。旧工具的 ID 行为不变。
- 不截断记录、JSON 或安全说明。无法装入最低安全输出时返回有界固定错误，要求增加额度。

工具级错误使用 `isError:true`、固定公开说明与 `structuredContent.code`：`INVALID_ARGUMENT`、`BUDGET_TOO_SMALL`、`SNAPSHOT_CHANGED`、`INDEX_ROW_TOO_LARGE`。快照失效另带 `restartRequired:true`。未知读取和授权错误继续使用固定公开 `-32000`，不返回底层路径或原始异常。预算只约束响应，不改变备份校验、项目授权或单请求行大小限制。

## threadpack_project_context_bounded

接受 `maxBytes`、`query`、`filters`、`baselineIndex` 和 `deltaOnly`。后三者沿用原有筛选及未认证 baseline 语义。

返回预算内的上下文文本，以及固定结构的小型信息：

```ts
{
  format: 'threadpack-bounded-context';
  version: 1;
  snapshot: {
    projectId: string;
    projectionVersion: 1;
    stateKey: string;
    sourceVersion: string;
  };
  projectionAsOf: number;
  responseBudget: ResponseBudget;
  coverage: {
    currentIncluded: number;
    historicalBodyIncluded: number;
    bodyRecordsOmitted: number;
    bodySectionsOmitted: number;
    terminalLedger: {total:number; included:number; omitted:number};
    activeClaims: {total:number; included:number; omitted:number};
    deltaChangesOmitted: number;
    deltaRemovedIdsOmitted: number;
  };
  index: {
    tool: 'threadpack_project_index_page';
    totalCount: number;
    included: false;
  };
}
```

结构化部分不复制完整事实、索引、认领、冲突 ID、逐项遗漏、baseline 或 delta 数组。被纳入的事实和认领仅在预算内文本中出现，原有来源、历史和证据关系的信任提示保留。内部文本额度可有限次严格递减并重新装配，以实际序列化计量决定能否返回；不假定输出大小单调，不无限重试。

最小 MCP 请求示例（在已配置的只读项目连接中调用）：

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"threadpack_project_context_bounded","arguments":{"maxBytes":24576}}}
```

成功时，`result.content[0].text` 是预算内文本，`result.structuredContent` 使用上面的形状。复制返回的完整 `snapshot` 可将后续索引首页绑定到这次上下文读取。`responseBudget.usedBytes` 不是模型 token 数。

## threadpack_project_index_page

接受 `maxBytes`、`offset`（默认 0，非负安全整数）、`limit`（默认 100，1–500）及可选完整 `snapshot`。`offset>0` 必须带快照；首部读取也可带上下文返回的快照以绑定两次操作。

每页重新授权、读取和验证当前备份。项目 ID、投影版本、状态 key 或来源版本任一不同，返回 `SNAPSHOT_CHANGED`；不把不同快照的行混入一组结果。索引按 JavaScript 默认字符串排序，以连续的完整行纳入，受记录数和实际响应字节共同限制：

```ts
{
  format: 'threadpack-projection-index-page';
  version: 1;
  snapshot: Snapshot;
  responseBudget: ResponseBudget;
  offset: number;
  entries: Array<{id:string; recordKey:string; status:MemoryStatus}>;
  totalCount: number;
  nextOffset: number | null;
  complete: boolean;
}
```

`offset>totalCount` 非法；空索引或 `offset===totalCount` 可返回完整空页。仍有记录但一条也装不下时返回 `INDEX_ROW_TOO_LARGE`，避免无法前进的循环。只有到达总数才返回 `complete:true` 与 `nextOffset:null`。

客户端仅在快照完全一致、offset 连续、ID 无重复、最终数量吻合并收到 `complete:true` 后，才能用全部行重建原完整 baseline。部分页特意不使用 `ProjectMemoryProjectionIndex` 形状，避免误把没下载的事实解释为已删除。快照哈希仅检测版本一致性，不证明身份、授权或事实真实性。

独立读取索引首页的最小请求如下。若要接续某次上下文，应另在 `arguments` 中附上该上下文返回的完整 `snapshot`：

```json
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"threadpack_project_index_page","arguments":{"maxBytes":24576,"offset":0,"limit":100}}}
```

下一页使用上一页的 `nextOffset` 与同一个完整 `snapshot`；不要自行推算翻页偏移，也不要用未完成页面作为 delta baseline。`SNAPSHOT_CHANGED` 带 `restartRequired:true`，此时丢弃当前组页，重新读取上下文和索引。

## 确定性与规模边界

静态备份可能保存尚未物化的到期事实。合成过期历史应按保存的有效期和最后历史时间确定性推导，不能每次用读取时刻制造新事件，否则相同文件的状态 key 会持续变化、分页无法完成。这不产生签名或持久化写入。实际跨过未来有效期或认领租约时，快照应变化并使旧页读取失效。

来源快照用于上下文和索引共同读取，应独立于某次查询筛选和 baseline 输入；当前有效认领等时效状态仍需纳入一致性判定。

现有单请求行上限为 1,048,576 字符，索引解析最多接受 100,000 条。分页下载的完整大索引不一定能作为单请求 baseline 再上传。小型 baseline 可继续用于服务端 delta；大索引可在客户端本地比较，再按事实 ID 定向读取。本轮不提供分块 baseline 上传、服务端快照缓存或实时跨设备同步。
