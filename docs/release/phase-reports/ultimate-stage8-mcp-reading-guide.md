# Stage 8 MCP post-connect reading guide — 2026-12-07

Status: **VERIFIED for the single scoped Chromium UI flow**. Stage 8/9 remain **IN PROGRESS**.

## Behavior

The project-library MCP setup guide now contains a default-collapsed **Read project memory after connecting** section. Five-language instructions explain bounded context, omission coverage and snapshot-bound index paging. Two independently labelled read-only text areas show complete JSON-RPC requests: `threadpack_project_context_bounded` with `maxBytes:24576`, and an independent first `threadpack_project_index_page` with `maxBytes:24576`, `offset:0` and `limit:100`.

`maxBytes` limits the complete response line in UTF-8 bytes, including its JSON wrapper, structured result and final LF. It is not a model-token limit. The instructions explain that omission coverage does not prove a record is absent; complete-index reads require a stable snapshot, continuous offsets, unique IDs, a matching accumulated `totalCount` and a final `complete:true`. To bind an index to a context response, the client must add that response's complete, actual `snapshot` before sending the first index page. Later pages use the returned `nextOffset` and same snapshot. `SNAPSHOT_CHANGED` requires discarding the current page group and restarting; a partial index is not a complete baseline.

The examples do not send requests or assert that a client is connected. They contain no invented snapshot, project argument, path or credential. The authorized project continues to come from server configuration. Existing configuration generation and clipboard lifecycle are unchanged. Three existing MCP setup test selectors now target the outer summary directly for the nested disclosure. See the [bounded-response contract](../../architecture/mcp-bounded-response.md) for the full interface.

## Verification

| Check | Result and scope |
| --- | --- |
| First shared build attempt | **FAILED**, `npm run build`, exit 2 during TypeScript checking: four `Window` → `ReadingGuideWindow` test assertions raised TS2352. Vite and CLI build were not reached. The original log and result remain retained. |
| Shared build, second attempt | **VERIFIED**, `npm run build`, exit 0 after changing only the four test assertions to `window as unknown as ReadingGuideWindow`. TypeScript checking and production Web/CLI builds completed. |
| Focused Chromium reading-guide flow | **VERIFIED**, 1/1, exit 0, one worker, zero retries; 7.6 seconds for the test and 10.4 seconds for the runner. Only `tests/browser/mcp-reading-guide.spec.ts` ran. |
| Independent source review | No blocking defect reported in the component, scoped CSS, five-language text and summary-locator changes. This is static review, not runtime acceptance. |
| Firefox/WebKit, real MCP clients, native clipboard permissions and manual assistive-technology review | **NOT VERIFIED**, not run for this increment. |

The passing flow checks all five UI languages, default-collapsed disclosure and keyboard opening/closing, full request-text selection, a 390px viewport with no page horizontal overflow, and two exact, parseable read-only JSON-RPC examples. Opening and reading the guide adds no observed network request, clipboard write, picker call or file chooser. Project IndexedDB snapshots compare equal before and after reading. The original configuration, selected project and default permissions remain unchanged, and the original configuration-copy button succeeds against an instrumented clipboard stub.

The browser run reused the existing production preview on port 4367 without rebuilding. Before the run, its 1,486,746 response bytes matched `dist/index.html` exactly, SHA-256 `de1c88b88df8183834b3b92013237a5243387ed6eee256abdb9ff3fb8e2329af`. The fourteen tracked source, test and build files have identical before/after hashes. The expiration-clock flow ran separately against the same build; the two results are not a combined suite execution.

Evidence directory: `docs/release/evidence/ultimate-stage8/mcp-reading-guide-20261207/`.

- Failed build: [result](../evidence/ultimate-stage8/mcp-reading-guide-20261207/integrated-build-result.json), [log](../evidence/ultimate-stage8/mcp-reading-guide-20261207/integrated-build.txt) and [type-only correction](../evidence/ultimate-stage8/mcp-reading-guide-20261207/type-correction.json).
- Passing shared build: [second result](../evidence/ultimate-stage8/mcp-reading-guide-20261207/integrated-build-result-run-2.json) and [log](../evidence/ultimate-stage8/mcp-reading-guide-20261207/integrated-build-run-2.txt).
- Browser command and outcome: [execution record](../evidence/ultimate-stage8/mcp-reading-guide-20261207/browser-execution-run-1.json), [log](../evidence/ultimate-stage8/mcp-reading-guide-20261207/browser-run-1.txt) and [scope summary](../evidence/ultimate-stage8/mcp-reading-guide-20261207/validation-summary.json).
- Source and preview identity: [preview verification](../evidence/ultimate-stage8/mcp-reading-guide-20261207/preview-verification.json), [before](../evidence/ultimate-stage8/mcp-reading-guide-20261207/browser-source-before.json) and [after](../evidence/ultimate-stage8/mcp-reading-guide-20261207/browser-source-after.json).

## Remaining limits

The clipboard and picker APIs are instrumented stubs; the passing result does not establish operating-system clipboard behavior, native chooser behavior or permission handling. The request examples are parsed and compared in the UI test; no real MCP client/server call is performed. This guide does not establish a live connection, actual model tool use, external-client index reconstruction or cross-AI continuation. Firefox/WebKit, the full regression suite and manual assistive-technology review were not run. The WorkBuddy local-file-access P1, historical suite failures and complete Stage 8/9 acceptance remain open.
