# Stage 3 follow-up: resumable project backup restore

Date: 2026-12-03

Repository: `hajimi1214/ThreadPack`

Candidate branch: `release-candidate/third-round-stage5-baseline`

Implementation and browser test commit: `08b31b5db5fb5956036310565baf09549ac1af1c`

## Conclusion

**Restore-resume behavior is VERIFIED for the named current-source browser and Linux test scopes. The Windows full Node/MCP gate is FAILED under host resource pressure, so Stage 3 remains CONDITIONAL PASS.**

After a page-level interruption, a user can reselect the backup and resume the hidden staging project from its last verified record boundary. The restore replays the file prefix and compares the record chain and category counts before skipping writes. Each session, revision, memory, candidate update, task claim and trust record is committed with its checkpoint in the same IndexedDB transaction. Migration rows remain deferred until the final publication transaction. Before publication, ThreadPack rereads staged rows, compares their counts and identities with the validated source, verifies revision content fingerprints and session/version relationships, and rechecks the lease and checkpoint in the publication transaction.

The preflight source chain is a content-integrity identifier. It does not authenticate the file, its author or the user's identity. The original `page.close()` case demonstrates a page-lifecycle interruption. A new Chromium regression closes and relaunches a persistent browser profile, verifying recovery after graceful browser-process shutdown and restart. Forced process termination, power loss and disk exhaustion remain **NOT VERIFIED**. Linux browser E2E remains **NOT VERIFIED** because no Linux Playwright browser was installed.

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
| Chromium same-profile browser shutdown/relaunch with checkpointed restore, changed-prefix rejection and successful resume | **VERIFIED**, 1/1; current TypeScript check also passes. |
| Firefox current prefix/tail mismatch, transaction-abort, staged-row tamper, corrupt-checkpoint and recovery regressions | **VERIFIED**, 5/5. |
| WebKit current prefix/tail mismatch, transaction-abort, staged-row tamper, corrupt-checkpoint and recovery regressions | **VERIFIED**, 5/5. |
| Linux browser E2E | **NOT VERIFIED**; no Linux Playwright browser was installed. |
| Forced OS process kill, power loss, disk exhaustion and device-quota pressure | **NOT VERIFIED**; graceful browser-process shutdown/relaunch is not a crash-recovery test. |
| Full memory pressure for very large backups | **NOT VERIFIED**; facts, updates, claims and trust-event arrays remain in memory for final cross-record validation. |
| Two tabs racing to resume one expired stage | **VERIFIED** on Chromium, 1/1; both tabs resolve to the one complete imported project. Firefox/WebKit takeover-race coverage is **NOT VERIFIED**. |

The test that pauses a v9 restore covers staged sessions, revisions, memory, update, task claims, project trust and trust events, then resumes to a newly published, complete project. It uses a modified project summary with a recomputed manifest so the final path tests publication rather than duplicate-import cleanup. Separate negative tests damage a staged revision and alter the backup suffix after a valid checkpoint; both cases prevent publication, and a clean retry succeeds.

## Persistent browser profile restart regression — 2026-12-19

The standalone project-memory regression now pauses a restore after its verified prefix, closes the persistent Chromium context, then relaunches Chromium with the same profile. A changed prefix is rejected without discarding the hidden staging project; after another graceful shutdown/relaunch, the original backup resumes and publishes the complete project. The focused Chromium test passes 1/1 and `npm run check` passes. This is synthetic local-browser evidence; it does not verify forced process kill, OS crash, power loss or disk exhaustion.

An earlier draft run failed the concurrent-import and active-lease regressions before the same-backup waiter and short lease renewal behavior were finalized. The final current-source Chromium restore suite passes 15/15 and the v9 resume flow passes 1/1. The latest full Windows Node/MCP run is not clean: an existing task-lease subprocess test hit a PowerShell type-initialization error, while the three affected subprocess tests passed individually afterward. An earlier full run had two failures. These full-run outcomes remain recorded as failed/conditional; the Linux full Node/MCP run passes on the current source. The final Chromium 15/15, Firefox 5/5 and WebKit 5/5 restore suites were rerun after stabilizing the page-close/context behavior in the resume test.

## Remaining risks

- Sustained active restore contention can make a second restore wait up to five minutes. After that, the caller receives an active-restore error and can select the backup again later.
- Checkpoint identifiers protect exact record order and content digest, not semantic authenticity or the truth of imported claims.
- Full cross-record review still holds memory, update, claim and trust records in process memory; peak memory for very large projects remains unmeasured.
- The browser interruption test closes a page and reopens a page in the same browser context. It does not represent force-killing the browser or OS.
- Existing Stage 3 limits remain: authentic historical user backup corpus compatibility, previous-application binary rollback, and broader Linux/browser coverage have not been established by this follow-up.

## Evidence

Current-source logs and their SHA-256 values are listed in `docs/release/evidence/ultimate-stage3/restore-resume-20261203/SHA256SUMS.txt`.

## Quota recovery guidance and storage diagnostics — 2026-12-31

The project-library restore flow now recognizes `QuotaExceededError` directly and through nested causes/aggregate errors without looping on cyclic error objects. It replaces the generic failure with localized browser-storage recovery guidance while retaining the existing technical details and checkpoint-resume path. A recovery action runs the existing privacy-bounded storage diagnostics and moves keyboard focus to the diagnostics heading. Existing projects remain untouched when the staged restore cannot proceed.

- The pure error-classification test passes **1/1**; the focused Chromium recovery flow passes **1/1**, asserting the quota-specific message, preserved existing-project count, diagnostic execution and heading focus. The web build/TypeScript check completed as part of that E2E run. The failure is injected as a synthetic IndexedDB `QuotaExceededError`; actual browser/disk exhaustion and recovery at every checkpoint remain **NOT VERIFIED**.

## User-controlled restore pause — current candidate source

On project-library load, ThreadPack now checks whether a valid restore checkpoint remains within its resume window and displays a localized cue to select the original backup. The query returns only a boolean and does not expose the hidden staging project's name or records. The Chromium regression reloads the page after pause, observes the cue, reselects the synthetic original file, and verifies successful prefix validation and publication.

The restore dialog now has a Pause restore action. It aborts the current file stream through the restore API, retains only the already verified hidden checkpoint, and keeps the selected file available for an in-place Resume restore action. Resuming still replays and validates the saved prefix and publishes only after the complete source and staging rows pass their existing checks; partial staging remains absent from the project list. The focused Chromium regression pauses a synthetic v1 backup after the header checkpoint, verifies that no staging project is visible, then resumes the same selected file and observes one completed import. The focused test passes **1/1**; its Playwright web-server startup runs npm run build:web successfully. This verifies a user-requested pause, not forced process termination, power loss, disk exhaustion, large-backup memory behavior, or real historical backups. Stage 3 remains **CONDITIONAL PASS**.
