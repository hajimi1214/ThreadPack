# Stage 8 saved evidence source viewing — 2026-12-07

Status: **VERIFIED for the scoped read-only flow**. Stage 8 and the long-term product mission remain **IN PROGRESS**.

## Product change

Conversation evidence on a memory card now offers **View saved source**. Opening it reads only the current local project's cited session, exact historical version and message ID. The reader rechecks the returned scope, verifies a retained revision fingerprint against the returned content, and uses the existing strict message index. Missing, corrupt, duplicate-message or mismatched records fail closed; the reader never substitutes a newer revision. Restored citations use their mapped local project while retaining original source identity.

The viewer displays the exact message, role, available timestamp and saved source name as React text. It does not execute HTML or Markdown. It loads on demand, initially renders at most 12,000 JavaScript string characters, reports shown/total characters and permits further chunks. Closing, switching projects or changing citation identity invalidates older asynchronous results. A legacy citation without a retained revision fingerprint explicitly states that the message is not fingerprint-bound to that citation. Version matching establishes neither identity nor semantic support nor independent verification.

The entry, notices, error, retry and expansion controls are localized in five languages. These operations do not write memory, evidence relationships, confirmations or trust. The 200 MiB session storage limit is not a verified source-preview performance envelope; no large-session performance claim is made.

## Focused verification

| Check | Result |
| --- | --- |
| Source-reader helper | **VERIFIED**, 9/9, exit 0. Exact versions, scope rejection, retained-fingerprint mismatch, legacy absence, malformed/duplicate messages, wrapped records and fixed read errors. |
| Shared final TypeScript and production Web/CLI build | **VERIFIED**, `npm run build`, exit 0; source and restore-confirmation integration share this build. |
| Chromium integrated saved-source flow | **VERIFIED**, 1/1, exit 0, 14.8 seconds total. |
| Independent scoped review | No blocking issue found in helper, viewer, Panel integration, styles, locales or test. |
| Firefox/WebKit, complete suites and manual assistive-technology review | **NOT VERIFIED**, not run for this increment. |

The single Chromium flow restores a synthetic backup through the production UI and uses real IndexedDB. It verifies a v1 citation when v2 contains different text; the exact cited message with neighboring messages excluded; literal HTML and no image request or execution; initial chunk, full expansion and progress; five languages at 390px; one actual revision-read failure and retry of the same v1; delayed actual read callbacks after close and project switch; and byte-for-byte equality of memory and five trust stores before and after viewing.

The first execution remains **FAILED**, 0 passed / 1 failed after its 150-second test budget. An English dialog locator stopped matching after a language change. The final fixture uses the stable dialog class and explicitly reselects the source project after the existing language-triggered selection reset. Production code did not change to pass that retry. The project-selection reset is a separately identified product defect, queued for its own fix and evidence; it is not presented as correct behavior.

## Evidence and remaining boundaries

Evidence directory: `docs/release/evidence/ultimate-stage8/continuation-20261207/`. `source-viewer-source.json` identifies the exact final source/test blobs and outcomes; `source-restore-build-source.json` binds the ten production files to the shared build. `source-viewer-SHA256SUMS.txt` includes the failed attempt and final logs/results. The failed trace remains local under `test-results/evidence-source-viewer/` and is not committed.

The Chinese and English review guides describe the actual controls and trust limits. Real external-client review/continuation, WorkBuddy's local-file P1, manual accessibility, historical broad-suite failures and complete Stage 8/9 acceptance remain open. A successful preview or helper test is not overall product acceptance.

The preservation audit found the original main workspace's existing progress note had changed since the earlier private snapshot: 21 of its 22 preserved file hashes still matched, with its HEAD, branch and status counts unchanged. The current note was privately copied and hashed without modifying it or replacing the earlier snapshot. Both other protected workspaces retained all 4/4 and 14/14 file hashes and their recorded HEADs/branches. No private progress note or preservation copy is included in this commit.
