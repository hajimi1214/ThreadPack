# Stage 2 follow-up: bounded retry for concurrent fact expiration

Date: 2026-12-03

Repository: `hajimi1214/ThreadPack`

Candidate branch: `release-candidate/third-round-stage5-baseline`

Implementation and evidence commit: `da2483d50fbfe9bc704e27711321a5626c789852`

## Conclusion

**Stage 2 remains CONDITIONAL PASS.**

Trusted expiration previously retried one stale fact or trust-chain snapshot. A second concurrent change could surface an error even though atomicity was preserved. This follow-up allows four retries after the initial attempt, rereading the fact between attempts. A fact another reader has already terminalized is treated as complete; no retry can publish an unsigned or duplicate terminal event because the fact mutation, signed event and trust head remain in one IndexedDB transaction.

The remaining bound is deliberate: after five stale attempts (one initial attempt plus four retries), the fact is left unchanged for a later read while the current project read continues. Sustained contention beyond that bound is **NOT VERIFIED** and remains P2. Semantic paraphrases are still outside exact normalized duplicate detection. Linux browser E2E and the previously recorded Firefox/WebKit full-suite capability skips are also **NOT VERIFIED**.

## 2026-12-15 exhaustion follow-up

The bounded retry boundary now fails closed without failing the enclosing project-memory read. When all five attempts observe a stale fact snapshot, that fact is deferred for a later read; the read continues with the remaining records and the projection may still display the due fact as `expired` without changing its stored lifecycle state. Once contention is removed, the next read retries the fact and commits exactly one signed expiration transition. No unsigned or duplicate lifecycle event is published.

The new Chromium regression `expiration contention exhaustion does not fail the project read` injects a stale `updatedAt` into every read for one due fact, verifies the project dialog has no memory-load error and the retry bound is reached, then removes the injection and verifies the later read persists `expired` with one confirmation-revocation event. This is focused browser evidence only; it does not change the broader Stage 2 **CONDITIONAL PASS** result or verify sustained real-world multi-tab contention beyond the bounded retry policy.

Current-source verification for this follow-up: `npm run check` passed; the focused lifecycle and project-memory Node tests passed 30/30; the three Chromium expiration regressions (two stale snapshots, bounded exhaustion, and concurrent readers) passed 3/3 with one worker; and `npm run build` passed for the Web and CLI bundles. The full `npm test` run is not a pass in this environment: three Windows MCP registry/processing cases failed. A focused rerun passed two of those cases and reproduced one unrelated registry/processing failure, so the full-suite result remains **NOT VERIFIED** for this follow-up.

The implementation and focused regression are committed in `68cefc7` on the candidate branch. The later documentation-only commit records this reference without changing the source result.

## Changes

- `src/projects/store.ts` defines a fixed four-retry limit for trusted expiration and centralizes recognition of stale fact/trust snapshots. Other errors still fail immediately.
- `tests/browser/project-memory.spec.ts` has a deterministic single-page fault-injection test that makes the initial expiration candidate and its first reload stale, then verifies the next retry commits each due fact once. A separate two-tab test continues to verify concurrent readers.
- The deterministic regression checks the exact signed expiration event referenced by each terminal status-history row and verifies the trust sequence advances exactly once per fact.
- The unfinished Stage 3 restore-resume draft is excluded from this change and preserved locally in `stash@{0}` as `WIP stage3 backup restore resume draft, unverified`.

## Verification

Test data is synthetic. Current-source results:

| Scope | Result |
| --- | --- |
| Windows TypeScript check | **VERIFIED**, `npm run check`, exit code 0. |
| Windows Node/MCP suite | **VERIFIED**, 278 total: 277 passed, 0 failed, 1 POSIX-only ACL test skipped. |
| Windows production Web/CLI build | **VERIFIED**, `npm run build`, exit code 0. |
| Linux TypeScript check | **VERIFIED**, Node.js 22.16.0 Debian Bookworm container, exit code 0. |
| Linux Node/MCP suite | **VERIFIED**, 278 total: 277 passed, 0 failed, 1 Windows-only ACL test skipped. |
| Linux production Web/CLI build | **VERIFIED**, exit code 0. |
| Chromium stale-retry and two-tab regressions | **VERIFIED**, 2/2. |
| Firefox stale-retry and two-tab regressions | **VERIFIED**, 2/2. |
| WebKit stale-retry and two-tab regressions | **VERIFIED**, 2/2. |
| Full Chromium project-memory suite | **VERIFIED on rerun**, 43/43. The preceding full run passed 42/43; an unrelated task-card save timed out once and its isolated rerun passed 1/1. Both full-run logs are retained. |
| Linux browser E2E | **NOT VERIFIED**; no Linux Playwright browser is installed in the current environment. |
| Full Firefox/WebKit project-memory suites | **NOT RUN** in this follow-up; earlier full-suite capability skips remain recorded. |

The Linux checks ran in an isolated container over a read-only source mount with an ephemeral working copy; the original Windows workspace and `main` were not altered. No browser was installed or claimed for that Linux run.

## Evidence

Logs and byte-level SHA-256 values are stored in `docs/release/evidence/ultimate-stage2/lifecycle-expiration-retries/`. The initial Chromium full-suite attempt and its clean rerun are both retained so the transient failure remains visible.

## Scope and remaining stage limitations

This follow-up changes only trusted expiration retry behavior. It does not establish real-world identity, semantic duplicate detection, physical multi-device recovery or real external AI-client exchange. The broader Stage 2 result remains **CONDITIONAL PASS** due to the unverified browser/platform cases and the bounded retry limit above.
