# Stage 8 backup restore failure feedback — 2026-12-09

Status: **IMPLEMENTED; browser recovery behavior NOT VERIFIED.** Stage 8 remains **IN PROGRESS** and product acceptance remains **INCOMPLETE**.

## Change

The restore failure path preserves the selected backup and the existing resumable prefix state, reports a localized actionable message that existing projects were not replaced and the file can be retried, and exposes the caught technical cause in a disclosure. English, Simplified Chinese, Japanese, French and Spanish are covered. A focused browser scenario was added to inject a deterministic mid-restore storage error, check the existing source project remains available, inspect localized failure details, and retry the same backup.

## Verification

- `git diff --check`: **PASSED**.
- Browser scenario: **NOT VERIFIED**. The configured Playwright run was reported to time out waiting for its `webServer` before entering the test. In one bounded manual-preview attempt, the browser reached the test body but timed out while obtaining the source backup download (`download.path: canceled`) before the injected failure path. No assertion for the new failure/retry behavior passed. Per the continuation instruction, no further browser retry or test-fixture changes were made.
- Production build was not rerun for this documentation/test-only increment; the UI and locale implementation were already present in the candidate source before this change.

This report does not claim that storage fault recovery, source-project preservation under a write fault, or retry success has been browser-verified. The targeted scenario requires a stable Playwright preview/download flow before it can verify those behaviors.

## Additional scoped evidence — 2026-12-09

A focused Node run of `node --import tsx --test --test-concurrency=1 tests/project-memory.test.ts` passed **27/27**. This suite covers backup preflight and project-memory logic but does not exercise IndexedDB restore transactions. The existing browser test at `tests/browser/project-memory.spec.ts:2835` contains checkpoint-transaction abort/rollback assertions and same-backup retry coverage; it was inspected but **not run** in this continuation. Thus this Node result does not verify the injected browser scenario added above or transaction rollback at runtime.
