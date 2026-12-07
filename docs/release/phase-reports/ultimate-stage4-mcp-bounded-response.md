# Stage 4 MCP bounded response and index paging — 2026-12-07

Status: **VERIFIED for the scoped response-bound and paging behavior across separate targeted runs**. No final-source six-case rerun was performed. Stage 4 remains **CONDITIONAL PASS** and complete product acceptance remains **IN PROGRESS**.

## Behavior

The new `threadpack_project_context_bounded` tool limits the complete JSON-RPC response line, including the request ID, JSON escaping, structured result and final LF. It emits compact coverage counts instead of copying the full structured memory/index/delta collections. `threadpack_project_index_page` returns whole consecutive status rows bound to a snapshot from the same authorized project read. A changed snapshot requires the client to restart from a fresh context response. The previous `threadpack_project_context` interface remains available with its existing text-only budget behavior.

The [architecture contract](../../architecture/mcp-bounded-response.md) records inputs, output shapes and limitations. The default byte limit is 24,576 with a supported range of 4,096–262,144. The count includes the response-budget fields themselves. Snapshot matching establishes read consistency only; it does not establish identity, authorization or truth. Project records and supplied baselines remain untrusted reference data. No record or safety text is sliced to force a fit.

Projection history and state keys now use ordinal code-unit ordering. An already expired static-backup fact derives a stable projected expiration time from its saved expiry/history rather than the current read time. Crossing an actual future expiry still changes the snapshot. These are read-only projections, not new signed lifecycle events.

## Verification

| Check | Result and scope |
| --- | --- |
| Shared TypeScript, production Web and CLI build | **VERIFIED**, `npm run build`, exit 0. Log: `docs/release/evidence/ultimate-stage4/mcp-bounded-response-20261207/integrated-build.txt`. |
| First targeted bounded-response run | **FAILED**, 5 passed and 1 failed, exit 1. A roughly 40-character terminal fixture fit the 4,096-byte response, so its fixed expectation of one omitted record was invalid. The other five cases passed in this first run; they were not rerun after the fixture-only change. Log: `bounded-targeted-tests.txt`. |
| Corrected bounded-delta fixture, targeted rerun only | **VERIFIED**, 1/1, exit 0, 2.08 seconds. The replacement fixture is deliberately too large to fit and asserts complete-record omission without truncation. Log: `bounded-delta-run2.txt`; scope: `bounded-delta-run2-result.json`. This is not a six-case final-source pass. |
| Targeted projection/context/delta selection | **VERIFIED**, 8/8, exit 0, 0.735 seconds. The source file contains 27 tests; the other 19 were not selected or run. Log: `project-memory-targeted-tests.txt`. |
| Independent source review | No blocking defect reported. The real stdio `INDEX_ROW_TOO_LARGE` branch has not been reached by a fixture; helper-level behavior alone does not verify that route. |
| Full Node/MCP suite, other operating systems, external MCP clients, model-token limits | **NOT VERIFIED** for this increment. |

The first six-case execution includes four actual built-CLI stdio cases and two helper/projection cases. It checks complete response-line bytes, safe request IDs, whole-record response/error handling, mixed identifier ordering, continuous pages reconstructing the legacy complete index, snapshot changes and real elapsed expiry. The formerly failing stdio delta case was then corrected and run alone; it retains the full client baseline and old-tool compatibility assertions.

Evidence directory: `docs/release/evidence/ultimate-stage4/mcp-bounded-response-20261207/`. The integrated build preceded fixture changes. Production source and the tested CLI artifact stayed unchanged across those test-only corrections. `targeted-source-before.json`, `targeted-source-after.json` and `bounded-delta-fixture-before.json` preserve the source boundary; the earlier failed test hash and log are retained. The rerun wrapper did not capture an exact start timestamp; its command, exit status and duration are recorded without inventing one.

## Remaining limits

The legacy full context tool can still return unbounded `structuredContent`; clients that need a complete response-line limit must opt into the new tool and page interface. A paged index is safe to assemble only when the snapshot stays identical, offsets are continuous, IDs are unique, the row count matches `totalCount`, and the final page reports `complete:true`. Whole model token usage, a full index uploaded as a single baseline, external-client exchange, Linux and end-to-end Stage 4 acceptance remain open. Existing full-suite and browser failures remain recorded in earlier reports.
