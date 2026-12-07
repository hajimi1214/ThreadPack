# Stage 8 saved-revision restore confirmation — 2026-12-07

Status: **VERIFIED for the focused confirmation flow**. Complete Stage 8/9 acceptance remains **IN PROGRESS**.

## Product change

Restoring saved conversation history now requires an explicit confirmation showing the selected conversation and version. The explanation states that existing history remains, memory citations and confirmation states do not automatically change, and identical content creates no additional version. Opening or cancelling the prompt performs no write. The prompt initially focuses Cancel, supports Escape and returns focus to its initiating action when that action remains available.

The confirmation captures project, session and version. Confirming rechecks that scope, uses a synchronous in-flight guard against repeated submissions, and calls the existing append-only `restoreProjectRevision` operation. Switching project or history closes the prompt. Successful restoration clears it; a failed write retains the target and error for retry. Existing duplicate-content results show the actual no-new-version outcome. Storage and memory/trust transition logic are unchanged. Copy is available in all five languages.

## Focused verification

| Check | Result |
| --- | --- |
| Shared final TypeScript and production Web/CLI build | **VERIFIED**, `npm run build`, exit 0. Shared with saved-evidence source viewing. |
| New Chromium confirmation flow | **VERIFIED**, 1/1, exit 0, 15.88 seconds total; no skips or flaky results. |
| Independent code review | No blocking issue found in the scoped confirmation, localization or integration. |
| Existing `project-library.spec.ts` | One obsolete direct-restore assertion was updated with the required confirmation click. The file was **NOT VERIFIED**, not rerun. |
| Firefox/WebKit, complete suites and manual accessibility | **NOT VERIFIED**, not run in this increment. |

`tests/browser/project-revision-restore-confirmation.spec.ts` restores a synthetic two-session backup into real IndexedDB and creates nonempty local trust state through the existing trust workflow. Its single integrated flow verifies five-language prompts and cancellation with no database change; initial Cancel focus, Escape and trigger focus; session/project reset; two synchronous confirmation clicks producing only one new version; unchanged old revisions, memory citations, confirmation state and trust chain; identical-content restoration without another revision; and a real `revisions.add` failure rolling back atomically before a successful retry.

Evidence is in `docs/release/evidence/ultimate-stage8/continuation-20261207/`: `chromium-revision-restore.txt`, `revision-restore-results.json`, `revision-restore-source.json`, `source-restore-build.txt` and `source-restore-build-source.json`. The source record identifies exact canonical blobs and verification limits. This test did not use real user data or an external AI client. Earlier suite failures and WorkBuddy's local-file P1 remain open; a confirmed restore is not independent verification of the restored content.
