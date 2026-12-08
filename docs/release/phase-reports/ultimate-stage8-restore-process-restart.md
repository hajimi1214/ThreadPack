# Stage 8 persistent-profile restore restart/resume — 2026-12-09

Status: **PASS for one Chromium persistent-profile restart/resume scenario**. Stage 8 remains **IN PROGRESS** and product acceptance remains incomplete.

## Result

The synthetic backup restore wrote a two-record prefix checkpoint with chain hash `1c0104a67b4d76d2e48d874a37d600af1b420b80bf92b4f5034006854f6ee412`. The harness closed the first Chromium process and persistent context, reopened the same profile in a new Chromium process, and observed the same stage ID, checkpoint count, and hash before resuming. The restore completed with exact counts of 2 projects, 1 session, 1 revision, and 1 migration.

The run used source candidate `0ff8deefa9dd745eaa5dff14d56aa23c83900beb`. The branch tip is `829d83218744a20b55029e335142028c0cb32c1d`, a docs-only commit; this result is bound to the source candidate SHA above.

Evidence: [successful run log](../evidence/ultimate-stage8/restore-restart-20261209/local-run-2/run-MFoD9A/run.log) and [result record](../evidence/ultimate-stage8/restore-restart-20261209/local-run-2/run-MFoD9A/result.json).

Two earlier harness attempts stopped before creating a checkpoint because the empty-library selectors were incorrect. Their result records contain no stage ID or checkpoint; these are harness setup failures, not product failures. The corrected harness produced the passing run. See [attempt 1](../evidence/ultimate-stage8/restore-restart-20261209/local-run-1/result.json) and [attempt 2](../evidence/ultimate-stage8/restore-restart-20261209/local-run-2/result.json).

## Limits

This verifies one synthetic Chromium scenario with an actual browser-process close and relaunch. It does not establish recovery from arbitrary crashes, power loss, disk exhaustion, or behavior in other browsers. Desktop Electron startup remains **NOT VERIFIED**; see the [Windows Electron host report](ultimate-stage8-windows-electron-host.md). Stage 8 product acceptance remains incomplete.
