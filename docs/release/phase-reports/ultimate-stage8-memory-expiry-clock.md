# Stage 8 read-only memory expiration clock — 2026-12-07

Status: **VERIFIED for the single scoped Chromium flow with a controlled browser clock and real IndexedDB**. Stage 8/9 remain **IN PROGRESS**.

## Problem and behavior

The memory panel previously memoized its projection by facts and project ID. Keeping the panel open across a saved `expiresAt` deadline did not itself recompute card status, timeline or an already displayed context. Generating context again used the current time; existing copy, download and context-package checks already reject a stale projection. This increment addresses idle display staleness; it does not establish an export bypass.

The panel now supplies an observed wall-clock time to the existing projection. A single timeout targets the earliest future expiration among stored nonterminal facts. Each wake schedules the next future deadline; due records are excluded so they cannot cause an immediate timer loop. The timeout delay is bounded to `1–2147483647` milliseconds. Window focus and returning to a visible document also reobserve the time. Fact changes, project switches and unmounting clean up the timer and listeners; inactive callbacks cannot update an old panel.

Only a changed projection state key clears an incompatible generated context. A focus wake with unchanged projected state preserves it. The timer does not load or write project storage, sign lifecycle events, call the parent change callback or reset an editing draft. Existing terminal records remain terminal. Date-derived expiration keeps the existing **Projected from the expiration date** and unauthenticated-event disclosure; it is not a newly persisted or signed expiration. Later explicit store operations retain the existing materialization path.

The clock uses `Date.now()` consistently with existing projection actions. It introduces no monotonic-clock or system-clock-rollback guarantee.

## Verification

| Check | Result and scope |
| --- | --- |
| Old-preview baseline reproduction | **FAILED as expected**, 0/1, exit 1. After virtual time crossed the actual saved expiry, the original preview still displayed the timer fact as `confirmed` during the five-second assertion window. This establishes the idle-display gap; later assertions were not reached. |
| First shared build attempt | **FAILED**, `npm run build`, exit 2 during TypeScript checking in the MCP reading-guide test: four `Window` → `ReadingGuideWindow` assertions raised TS2352. Vite and CLI build were not reached. This failure remains retained. |
| Shared build, second attempt | **VERIFIED**, `npm run build`, exit 0 after correcting only the four test assertions with an explicit `unknown` bridge. TypeScript checking and production Web/CLI builds completed. |
| Focused Chromium real-IndexedDB final clock flow | **VERIFIED**, 1/1, exit 0, one worker, zero retries; 7.0 seconds for the test and 9.1 seconds for the runner. Only `tests/browser/memory-expiry-clock.spec.ts` ran. |
| Independent source review | No blocking defect reported in the timeout, event cleanup, projection invalidation or retained export checks. This is static review, not runtime acceptance. |
| Visibility-change recovery, project-switch/unmount cleanup, clock rollback, native background throttling, long-duration timers, other browser engines and operating systems | **NOT VERIFIED** at runtime. Cleanup was reviewed in source. |

The final flow restores a synthetic backup through the production UI into real IndexedDB, sets up local project trust, and reads the actually saved expiration values. It advances an installed browser clock across the first saved deadline while the panel stays open. The card and timeline show date-derived expiration; an incompatible generated context disappears; regenerating active context excludes the expired fact. A separate system-time jump followed by a dispatched focus event refreshes the second fact. Ordinary focus events with no state change preserve valid output. The unsaved topic and statement, current input focus and rejected terminal record are preserved.

All object-store record snapshots in the project database compare equal at the checked points, including stored memory and trust state. This supports the no-modification claim for the exercised flow; equality alone cannot prove an absence of reads. The conclusion that the new clock does not read storage comes from production-source review. This final test uses saved deadlines and a controlled browser clock, rather than modifying returned read-only snapshots. It does not simulate native background scheduling or dispatch `visibilitychange`.

The run reused the production preview on port 4367 without rebuilding. Before and after, its response matched `dist/index.html`: 1,486,746 bytes, SHA-256 `de1c88b88df8183834b3b92013237a5243387ed6eee256abdb9ff3fb8e2329af`. The panel, spec, Web output and CLI output have identical before/after hashes. The MCP reading-guide flow ran separately against the same build; this is not a combined or full-suite result.

Evidence directory: `docs/release/evidence/ultimate-stage8/memory-expiry-clock-20261207/`.

- Old-preview baseline: [execution record](../evidence/ultimate-stage8/memory-expiry-clock-20261207/baseline-execution.json) and [failed assertion log](../evidence/ultimate-stage8/memory-expiry-clock-20261207/baseline-old-preview.txt).
- Final command, scope and outcome: [execution record](../evidence/ultimate-stage8/memory-expiry-clock-20261207/final-execution.json) and [passing log](../evidence/ultimate-stage8/memory-expiry-clock-20261207/final-chromium.txt).
- Source, build and served-preview identity: [before](../evidence/ultimate-stage8/memory-expiry-clock-20261207/final-source-before.json) and [after](../evidence/ultimate-stage8/memory-expiry-clock-20261207/final-source-after.json).
- Shared build history and test-type correction: [reading-guide report](ultimate-stage8-mcp-reading-guide.md#verification).

The baseline command and exit code are retained in `baseline-execution.json`; `baseline-old-preview.txt` contains the original failed assertion. Baseline reproduction is separate from final-source acceptance and does not pass the unreached storage, focus or draft assertions.

## Historical and product boundaries

The earlier [timeline report](ultimate-stage8-memory-timeline.md) used a modified returned read-only fixture to inspect projection labels. Its result and three failed attempts remain unchanged; they do not establish timer behavior. This follow-up requires separate evidence from actual saved expiry values.

This change does not establish durable expiration signing, crash recovery, browser background scheduling policy or complete product acceptance. Visibility-change recovery, project-switch/unmount cleanup and clock rollback have no runtime result in this increment; source review is not a substitute for those executions. Firefox/WebKit and the full regression suite were not run. Historical suite failures, manual accessibility, real-client exchange and WorkBuddy's local-file-access P1 remain open.

## Visibility-change recovery follow-up — 2026-12-08

The existing `visibilitychange` listener now has one focused runtime regression. With the production preview, real IndexedDB state and controlled clock, the test crosses a second saved expiry while the document is hidden and confirms the confirmed projection and old context remain until visibility returns. Dispatching `visibilitychange` after restoring visible state recomputes the projection, expires the fact and invalidates the stale context. The unsaved draft, input focus and stored object-store snapshots remain unchanged across both checkpoints.

`THREADPACK_BROWSER=chromium npx playwright test tests/browser/memory-expiry-clock.spec.ts --workers=1` passed **1/1** with zero retries; Playwright's web build and TypeScript check also passed, and `git diff --check` passed. The visibility state was simulated by overriding `document.visibilityState` and dispatching a synthetic event. This verifies the application handler, not operating-system background suspension or native browser throttling. Project-switch/unmount runtime cleanup, clock rollback, Firefox/WebKit and full-suite behavior remain unverified. Stage 8 remains **IN PROGRESS**.
