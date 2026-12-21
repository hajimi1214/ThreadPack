# Stage 2 follow-up: bounded retry for concurrent fact expiration

Date: 2026-12-03

Repository: `hajimi1214/ThreadPack`

Candidate branch: `release-candidate/third-round-stage5-baseline`

Implementation and evidence commit: `da2483d50fbfe9bc704e27711321a5626c789852`

## Conclusion

**Stage 2 remains CONDITIONAL PASS.**

Trusted expiration previously retried one stale fact or trust-chain snapshot. A second concurrent change could surface an error even though atomicity was preserved. This follow-up allows four retries after the initial attempt, rereading the fact between attempts. A fact another reader has already terminalized is treated as complete; no retry can publish an unsigned or duplicate terminal event because the fact mutation, signed event and trust head remain in one IndexedDB transaction.

The remaining bound is deliberate: after five stale attempts (one initial attempt plus four retries), that due fact is left unchanged for a later read while the current read continues processing other due facts. Sustained contention for the same fact beyond that bound remains **NOT VERIFIED** and remains P2. Semantic paraphrases are still outside exact normalized duplicate detection. Linux browser E2E and the previously recorded Firefox/WebKit full-suite capability skips are also **NOT VERIFIED**.

## Changes

- `src/projects/store.ts` defines a fixed four-retry limit for trusted expiration and centralizes recognition of stale fact/trust snapshots. Other errors still fail immediately.
- `tests/browser/project-memory.spec.ts` has a deterministic single-page fault-injection test that makes the initial expiration candidate and its first reload stale, then verifies the next retry commits each due fact once. A separate two-tab test continues to verify concurrent readers.
- The current follow-up isolates repeated stale snapshots for one due fact after the retry cap instead of aborting the entire memory read; a neighboring due fact can still expire in the same read.
- A Chromium regression injects persistent stale reads for one fact, verifies the memory panel does not fail, and verifies another due fact still reaches its terminal state.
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
| Current-source Chromium stale-retry exhaustion isolation | **VERIFIED**, 1/1; repeated stale reads for one fact do not prevent a neighboring due fact from expiring. |
| Full Chromium project-memory suite | **VERIFIED on rerun**, 43/43. The preceding full run passed 42/43; an unrelated task-card save timed out once and its isolated rerun passed 1/1. Both full-run logs are retained. |
| Linux browser E2E | **NOT VERIFIED**; no Linux Playwright browser is installed in the current environment. |
| Full Firefox/WebKit project-memory suites | **NOT RUN** in this follow-up; earlier full-suite capability skips remain recorded. |

The Linux checks ran in an isolated container over a read-only source mount with an ephemeral working copy; the original Windows workspace and `main` were not altered. No browser was installed or claimed for that Linux run.

## Evidence

Logs and byte-level SHA-256 values are stored in `docs/release/evidence/ultimate-stage2/lifecycle-expiration-retries/`. The initial Chromium full-suite attempt and its clean rerun are both retained so the transient failure remains visible.

## Scope and remaining stage limitations

This follow-up changes only trusted expiration retry behavior. It does not establish real-world identity, semantic duplicate detection, physical multi-device recovery or real external AI-client exchange. The broader Stage 2 result remains **CONDITIONAL PASS** due to the unverified browser/platform cases and the bounded retry limit above.

## Exponential jitter backoff follow-up

The current source adds an equal-jitter exponential delay only after a stale trusted-transition error when another retry remains. The four retry ceilings are 25 ms, 50 ms, 100 ms and 100 ms, bounded by a 100 ms cap. The delay helper accepts an injected random source for deterministic timing checks. The existing four retries, signed status-transition transaction and immediate propagation of non-stale errors are unchanged.

If all four retries still encounter stale state, the current read continues without committing that due fact; a later lazy-expiration read may retry it. Sustained contention beyond the retry cap therefore remains **OPEN / NOT VERIFIED**.

Current Windows validation: `npm run check` passed; Playwright Web build/preview startup passed; focused Chromium expiration regressions passed 3/3 (stale snapshots, retry-cap isolation, and concurrent readers). These integration checks exercise the retry path but do not independently assert each jitter-delay value. Full unit/browser suites and Firefox/WebKit were not rerun for this follow-up.

## Local-calendar expiry input follow-up

The optional expiry field now uses the user local calendar date consistently for its minimum date and when a fact is corrected. The selected local date maps to midnight at the start of the next local day minus 1 ms using local calendar arithmetic, including its last millisecond. The five localized labels clarify the local-date behavior.

Current Windows validation: `npm run check` passed and focused Chromium expiration checks passed 2/2, including an `America/Los_Angeles` case at 11:30 p.m. local time that verifies local today remains selectable, the saved timestamp remains on the selected local date through 23:59:59.999, and correction preserves that date. A later Los Angeles DST follow-up passes the browser date-input check 1/1 for both spring-forward and fall-back dates, storing each through local 23:59:59.999 across 23-hour and 25-hour days; the reminder-window unit regression passes 1/1 with `TZ=America/Los_Angeles`. The focused Playwright server used the current dev bundle. Full unit/browser suites and Firefox/WebKit were not rerun for this follow-up.
