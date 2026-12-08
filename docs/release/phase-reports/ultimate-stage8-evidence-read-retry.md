# Stage 8 evidence-read retry — 2026-12-08

## 本次变更

- 保存版本目录读取失败时，可在原位置重试；已保存消息读取失败时也可在原位置重试。
- 两种重试分别只重新执行各自的只读读取调用，并沿用原有 scope 与 sequence stale-response guard；证据控件忙碌时重试不可用。
- 已保存消息仅在首次加载时自动选择第一条；重试保留当前消息选择。不涉及草稿、写入或 schema 变更。

## 验证与范围

- 两条初始过滤 Chromium 用例：2/2，通过；针对审查建议追加的空选择/首次自动选择回归：1/1，通过。
- Playwright 执行 `build:web`：通过；`npm run check`：通过；`git diff --check`：通过。
- 初始验证发现并修复了测试注入 helper 的 unused argument 和 fixture source message id 误断言，均为测试问题。
- 代码审查未发现阻断缺陷；按建议补测空消息选择重试分支，并确认首次成功加载仍自动选择首条消息。Playwright 执行 `build:web`：通过；未重复跑原两条用例或 `npm run check`。
- 未运行全套测试或其他浏览器验证；持续失败场景未验证。

## 阶段状态

Stage 8 仍为 **IN PROGRESS**，产品仍为 **INCOMPLETE**。
