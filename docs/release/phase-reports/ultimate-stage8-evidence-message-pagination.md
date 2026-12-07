# Stage 8 evidence message pagination — 2026-12-08

Status: **IMPLEMENTED; targeted verification PASSED**. Production build and one six-step Chromium flow pass; independent production and test/runner reviews report no remaining blocker. Stage 8 remains **IN PROGRESS** and [product acceptance](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Behavior and user example

The [evidence editor](../../../src/projects/ProjectMemoryPanel.tsx) previously filtered messages and took the first 100 results, leaving later matches unavailable unless already selected. It now pages the complete loaded-message search result in groups of 100. A selected message outside the current page or search remains an extra option, excluded from match totals and ranges. Options show original ordinal, role, raw message ID, evidence version and a short body excerpt.

For a saved historical version containing 105 messages, select that **Evidence version**, check **1–100 of 105 matching messages**, then select **Next** to reach messages 101–105. After selecting one, changing search can hide it from the matches without replacing the selection or quote. **Locate selected message** clears search and opens its original page. Search matches role and body by case-insensitive substring and returns to the first page when changed. Paging reads the selected saved revision, including historical versions. It bounds displayed choices, not the loaded message index or search complexity.

Scope identity includes project, evidence kind, session, version, draft sequence, reload key and form visibility. Render and read guards hide obsolete results and reject late callbacks. New or changed conversation bindings require matching ready message data and an existing message. The existing `primaryEvidenceUnchanged` path still retains unchanged citations; it is evaluated before the new-binding readiness gate. Busy guards apply to the new controls and handlers. Reload retains an explicit historical version and nonempty selected ID. Message-read errors show a localized alert and disable saving a new citation. The existing raw-ID reader, binder, store, trust rules and network behavior are unchanged; this increment adds no public API or storage schema.

The [Chinese](../../usage/project-memory-review.md#分页选择引用消息) and [English](../../usage/project-memory-review.en.md#page-through-cited-messages) guides describe the controls and historical-message example. Production changes are confined to the panel, styles and five locale dictionaries.

## Source and evidence boundary

The starting candidate HEAD is `847398a21be60bd3e731fe717aebfc754a17b0f0` on `release-candidate/stage8-continuation-2026-12-07`. It identifies the pre-increment baseline. The build and browser ran with uncommitted edits, bound to raw file bytes by the [build-before](../evidence/ultimate-stage8/evidence-message-pagination-20261208/build-source-before-run-1.json), [build-after](../evidence/ultimate-stage8/evidence-message-pagination-20261208/build-source-after-run-1.json), [browser-before](../evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-source-before-run-1.json) and [browser-after](../evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-source-after-run-1.json) manifests.

| Input | Bytes | SHA-256 |
| --- | ---: | --- |
| `src/projects/ProjectMemoryPanel.tsx` | 95,242 | `73ac7720cf8b43384fafcb69edf87d2b1b7d1588ef28af964a6aeefdb922c2c7` |
| `src/projects/projects.css` | 37,159 | `ece9c5a587aeecc03dd8940d76a783a829a7ee36ef5e884bdeb6ef4d92ad0a6c` |
| `tests/browser/project-evidence-message-pagination.spec.ts` | 34,170 | `ebe309a5e0a976b9fe02866a1b67d2b9d1bc11c03fc9b047f2ec78205e8c0d69` |

| Check | Current result |
| --- | --- |
| TypeScript and production Web/CLI build | **VERIFIED**, `npm run build` exit 0, 24.1596434 seconds; HEAD and 17 selected input hashes stable. These are selected inputs, not a complete dependency manifest. [Execution](../evidence/ultimate-stage8/evidence-message-pagination-20261208/integrated-build-execution-run-1.json). |
| Independent production review | **No remaining blocker** in seven frozen production files. This checkpoint excludes the then-unfrozen spec and runner. [Review](../evidence/ultimate-stage8/evidence-message-pagination-20261208/independent-production-review.json). |
| Independent test/runner review | **No remaining blocker** in the subsequently frozen single spec, runner and isolated config. [Review](../evidence/ultimate-stage8/evidence-message-pagination-20261208/independent-test-review.json). |
| Targeted Chromium flow | **VERIFIED 1/1**, six steps reached, zero failed/flaky/skipped, one worker and zero retries. Test 10.458 seconds; Playwright report 12.805333 seconds; outer runner 15.594565 seconds. [Summary](../evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-summary-run-1.json), [raw result](../evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-results-run-1.json), [execution](../evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-execution-run-1.json). |
| Full suites, other browsers/OS, manual accessibility, real clients and packaged installation | **NOT VERIFIED for this increment**. |

The [production preview identity](../evidence/ultimate-stage8/evidence-message-pagination-20261208/production-preview-identity.json) matches served port 4367 HTML to local `dist/index.html`: 1,501,727 bytes, SHA-256 `597a37c1ee067453c88e4617b41ee32a85e7d17347772b19d5007a83da7ff6cf`. Browser execution keeps HEAD, all 22 recorded files and the served preview unchanged; its 17 build inputs match the build snapshot. No automatic build or web server is run by the browser command. This verifies artifact identity, not installation.

## Executed runtime scope

The executed command was:

```powershell
npx playwright test project-evidence-message-pagination.spec.ts --config docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-playwright-run-1.config.ts --project=chromium --workers=1 --retries=0 --reporter=list,json --output docs/release/evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-output-run-1
```

One integrated flow uses a synthetic v8 backup with two sessions and three revisions: historical v1 contains 105 identical bodies with unique raw message IDs, while current v2 contains different content. Its six completed steps verify:

1. Exact 100/5 pages, original ordinals/IDs/version and a selected extra option outside match totals.
2. English, Chinese, Japanese, French and Spanish at 390px: search, empty matches, keyboard Next/Locate, retained ID/quote and form/dialog width checks.
3. Version, source and draft loading first frames and late results without obsolete options or ranges.
4. A synthetic missing-revision result, localized error, new-citation save gate and recovery.
5. A separate project-details save window, followed by reload/project-switch isolation and read-only navigation.
6. Actual **Save for review** and retained-citation editing through the production UI, with historical raw-ID binding preserved.

Loading samples cover version/source (3), draft (6), reload (8) and retained edit (3); each records zero stale options, stale ranges or enabled selectors. Navigation windows compare all project-library IndexedDB stores and instrumented record-write calls. The five-language checks do not establish global zero writes: language preferences use localStorage, which was not audited. Observed external and navigation requests are zero in the instrumented window.

One intentional project-details `projects.put` window and two explicit memory-save windows are separate from read-only navigation. The new fact is `origin: user`, `status: needs-review`, with historical v1, original message ID, exact quote/fingerprint and binding `source_matched`; its evidence relationship remains `unverified` with no confirmation event. The retained edit preserves the original binding and creates a different evidence ID; unrelated stores/project remain unchanged. These save windows compare final records and unaffected stores, without claiming exact save write-call or atomic-transaction counts. During delayed retained loading, only enabled Save and preserved citation are checked; the actual edit is saved after releasing the delayed read. Submitting during loading is **NOT runtime verified**.

## Remaining boundaries and change note

This increment implements 100-message paging and source-read guards with one targeted Chromium pass. Evidence-kind switching and version-list read errors are static-review-only. Delayed reads postpone delivery of successful real IndexedDB results; the missing-revision case returns synthetic `undefined`. Neither simulates physical storage failure. Empty stored versions, exactly 100 messages, extreme counts and every timing schedule remain untested. Width checks use DOM assertions without screenshots; keyboard coverage is not full manual accessibility acceptance. No performance, signing, real-provider/client, native-handle or installation acceptance is claimed.

The [summary](../evidence/ultimate-stage8/evidence-message-pagination-20261208/browser-summary-run-1.json) lists actual artifacts and a limited scan of seven text files plus the 4,753-byte decoded synthetic observations: no page-snapshot section or earlier synthetic credential prefix was found. Trace, error-context and screenshot file counts are zero, and the child-process snapshot-control environment is restored. This is not universal secret detection.

The fixed local package `release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE/` excludes this source; no rebuild or installation is claimed. Historical FAILED/incomplete suites, WorkBuddy local-file-access P1, native reauthorization/cleanup refusal and Stage 9 external blockers remain open. Earlier revocation and selector reports retain their own source/results.
