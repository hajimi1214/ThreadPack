# Stage 5 delayed task renewal import — 2026-12-08

Status: **Web build VERIFIED; Chromium VERIFIED 1/1, two stages; independent static/runtime evidence review clear for this scoped increment**. Product **INCOMPLETE**.

## User impact and change

When ThreadPack stays closed until a claim and its valid renewal expire, inbox import must preserve that valid history. The previous importer evaluated renewal at import time and could abort the batch and cursor advancement. Source inspection identified this; no before-fix runtime reproduction was performed.

The one-line [store.ts](../../../src/projects/store.ts) change at 3033 uses `validateTaskClaimTransition(event, claimEvents, event.createdAt)`, matching CLI history and restore validation. Current state still uses `Date.now()`; expired history does not become active. Renewal exactly at prior `expiresAt` remains invalid.

Starting HEAD `bdb92a9aa61c1cdd7df2b2b6f738c07356c5da7d` predates this increment. Store: 282,180 bytes / SHA-256 `a7ba16100f59e11c78ca86becca6ee2d4eaa2b7b2e9f7ef0cfe00aaf91827352`.

## Verification

| Check | Actual result |
| --- | --- |
| Web build including TypeScript | VERIFIED, one invocation, exit 0, 21.219197 s; seven inputs/HEAD stable. [Record](../evidence/ultimate-stage5/delayed-task-renewal-import-20261208/build-web-execution-run-1.json). |
| Independent static review | No remaining blocker. [Review](../evidence/ultimate-stage5/delayed-task-renewal-import-20261208/independent-source-review.json). |
| One Chromium test, two stages | VERIFIED 1/1; zero unexpected/skipped/flaky/retries. Harness build 0.344 s, browser wrapper 16.359 s, Playwright 15.355756 s; 101 inputs/HEAD/bundle stable. [Execution](../evidence/ultimate-stage5/delayed-task-renewal-import-20261208/test-execution-run-1.json), [report](../evidence/ultimate-stage5/delayed-task-renewal-import-20261208/test-playwright-report-run-1.json), [observations](../evidence/ultimate-stage5/delayed-task-renewal-import-20261208/test-browser-observations-run-1.json). |
| Independent runtime review | No remaining blocker; scoped candidate increment may merge. [Review](../evidence/ultimate-stage5/delayed-task-renewal-import-20261208/independent-runtime-evidence-review.json). |

Built HTML: 1,504,685 bytes / `433ad6461bbad30add974cbe1d22ee2c3e155bda38bf7a3578fac1e9770b9a3c`. Business operations used the separate source-store bundle. Browser stderr preserves a 162-byte Node color warning; build stderr is empty. Timings are not benchmarks.

A: three actual CLI tools emitted a 2,333-byte inbox: claim, on-time renewal, result candidate. After browser `Date.now()` advanced past both leases, real OPFS/store import returned `{imported:3,pending:1,changed:true}`; renewal was expired/inactive, task remained `not-started`, candidate stayed pending. Repeat import returned 0/unchanged. Actual manifest preflight and new-project restore preserved both claim events and the candidate; no active claim was restored.

B: a correctly hashed synthetic suffix added a valid candidate, new valid claim, then old-claim renewal at exact expiry. The new claim write was queued before rejection: `This task claim has expired. Claim the task again before renewing it.` All captured state/row hashes/stamp/cursor stayed equal; new claim and candidate were absent. Candidate processing follows claim validation, so no candidate-write rollback is claimed.

CLI reuse: artifact 388,721 bytes / `0a41919c10ad498d96011beb38b6c4dd8e45a3e087192cc70ee53fae3bfdf1f3`; [original build](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/build-cli-execution-run-1.json) execution HEAD `d18bde236da96c2390464fee040cfa3d1b71bbf2`, finalized-source comparison `238c5a06242f8ea325a7f84206b2e3e661b4d361`. Six original inputs/artifact match; only store changed since comparison and CLI imports do not reach it. No CLI rebuild. Each child CLI call recorded 164 stderr bytes; content was not retained, so no classification is made. The browser's preserved 162-byte stderr is the documented Node color warning.

## Limits and change note

Controlled browser time is not real waiting or a UI-close journey. No built-UI, external-client/author authentication, restored authenticated-trust, native-picker, cross-browser/OS or full-suite claim. Exact-expiry rollback does not cover arbitrary reordered/future-dated histories. Entry expiry is independent governance; this task had no expiry. File hashes are limited identities, not full dependency/host attestation.

No package rebuild; fixed `fd84296` excludes this change. Windows 286 passed / 1 failed / 1 POSIX skip, Firefox/WebKit, WorkBuddy P1, native reauthorization, cleanup refusal and Stage 9 blockers remain. Change note: one event-time fix, narrow evidence and additive checkpoint; Stage 5/overall acceptance remains incomplete.
