# Stage 8 memory source picker pagination — 2026-12-08

Status: **IMPLEMENTED; scoped verification PASSED**. Stage 8 remains **IN PROGRESS** and overall product acceptance remains **INCOMPLETE**.

## Behavior

The memory evidence form and generated-context source filter each show an independent search and paged list of saved conversation titles. Search trims the query, applies Unicode NFKC normalization and locale-aware lowercasing to query and title, then matches by substring. Results are shown 30 at a time; searches return to page one and page state clamps when the result count shrinks. A selected conversation remains available as a fallback option while it is outside the current page or does not match the search.

The picker only limits rendered options. Both instances continue to receive the complete `sessionChoices` collection. Context generation still receives the complete `sessionStates`, and context-package export still receives the complete `sessionChoices`. No IndexedDB query, storage format or public API changed. Labels are provided in English, Simplified Chinese, Japanese, French and Spanish.

## Source identity and verification

Validation was run against the working tree above base commit `2650cb6bbf1eae01d70c8db54c93f0fd26cca0b8` on `release-candidate/stage8-continuation-2026-12-07`; the implementation was uncommitted during the run. The selected source file sizes and SHA-256 hashes are recorded in [`checkpoint.json`](../evidence/ultimate-stage8/memory-source-picker-pagination-20261208/checkpoint.json).

Implementation commit: **`8a3f31b510e665c405d0c8b9c7c475b5c13fb7ae`**. evidence-record correction commit: **`5ee718e913aa93aed5670339e97b99f7425171aa`**. Both are pushed to `release-candidate/stage8-continuation-2026-12-07`.

| Check | Result and boundary |
| --- | --- |
| TypeScript | **PASSED**, `npm run check`, exit 0. |
| Focused browser flow | **PASSED 1/1**, Chromium, one worker, zero retries. The single new flow covers both controls' independent 30-item/four-page navigation, retained off-page selections through search and paging, project-switch reset, and generation of context containing the oldest saved historical citation. The Playwright web server command also ran `npm run build:web` to create its preview. The combined Web/CLI `npm run build` was not run. |
| First focused browser attempt | **FAILED 0/1**. The test helper expected only visible options and omitted the intentionally retained selected fallback on the last page. The helper was corrected to count the fallback, and the same focused flow then passed. A concise runner excerpt is retained; it is not the complete process output. |
| Independent code review | No blocking findings. Review confirmed the picker receives the complete choice set, keeps the two component states independent, and leaves context and export inputs complete. The wrapper layout review was addressed with explicit styles for the memory form, context filter bar and narrow viewport. |
| Not verified | Page clamping after an actual data-count reduction was not separately exercised. Firefox, WebKit, full browser suites, combined Web/CLI build, manual assistive-technology review and real-client behavior were not verified for this increment. |

The focused flow checks that generated context still includes `Saved pagination conversation 000`, its `v1 / pagination-message` citation and the historical marker. This is a synthetic restored backup fixture, not a real-user corpus or external-client test. Pagination remains in-memory over already-loaded data; it does not reduce IndexedDB reads or memory use.

Evidence: [`checkpoint.json`](../evidence/ultimate-stage8/memory-source-picker-pagination-20261208/checkpoint.json), [`verification-summary.txt`](../evidence/ultimate-stage8/memory-source-picker-pagination-20261208/verification-summary.txt), [initial failure excerpt](../evidence/ultimate-stage8/memory-source-picker-pagination-20261208/browser-run-initial-failure.stdout.txt), [final run excerpt](../evidence/ultimate-stage8/memory-source-picker-pagination-20261208/browser-run-final.stdout.txt) and [TypeScript output](../evidence/ultimate-stage8/memory-source-picker-pagination-20261208/typescript-check.stdout.txt). Earlier failures and unrelated untracked evidence are preserved. No complete Stage 8, Stage 9 or product acceptance is claimed.

## Follow-up: storage-backed lazy session choices — 2026-12-08

This follow-up replaces the earlier in-memory picker implementation described above. `ProjectMemoryPanel` no longer receives a 100-session page from `ProjectLibrary` or loads all session states at startup. Both memory-evidence and context-source pickers request at most 30 lightweight choices from `listProjectSessionChoices`; they keep their own search/page state, debounce title searches, preserve selected off-page choices, and reject stale responses by scope. The store reads only the `sessions` object store and does not open revisions. Title substring matching and exact totals still scan lightweight session metadata, so storage work is O(N); this reduces retained/rendered choice state and avoids loading conversation bodies, but does not claim indexed substring-search performance. Context generation, stale-evidence checks and ZIP export load only referenced session states. ZIP export verifies titles and versions against the context-generation snapshot before using generated output.

| Check | Result and boundary |
| --- | --- |
| `npm run check` | **PASSED**, exit 0, after correcting readonly state typing and two test-source diagnostics. The first check failed with five TypeScript diagnostics; those were fixed before the successful run. |
| Focused browser flow | **PASSED 1/1** in Chromium: `tests/browser/project-session-pagination.spec.ts -g "memory source selectors paginate independently and retain full historical context"`. Playwright's preview command also ran `npm run build:web`. The synthetic 105-session fixture verifies the 30-item limit, title search, page clamping, off-page selection behavior, project isolation, sessions-only transactions, independent picker state and historical v1 context-package citation. |
| Initial focused attempt | **FAILED 0/1** because the test expected the clamped last page's oldest selected conversation in the off-page list, even though it was present in the visible page. The assertion now verifies it is in `choices` and absent from duplicate `selected`; the rerun passed. This failure is retained as a test expectation correction, not a product defect. |
| `git diff --check` | **PASSED** with no whitespace errors. |
| Independent code review | **NO BLOCKERS**. Review confirmed project scoping, sessions-only transactions, page clamping, selected-item de-duplication, stale-response protection and referenced-session-only context/export reads. It flagged that a temporary selector read failure cleared the parsed session version for a filter menu; the callback now preserves its last successful choice on read error. |
| Not verified | Firefox/WebKit, broader project-memory suites, manual assistive technology, real client behavior, and a newly packaged candidate containing this change. No claim is made that the complete stage or product passes. |

The earlier report's statement that pagination leaves all sessions loaded is historical and is superseded by this implementation. Stage 8 remains **IN PROGRESS**, and overall acceptance remains **INCOMPLETE**.


## Post-review correction — 2026-12-08

The independent review suggestion was applied so a transient session-choice read error does not clear the context filter's last successfully resolved session version. `npm run check` passed again, and the same focused Chromium flow passed 1/1 again after the correction. The follow-up now injects one real `IDBIndex.openCursor` failure on the context picker, verifies the v2 filter selection and v1/v2 options remain, then clears the query and verifies recovery. Its first test attempt used a nonexistent CSS wrapper; the corrected picker-relative locator passed. The fix is committed separately after the initial lazy-loading commit; no new candidate package was built.
