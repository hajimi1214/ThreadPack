# Stage 3 follow-up: resumable project backup restore

Date: 2026-12-03

Repository: `hajimi1214/ThreadPack`

Candidate branch: `release-candidate/third-round-stage5-baseline`

Implementation and browser test commit: `08b31b5db5fb5956036310565baf09549ac1af1c`

## Conclusion

**Restore-resume behavior is VERIFIED for the named current-source browser and Linux test scopes. The Windows full Node/MCP gate is FAILED under host resource pressure, so Stage 3 remains CONDITIONAL PASS.**

After a page-level interruption, a user can reselect the backup and resume the hidden staging project from its last verified record boundary. The restore replays the file prefix and compares the record chain and category counts before skipping writes. Each session, revision, memory, candidate update, task claim and trust record is committed with its checkpoint in the same IndexedDB transaction. Migration rows remain deferred until the final publication transaction. Before publication, ThreadPack rereads staged rows, compares their counts and identities with the validated source, verifies revision content fingerprints and session/version relationships, and rechecks the lease and checkpoint in the publication transaction.

The preflight source chain is a content-integrity identifier. It does not authenticate the file, its author or the user's identity. `page.close()` demonstrates a page-lifecycle interruption only; OS process termination, power loss and disk exhaustion remain **NOT VERIFIED**. Linux browser E2E remains **NOT VERIFIED** because no Linux Playwright browser was installed.

## Changes

- Reused the hidden project staging row for resumable metadata without changing IndexedDB schema version 7. A stage holds the source content-chain hash, checked record count and chain, record-category counts, lease token/expiry and a 30-day resume window.
- Added atomic lease acquisition and token rotation. A second tab waits with bounded backoff for the current import to finish; it then reuses the completed matching import, or returns the active-restore error after five minutes. Archived matching imports are reactivated through the existing archive restore path.
- Replays and validates the input from its header through the saved checkpoint. The resume path refuses a changed prefix before committing any new suffix records. A changed suffix discovered after it is read discards that owned staging project; the original backup remains available for a clean import.
- Writes each validated record and advances the checkpoint in one read-write transaction. The lease token and next sequential record count are checked in that transaction.
- Retains staging on page cancellation, selected-file/read interruption and IndexedDB transaction abort. Structural, source-integrity, relationship or staged-row mismatch fails closed and removes only the stage owned by the current token.
- Before publication, validates the staged session, revision, memory, update, claim, trust-state and trust-event rows against the replayed source, checks revision fingerprints and all conversation versions, reruns cross-record/trust-chain validation, and publishes only while the checkpoint and lease still match.
- Added localized completion copy for a resumed restore in English, Simplified Chinese, Japanese, French and Spanish.

## Verification

All backup content in tests is synthetic.

| Scope | Result |
| --- | --- |
| Windows TypeScript check | **VERIFIED**, exit code 0. |
| Windows Node/MCP suite | **CONDITIONAL/FAILED on latest full run**, 278 total: 276 passed, 1 failed, 1 POSIX-only ACL test skipped. The remaining full-suite failure was the existing MCP task-lease subprocess test; PowerShell's `ConvertTo-Json` failed to initialize `System.Web.Util.HttpEncoder`. The candidate-append, lock-handle and task-lease tests each passed in separate isolated reruns on the same source. An earlier full attempt had two MCP subprocess failures; both full-run logs and isolated reruns are retained. The full Windows suite is not marked PASS. |
| Windows production Web/CLI build | **VERIFIED**, exit code 0. |
| Linux Node.js 22.16.0 container check | **VERIFIED**, exit code 0. |
| Linux Node/MCP suite | **VERIFIED**, 278 total: 277 passed, 0 failed, 1 Windows-only ACL test skipped. |
| Linux production Web/CLI build | **VERIFIED**, exit code 0. |
| Chromium current legacy/migration, duplicate import, manifest rollback, large backup progress, lease, prefix/tail mismatch, transaction abort, corrupt checkpoint, takeover-race and staged-row integrity regressions | **VERIFIED**, 15/15 on the final current-source run. |
| Chromium current v9 task-coordination restore/resume, including memory/update/claim/trust records and final publication | **VERIFIED**, 1/1. |
| Firefox current prefix/tail mismatch, transaction-abort, staged-row tamper, corrupt-checkpoint and recovery regressions | **VERIFIED**, 5/5. |
| WebKit current prefix/tail mismatch, transaction-abort, staged-row tamper, corrupt-checkpoint and recovery regressions | **VERIFIED**, 5/5. |
| Linux browser E2E | **NOT VERIFIED**; no Linux Playwright browser was installed. |
| OS process kill, power loss, disk exhaustion and device-quota pressure | **NOT VERIFIED**. |
| Full memory pressure for very large backups | **NOT VERIFIED**; facts, updates, claims and trust-event arrays remain in memory for final cross-record validation. |
| Two tabs racing to resume one expired stage | **VERIFIED** on Chromium, 1/1; both tabs resolve to the one complete imported project. Firefox/WebKit takeover-race coverage is **NOT VERIFIED**. |

The test that pauses a v9 restore covers staged sessions, revisions, memory, update, task claims, project trust and trust events, then resumes to a newly published, complete project. It uses a modified project summary with a recomputed manifest so the final path tests publication rather than duplicate-import cleanup. Separate negative tests damage a staged revision and alter the backup suffix after a valid checkpoint; both cases prevent publication, and a clean retry succeeds.

An earlier draft run failed the concurrent-import and active-lease regressions before the same-backup waiter and short lease renewal behavior were finalized. The final current-source Chromium restore suite passes 15/15 and the v9 resume flow passes 1/1. The latest full Windows Node/MCP run is not clean: an existing task-lease subprocess test hit a PowerShell type-initialization error, while the three affected subprocess tests passed individually afterward. An earlier full run had two failures. These full-run outcomes remain recorded as failed/conditional; the Linux full Node/MCP run passes on the current source. The final Chromium 15/15, Firefox 5/5 and WebKit 5/5 restore suites were rerun after stabilizing the page-close/context behavior in the resume test.

## Remaining risks

- Sustained active restore contention can make a second restore wait up to five minutes. After that, the caller receives an active-restore error and can select the backup again later.
- Checkpoint identifiers protect exact record order and content digest, not semantic authenticity or the truth of imported claims.
- Full cross-record review still holds memory, update, claim and trust records in process memory; peak memory for very large projects remains unmeasured.
- The browser interruption test closes a page and reopens a page in the same browser context. It does not represent force-killing the browser or OS.
- Existing Stage 3 limits remain: authentic historical user backup corpus compatibility, previous-application binary rollback, and broader Linux/browser coverage have not been established by this follow-up.

## Evidence

Current-source logs and their SHA-256 values are listed in `docs/release/evidence/ultimate-stage3/restore-resume-20261203/SHA256SUMS.txt`.

## 2026-12-13: user-controlled pause and resume

Candidate `d75203c` connects the existing checkpoint resume behavior to a user-controlled pause action. The UI aborts the current file stream; committed restore records remain hidden in the staging project, the lease is released after any heartbeat settles, and selecting the same backup resumes from the last verified record. A synthetic fake IndexedDB integration test passes **1/1**, verifying the checkpoint boundary, staging-project invisibility, resumed publication, migration receipt count, restored fact set, checkpoint removal and idempotent subsequent import. `npm run check` and `git diff --check` pass. The browser control itself, OS process termination, power loss and disk exhaustion remain **NOT VERIFIED**. This follow-up does not change the Stage 3 **CONDITIONAL PASS** conclusion.

Candidate `a538994` prevents dismissing the project-library dialog with Escape, backdrop click or the close button while backup restore is active. This avoids unmounting the restore UI while the storage operation continues; the new pause action is the explicit way to leave with a retained checkpoint. A browser spec now slows the original backup stream, checks all three dismissal paths, pauses, resumes and checks publication. The spec passes TypeScript and diff checks but was not run; browser interaction remains **NOT VERIFIED**. Storage pause/resume tests do not exercise the rendered dialog. Stage 3 remains **CONDITIONAL PASS**.

Candidate `f8649df` synchronously closes the small state window before the passive busy-state effect runs: the restore click disables dialog dismissal immediately and the operation's `finally` restores it. The latest follow-up retains the progress snapshot after pause and reports the last validated record count in all five locales. Storage pause/resume integration is **2/2** on this source, with TypeScript and diff checks passing. The rendered control spec is updated to assert the progress message but remains **NOT VERIFIED** because it was not run in a browser. Stage 3 remains **CONDITIONAL PASS**.

## 2026-12-14: controlled storage failure and same-backup retry

The synthetic fake IndexedDB integration suite now injects a `QuotaExceededError` while committing a revision after its session has been checkpointed. The test verifies that the source backup bytes remain unchanged, the incomplete project stays hidden, the durable checkpoint remains at the session boundary, and retrying the original backup completes the same staging project ID. The current suite passes **6/6**; `npm run check` and `git diff --check` pass. This validates the store transaction/retry path under a controlled exception; actual browser quota exhaustion, the localized UI failure/retry interaction, physical disk failure and process termination remain **NOT VERIFIED**. Stage 3 remains **CONDITIONAL PASS**.

## 2026-12-14: refresh while another restore lease is active

The open project-library recovery panel now rechecks checkpoint state at most every 30 seconds, including when no inactive checkpoint is currently visible, and refreshes immediately when the document becomes visible again. This lets a panel that was open during another tab's restore discover the hidden staging project after its lease expires, without requiring the user to close and reopen the library. Resume-window expiry still schedules an earlier refresh. `npm run check` and `git diff --check` pass. A focused browser regression now covers lease expiry plus visibility refresh, but it has not been run; the rendered timer, cross-tab lease expiry and visible resume action remain **NOT VERIFIED**. Stage 3 remains **CONDITIONAL PASS**.

## 2026-12-14: active-lease wait and cancel

When the selected backup is still being restored in another tab, the store now reports an explicit waiting state. The project library shows a localized waiting message and a “stop waiting” action; cancelling only aborts this tab's waiter and leaves the other lease/checkpoint untouched, while the same backup can be retried after the lease expires. The synthetic fake IndexedDB integration suite passes **7/7**, including waiter cancellation followed by successful resume to the same staged project ID; `npm run check` and `git diff --check` pass. A focused browser scenario was added for the rendered wait, cancel and retry path but was not run; rendered behavior, real cross-tab contention and native browser lifecycle remain **NOT VERIFIED**. Stage 3 remains **CONDITIONAL PASS**.

## 2026-12-14: checkpoint counts and expired staging cleanup

Candidates `20ad484`, `655b953` and `79707c9` align restore progress with the number of durable data records: the backup header, migration receipts and current-format manifest are excluded from both the pause message and inactive-checkpoint count. Listing interrupted restores now also runs the existing abandoned-restore cleanup, removing staging rows whose resume window and lease have both expired while preserving an active lease. The synthetic fake IndexedDB backup/restore integration suite passes **5/5**, including resume after pause, durable count during prefix replay, final-validation pause, observer failure, and expired-stage cleanup; `npm run check` and `git diff --check` pass. The two updated browser assertions and rendered checkpoint interaction remain **NOT VERIFIED** because no browser was run. This does not establish OS-process termination, power-loss, disk-exhaustion or device-quota recovery; Stage 3 remains **CONDITIONAL PASS**.
