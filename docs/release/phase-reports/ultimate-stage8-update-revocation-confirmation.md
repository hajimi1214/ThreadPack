# Stage 8 accepted-update revocation confirmation — 2026-12-08

Status: **IMPLEMENTED; repaired-source build VERIFIED; follow-up static review complete; final targeted Chromium run VERIFIED 1/1**. The first Chromium run remains **FAILED**. Stage 8 remains **IN PROGRESS** and [product acceptance](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Behavior and usage

An accepted update's **Revoke accepted update** action now opens an inline confirmation attached to that history record. It shows the current project name, topic, statement and linked fact ID, and explains that revocation is terminal, retains history and does not automatically restore previously rejected or superseded facts. Five languages use revocation wording for success instead of the earlier rejection wording. See the [Chinese](../../usage/project-memory-review.md#撤销已接受的更新) and [English](../../usage/project-memory-review.en.md#revoke-an-accepted-update) guides.

The confirmation binds project/proposal/accepted-fact IDs and an explicit tuple of reviewed content and status/audit history. Before calling the unchanged store revocation API, the handler reads the proposal list again and rejects a missing, changed or no-longer-accepted target. Proposal counts/lists and review/edit/revoke handlers are scoped to the selected project; switching project hides the prior project's rows and confirmation without waiting for its new read.

Opening focuses Cancel; Cancel or Escape closes the confirmation and returns focus to its trigger. After success removes the trigger, focus can return to the history article. Ordinary refreshes with the same visible confirmation do not repeatedly focus Cancel. A synchronous ref guards duplicate submissions. A failed revocation retains the target/error for retry; success clears confirmation before refreshing, so a later refresh failure does not reopen the completed action. These are implementation behaviors until runtime evidence below establishes the exercised subset.

Sources: [project library](../../../src/projects/ProjectLibrary.tsx), [styles](../../../src/projects/projects.css), five locale dictionaries, and unchanged [store](../../../src/projects/store.ts). This increment does not change the store API, signing path, terminal-state rules or authorization.

## Evidence and source identity

The build used base HEAD `9eade9c36a45d846670053843bf49650d6991f06` on `release-candidate/stage8-continuation-2026-12-07`. The increment was uncommitted during validation; the base HEAD is not its implementation SHA. Raw manifests identify the tested bytes. The 17 selected source/test/build inputs are not an exhaustive dependency inventory. The first build/review precede the layout repair and do not validate its revised CSS.

| Check | Result and scope |
| --- | --- |
| Original-source TypeScript and production Web/CLI build | **VERIFIED**, one `npm run build`, exit 0, **26.4119756 seconds**, all 17 selected input hashes stable. No runtime/product suite runs as part of this command. |
| Production preview identity | **VERIFIED for artifact identity only**, reused port 4367 returns exact local HTML: **1,495,262 bytes**, SHA-256 `4adc713b7c214d88b94a539b6c974b0ffb9fc0d732533695516b64e5ffc61215`. |
| Independent source review | No remaining blocker or required change in eleven files: seven production files, new/adapted specs, runner and configuration. Static review only. |
| First targeted Chromium run | **FAILED**, 0/1, exit 1, one worker and zero retries. The first of four steps failed at the whole-dialog 390px overflow assertion; no step completed. Test **3.058 seconds**, Playwright report **5.376466 seconds**, outer execution **8.2134803 seconds**. All 22 recorded files, HEAD and served preview stayed stable; no build ran during execution. |
| Repaired-source TypeScript and production Web/CLI build | **VERIFIED**, exit 0, **24.992532 seconds**, all 17 selected input hashes stable. |
| Repaired production preview | **VERIFIED for artifact identity only**, **1,495,265 bytes**, SHA-256 `bed3dd247750afbef7e32eb3c73d44b184d1fa18f9eb538fb7dc961f4dd71379`, exact local/served HTML match. |
| Repaired-source review | No remaining blocker in the minimal CSS correction, unchanged spec, measured diagnosis and run2 runner/config. Static review only. |
| Second Chromium run | **VERIFIED 1/1**, exit 0, all four steps, one worker and zero retries. Test **6.794 seconds**, Playwright report **8.699137 seconds**, outer execution **11.8438079 seconds**. All 22 recorded files, HEAD and preview remained stable; no build ran during execution. |
| Existing shared-state spec | Two existing revoke interactions now include confirmation clicks; this spec has **NOT RUN** for this increment. |
| Full suites, other browsers/OS, signed-trust revocation, manual assistive technology, real clients/providers and native file handles | **NOT VERIFIED for this increment**. |

Evidence directory: `docs/release/evidence/ultimate-stage8/update-revocation-confirmation-20261208/`.

- Build [execution](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/integrated-build-execution-run-1.json), [stdout](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/integrated-build-run-1.stdout.txt), [before](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/build-source-before-run-1.json) and [after](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/build-source-after-run-1.json).
- [Preview identity](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/production-preview-identity.json) and [independent source review](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/independent-source-review.json).
- First Chromium [summary](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-summary-run-1.json), [execution](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-execution-run-1.json), [results](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-results-run-1.json) and [stdout](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-run-1.stdout.txt).
- Layout diagnostic [first attempt](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/layout-diagnostic-run-1.json) and [measured second attempt](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/layout-diagnostic-run-2.json).
- [Layout-fix addendum](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/layout-fix-addendum.json), repaired build [execution](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/integrated-build-execution-run-2.json), [before](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/build-source-before-run-2.json), [after](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/build-source-after-run-2.json) and [preview identity](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/production-preview-identity-run-2.json).
- [Independent review addendum](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/independent-source-review-addendum.json).
- Final Chromium [summary](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-summary-run-2.json), [execution](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-execution-run-2.json), [results](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-results-run-2.json), [stdout](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-run-2.stdout.txt) and [stderr](../evidence/ultimate-stage8/update-revocation-confirmation-20261208/browser-run-2.stderr.txt).
- [New browser spec](../../../tests/browser/project-update-revocation-confirmation.spec.ts) and [adapted shared-state spec](../../../tests/browser/project-shared-state.spec.ts).

Selected SHA-256 identifiers: unchanged library `266bb4dc6116e10fe456383b04cb293be9b8d931dc1b8549dbff7495855807cb`; original CSS `de7438e7bc32420a62f1db1e98a90894b019cd2e18752f5349dfe52708867d85`; repaired CSS `bb532bce127d0928fe9771b9aba72c2f565f559a025833f6b521ef67bc181f87`; unchanged new spec `4d26033137011baccba12273a77bd9d4d0dd654c0bb7046731d05986c05d35d5`. Other selected hashes are in each build manifest.

## First Chromium result and reached assertions

The run restored the synthetic v8 backup through the production UI and verified an accepted proposal linked to a `needs-review` fact with source-matched evidence, no trust state and no trust events. In English at 390px, Enter opened the named confirmation group, displayed the expected target details, enabled Confirm and focused Cancel. The confirmation region passed its own overflow check. The next assertion, spec line 276, found horizontal overflow in the whole `.project-dialog`. The boolean check recorded no pixel measurements and does not identify the responsible descendant or root cause.

The first post-open no-write/snapshot assertion, Cancel/Escape and remaining languages were not reached. Neither were project/late-read isolation, deliberate `reviewedAt` mutation and stale-target rejection, transaction abort, retry or double activation. No read-only confirmation window or successful revocation is passed by this first run. The original failed result remains retained. No provider or credential was involved; zero traces and one error-context file were recorded. The eight listed text artifacts had no automatic page-snapshot section; that scan is limited to those artifacts.

## Layout diagnosis and repair boundary

The first diagnostic failed with `ReferenceError: __name is not defined` before recording samples; this is retained as a diagnostic-harness failure. The corrected single-context diagnostic exited 0 with source/preview hashes stable. At 390px, the dialog measured client/scroll widths **362/362** before confirmation and **362/1241** after. The confirmation itself measured **1211/1211**, explaining why its own overflow assertion passed.

The existing `.project-update-item>div:last-child` rule had greater specificity than the new confirmation rule, so the intended grid rendered as flex. The minimal correction adds the `div` type to the confirmation selector, giving it equal specificity so its later definition wins; declaration values and product-spec bytes are unchanged. The repaired build, review and separate unchanged-spec run have their own evidence; the diagnostic does not replace either product run.

## Final Chromium scope

Run 2 passed all four steps with the original fixture and assertions. Five languages at 390px passed both confirmation and whole-dialog overflow checks, target display, keyboard opening, Cancel/Escape dismissal and trigger-focus recovery. Opening/cancelling and project navigation kept all-store digests/counts equal with zero instrumented record-mutation calls. Held old/new project reads and a MutationObserver recorded no old-project rows or confirmations while project B was selected; releasing the old response did not restore them or old-trigger focus.

After a deliberate synthetic `reviewedAt` change, confirmation refused the stale target and made no additional record writes relative to that changed baseline. An injected final transaction abort rolled back the full database snapshot and preserved the target/error for retry. Two synchronous retry activations then completed exactly one target revocation: proposal/fact status became `revoked`, prior histories/evidence and `acceptedFactId` remained, audit appended reviewing/revoked once, and fact revision increased once. Success removed the trigger and focused its history article. Project B and stores outside the intended projects/memory/updates changes stayed unchanged; no network or blocked external request was observed.

The complete flow includes fixture setup, the deliberate external mutation, attempted aborted writes and successful revocation; it is not wholly read-only. Its linked fact starts `needs-review` with zero trust state/events, and no confirmation event is created. This verifies unsigned local revocation, not signing. Run 2 recorded no trace/error-context file; its seven listed text artifacts had no automatic page-snapshot section, and the child-only environment control was restored. Stderr contained only the Node color-environment warning. The stale-target case changes `reviewedAt`; other field combinations and arbitrary cross-tab schedules are not exhaustively covered.

## Remaining boundaries and change note

This adds deliberate confirmation and project-scoped UI guards around the existing revocation operation, including corrected success wording. The separate pre-submit read does not change store transaction semantics. Review identified and fixed possible repeated Cancel focusing when polling returns equivalent new proposal objects: the focus effect now depends on stable visibility. That polling-focus behavior and post-write refresh-failure handling remain static-review-only; a completed write does not retain the confirmation for retry.

The fixed local package `release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE/` does not include this source. No package rebuild, installation or formal delivery is claimed. Historical Windows ACL/full-suite failure, Firefox/WebKit failed or interrupted runs, WorkBuddy local-file-access P1 and native reauthorization/cleanup refusal remain open. Stage 9 remains **NOT STARTED**, with real client acceptance externally blocked.
