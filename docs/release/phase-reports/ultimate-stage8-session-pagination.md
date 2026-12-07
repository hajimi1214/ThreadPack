# Stage 8 saved-conversation pagination — 2026-12-07

Status: **IMPLEMENTED; scoped production build VERIFIED; targeted Chromium runtime VERIFIED 1/1**. Stage 8 remains **IN PROGRESS** and [product acceptance](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Problem and behavior

The saved-conversation query previously returned at most 100 matching summaries without a way to reach later matches in the project library. This increment adds explicit 100-row pages while retaining the complete match count and existing title/source/platform and historical-content search semantics. It bounds the returned list and rendered rows; it does **not** make exact-count or full-text search an indexed constant-time operation.

Implementation sources: [store](../../../src/projects/store.ts), [project library](../../../src/projects/ProjectLibrary.tsx), [local styles](../../../src/projects/projects.css) and the five locale dictionaries. The [browser specification](../../../tests/browser/project-session-pagination.spec.ts) has its own execution boundary below. Chinese and English usage are documented in the [review guide](../../usage/project-memory-review.md) and [English guide](../../usage/project-memory-review.en.md).

### Store contract

`PROJECT_SESSION_PAGE_SIZE` is fixed at 100. The internal API is:

```ts
listProjectSessions(projectId: string, query = '', page = 0):
  Promise<{ sessions: ProjectSessionSummary[]; total: number }>
```

Existing two-argument calls still request page zero. `page` must be a nonnegative safe integer no greater than `Math.floor(Number.MAX_SAFE_INTEGER / 100)`, so multiplying by the page size stays safe. Project and query types/lengths retain explicit validation: strings, at most 200 and 1,000 characters respectively. Invalid inputs are refused before opening the read transaction.

The store keeps the existing descending `projectUpdatedAt` cursor. It counts all matching sessions and collects only the requested offset's next 100 summaries. A title/source/platform match does not need history-content scanning; otherwise the existing history cursor checks saved revision content. It continues scanning to produce the exact `total`, even after filling the requested page. It does not create a search index, change storage schema or write project records. Requesting a page beyond the available matches returns an empty page with the actual total; the UI separately clamps and reloads it.

### UI state and failure handling

- Successful reads show the full result count, current row range and page number. Previous/Next controls use native buttons and localized labels in English, Simplified Chinese, Japanese, French and Spanish. The pagination layout can wrap on narrow screens.
- The requested page and its loaded result are separate. Read identity includes project, query, page, reload and read version. A new request hides obsolete rows/counts, marks the list busy and displays loading status; it does not present an old page as the new result. Changing project or search returns to the first page, and returning to an earlier query initiates a fresh read.
- A failed read has a localized alert and retry action, without exposing raw storage-error text or claiming an empty project. Next is unavailable until a valid result exists. When not performing another busy operation, a later page can still go back one page after a failed read. This latter boundary is source-reviewed unless explicitly covered by the runtime evidence.
- If a reload finds the requested page beyond the new last page, the UI moves to the last valid page and reads it again. This does not delete records or alter trust/history.
- History results are scoped to the same read identity and selected conversation. Page/query/project changes clear the displayed history and pending revision-restore confirmation; a late old result cannot restore those controls. Confirmation is bound to project/session/page/query scope and checked again before the existing restore action runs.

The [memory panel](../../../src/projects/ProjectMemoryPanel.tsx) is unchanged. Its independent full `listProjectSessionStates(projectId)` read still feeds session choices, source-version awareness and generated memory context; its full index is not replaced by the current 100-row navigation page.

## Source, build and review evidence

The build ran with base HEAD `28963804f5f1920fa64f2fb523ba7d98a1428937` on `release-candidate/stage8-continuation-2026-12-07`. The pagination implementation and new spec were uncommitted, so that HEAD is **not** their implementation SHA. Raw before/after hashes identify the actual tested bytes. The selected input list is explicit, not an exhaustive dependency inventory.

| Check | Result and scope |
| --- | --- |
| Shared TypeScript and production Web/CLI build | **VERIFIED**, one `npm run build`, exit 0, wall time **32.133016 seconds**. All 15 selected source/test/build-input hashes match before and after. No product unit/MCP/browser suite was run by this build. |
| Served production preview | **VERIFIED for artifact identity only**: port 4367 returns the exact local `dist/index.html`, **1,513,920 bytes**, SHA-256 `f980b1f7be49f9a316389b880d970707c664e43ee2e38f9c06852a463f3c6c98`. This is not UI runtime acceptance. |
| Independent source review | No blocker reported in the final eight production files. Review covers store validation/counts, scoped session/history results, restore target guards, clamping, retry/back navigation and five-language UI. It is static review, not a browser result or review of the new test file. |
| New Chromium pagination spec | **VERIFIED, 1/1**, one Chromium worker, zero retries, one integrated spec against the reused production preview; test **23.643 seconds**, Playwright runner **28.261304 seconds**, exit 0. All six recorded steps completed. No build ran during this browser execution. |
| Complete product suites, Firefox/WebKit, Linux, installation, real clients and manual assistive technology | **NOT VERIFIED for this increment**. Historical failed and incomplete runs retain their original status. |

Evidence directory: `docs/release/evidence/ultimate-stage8/session-pagination-20261207/`.

- Build [execution](../evidence/ultimate-stage8/session-pagination-20261207/integrated-build-execution-run-1.json), [stdout](../evidence/ultimate-stage8/session-pagination-20261207/integrated-build-run-1.stdout.txt), [before](../evidence/ultimate-stage8/session-pagination-20261207/build-source-before-run-1.json) and [after](../evidence/ultimate-stage8/session-pagination-20261207/build-source-after-run-1.json).
- [Preview identity](../evidence/ultimate-stage8/session-pagination-20261207/production-preview-identity.json) and [independent static review](../evidence/ultimate-stage8/session-pagination-20261207/independent-source-review.json).
- Browser [summary](../evidence/ultimate-stage8/session-pagination-20261207/browser-summary-run-1.json), [execution record](../evidence/ultimate-stage8/session-pagination-20261207/browser-execution-run-1.json), [Playwright results](../evidence/ultimate-stage8/session-pagination-20261207/browser-results-run-1.json), [stdout](../evidence/ultimate-stage8/session-pagination-20261207/browser-run-1.stdout.txt) and [stderr](../evidence/ultimate-stage8/session-pagination-20261207/browser-run-1.stderr.txt). All recorded file hashes and the served preview remained stable.
- The separate [preflight note](../evidence/ultimate-stage8/session-pagination-20261207/browser-preflight-note-run-1.json) and [aborted snapshot](../evidence/ultimate-stage8/session-pagination-20261207/browser-preflight-aborted-run-1.json) preserve a harness-only abort before Playwright started.

Selected frozen identifiers: `store.ts` SHA-256 `7e457ef1a4488103d8aaff178996ff1155089c4e9374d031f0213468b7b49772`; `ProjectLibrary.tsx` `e89ac1419511ae22f52b09bffa9dd0c0cbf5d7ebfbcc7b02faf3ad1106cd1300`; new spec `2eccb95751215f44b87ef0f6cabca9b56f16883924ef73e9abb92694adca7f9f`. Full source/locale/CSS and unchanged memory-consumer hashes are in the build manifests, rather than attributed to the base HEAD.

## Verified Chromium runtime scope

The one Chromium run passed all six reported steps: both pages and history/restore-target clearing; historical-body search reset and obsolete-query isolation; delayed old-project result isolation and an injected read failure followed by a successful retry; five-language keyboard pagination at 390px without horizontal overflow; opening the true saved historical version on the oldest page; and last-page clamping after refresh when the requested page becomes out of range. The test took **23.643 seconds** and the Playwright runner **28.261304 seconds**. The outer evidence wrapper took 31.1435006 seconds; these timings measure different scopes.

The delayed-read harness waits before delivering a genuine successful IndexedDB result whose transaction has already completed. The retry path injects one synthetic `DOMException`; it does not simulate physical storage failure. The separate source review found a previous-page path after a later-page read failure, but this runtime did not exercise that combination.

Object-store snapshots remained equal across the navigation, stale-result/retry, locale and historical-open assertions. The final clamp step has a deliberate fixture mutation: it deletes five synthetic sessions and revisions, then performs the existing project-details save to trigger a real reload. After the deletion, clamping leaves the other project and non-project stores unchanged. This final step is therefore not wholly read-only and does not prove the database was unchanged from its original 105-session fixture. No real user backup, registry, credential or external-client request was involved.

Before the sole browser run, one harness preflight aborted before invoking Playwright because its PowerShell loop variable shadowed the automatic `$input` variable. The recorded snapshot showed no actual source drift. The runner was corrected to use `$expectedInput`, then the single Chromium run completed. The Node stderr contains only the `NO_COLOR`/`FORCE_COLOR` environment warning; the execution exited 0. This preflight abort is not a product/test failure, retry or flaky result.

## Remaining boundaries and change note

Pagination exposes later saved conversations and bounds navigation rows, but full match counts and historical search still scan the matching project data. No query-complexity, large-project latency, peak-memory or sustained-performance target has been accepted by this increment. The memory panel's full session-state index remains unpaged.

This source is later than the fixed `80e2f9874e255fd8390e94973dc1033a00a41493` package. It is **not included in** `release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE/`, and no candidate-package rebuild, installed-package validation or formal release is claimed. The previous packaging report retains its own fixed-source results.

The historical Windows ACL/full-suite failure, prior Firefox/WebKit failed or interrupted suites, manual accessibility, WorkBuddy local-file-access P1, native file reauthorization/cleanup refusal and real cross-AI acceptance remain open. This scoped Chromium result does not erase those boundaries or complete Stage 8/9.
