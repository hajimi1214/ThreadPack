# Stage 8 project memory timeline — 2026-12-07

Status: **VERIFIED for the scoped read-only flow**. Stage 8 and the complete product mission remain **IN PROGRESS**.

## Product change

The memory panel now offers a default-collapsed **Project memory timeline**. It aggregates status history from the current project's current facts and terminal history, orders valid event times descending, and displays at most 50 events per page. Equal times use fact identity and history index as stable tie-breaks. Invalid times appear last with an unavailable-time label. A fact without recorded history uses its existing initial-state fallback.

Each entry shows the fact's current title and category, the resulting recorded status, localized time and the existing per-event authentication result. Missing or unauthenticated signatures are explicitly untrusted. Date-derived expiration is labeled as a projection. Recorded status, imported confirmed text and local authentication do not independently establish the truth of a claim. This is a view of available status history, not complete historical text reconstruction or a complete audit log.

**View fact** clears text, category, lifecycle, task and conflict-queue filters, then scrolls to and focuses the corresponding fact card after rendering. Existing projection refreshes update the timeline. Project-keyed remounting resets disclosure and paging state. Five languages, keyboard controls and narrow layouts are supported. No storage, signing, trust or lifecycle write path changes.

## Focused verification

| Check | Result |
| --- | --- |
| TypeScript and production Web/CLI build | **VERIFIED**, `npm run build`, exit 0. Production UI source did not change during subsequent fixture repairs. |
| Final TypeScript check | **VERIFIED**, `npm run check`, exit 0. |
| Single Chromium integrated timeline flow | **VERIFIED**, 1/1, exit 0, 13.44 seconds total. |
| Independent scoped code review | No blocking issue found in Panel, CSS, five locales and the browser spec. |
| Firefox/WebKit, full browser and Node/MCP reruns | **NOT VERIFIED**, not run for this increment. |

The browser flow restores a synthetic backup through the production UI and uses real IndexedDB. It covers 60 events across 50/10 pages; stable tied and invalid dates; an unauthenticated imported confirmed state and untrusted signature metadata; explicit projection labeling; filter clearing and card focus; unchanged persisted memory bytes; five languages and a 390px viewport; refresh after a real local signed action; and project isolation/reset.

The expiration projection assertion uses a deliberately modified **returned read-only fixture snapshot** after the real backup import. Direct object-store reads bypass that fixture and compare stored memory bytes. This verifies the display boundary; it does **not** verify real-time automatic expiry, long-running timers or crash recovery.

## Retained failed attempts and source boundary

Three earlier executions remain **FAILED**, each 0/1: the first clock intervention triggered the existing persistent expiration path before the projection assertion; the second used an English dialog name after changing language; the third removed the read-only snapshot fixture before the asynchronous reread completed. No production implementation was changed to accommodate those assertions. Original logs and JSON reports for all three attempts are retained alongside the final result.

Evidence directory: `docs/release/evidence/ultimate-stage8/continuation-20261207/`. `timeline-source.json` records the eight canonical source blobs, exact commands, final outcomes and fixture limits. `timeline-SHA256SUMS.txt` covers this increment's evidence, including failed attempts. Earlier failed/partial full-suite outcomes, WorkBuddy's local-file P1 boundary, real-client handoff, manual accessibility and complete Stage 8/9 acceptance remain open.

## Subsequent expiration-clock implementation

The later [read-only expiration-clock follow-up](ultimate-stage8-memory-expiry-clock.md) adds deadline-driven projection refresh and generated-context invalidation. Its separate Chromium flow passed 1/1, exit 0, with a controlled browser clock crossing actual saved expiry values in real IndexedDB. It covers timer refresh, dispatched-focus recovery, context invalidation and draft preservation; visibility-change recovery, project-switch/unmount cleanup and native background timing were not exercised. Its implementation and evidence remain separate from the timeline fixture test. This addition does not change the fixture-only boundary or the failed attempts recorded above, and neither result establishes complete Stage 8/9 acceptance.
