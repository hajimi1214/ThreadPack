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
