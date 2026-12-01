# Stage 8 backup-preflight attempt review

Date: 2026-12-01

This file records the failed attempts encountered while developing the preflight and progress slice. It is a concise review transcribed from the command output, not a complete raw runner log. Final passing runs are preserved in the adjacent evidence files. The failures below were not counted as passes.

## Attempts and corrections

1. The first v9 record-count test changed `sessionCount` to a value rejected by the header validator before count reconciliation. Node reported `This project backup has an unsupported or invalid header.` The test fixture was changed to declare an extra memory record and recompute the header chain, which exercises the count mismatch and now rejects at preflight reconciliation. `tests/project-memory.test.ts` passes 19/19 and the full Node/MCP suite passes 271 with one platform-specific skip.
2. The first large-file progress test used a 4.4 MiB file that the browser streamed to completion before Playwright could observe the progress element. Yielding to the event loop improved rendering, but Firefox's larger stream chunks still allowed the indicator to disappear between assertions. The browser fixture now divides the synthetic stream into 16 KiB chunks and delays each pull. Assertions wait for scan completion. Chromium, Firefox and WebKit all pass the large-file progress case.
3. The first localized preflight test supplied an empty file while expecting a ready state. The new scanner correctly rejected it, so the restore action stayed disabled. The fixture now uses a valid v1 empty-project backup for the ready summary and a separate invalid JSON file for the failure and retry assertions. The five-language flow passes on Chromium, Firefox and WebKit.
4. The first full project-library run passed 15/16. After a corrupted backup failed, the test tried to open another file while the failed preview remained selected. The import button was disabled until the preview was cancelled. The test now verifies retry remains available for the selected backup, cancels that preview, then selects the clean source backup. The isolated recovery case and final full suite pass.

These corrections change test fixtures and timing to match the file picker and streaming behavior. No product or backup validation assertion was removed to obtain the passing results.
