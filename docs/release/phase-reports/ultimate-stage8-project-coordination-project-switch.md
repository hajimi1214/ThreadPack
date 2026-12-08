# Stage 8 project coordination selection isolation — 2026-12-08

Status: **Web build and focused Chromium runtime VERIFIED; independent runtime evidence review CLEAR**. Production/frozen-test source review is clear. Stage 8 remains **IN PROGRESS**, product **INCOMPLETE**.

## Use and behavior

Open the local project library and select a project. Its live-file connection and task-claim sections now show loading until their own reads finish. A failed read offers retry; retry clears the earlier operation error and reads both sections again. Connection actions appear only after the selected project's connection status is ready. The four new loading/failure messages exist in English, Chinese, Japanese, French and Spanish.

Previously, switching A→B could display A's filenames, inbox state or task/client leases under B while B loaded; a failed read could leave that data visible. This was found by source inspection, without a before-fix runtime reproduction.

[ProjectLibrary.tsx](../../../src/projects/ProjectLibrary.tsx) binds connection and claim results to `projectId + generation`. Selection invalidates earlier requests synchronously, including A→B→A. Render accepts only matching ready data; effects and expiry refreshes also check scope/request identity after awaits. Unknown status does not mean disconnected and cannot authorize automatic inbox import. A later shared-sync failure does not relabel an already successful claim read as failed. Store, MCP and backup formats are unchanged.

## Evidence and verification

Starting candidate HEAD: `a1ec9f5ce08ad2fdb6d82ced01a9f71cb9ba9d4d`. Frozen `ProjectLibrary.tsx`: 93,279 bytes; SHA-256 `f0c7eee70c21aef86057e4c9cfe21e80847edb56dcaf637b91afaec30f488c5e`.

| Check | Actual status |
| --- | --- |
| Production and frozen-test source review | **CLEAR_STATIC_SOURCE_REVIEW**, no remaining blocker; [review](../evidence/ultimate-stage8/project-coordination-project-switch-20261208/independent-source-review.json) binds the component, five locale files and four final test assets. This is static review, without runtime execution by the reviewer. |
| Production Web build including TypeScript | **VERIFIED**, one `npm run build:web`, exit 0, 32.0587423 seconds; [execution](../evidence/ultimate-stage8/project-coordination-project-switch-20261208/build-web-execution-run-1.json). Sixteen recorded inputs and HEAD stayed unchanged. HTML: 1,510,112 bytes / `f4b7caf38df39a38113eba31768d3b9c663ca590a1651b1ef0ad32744812a92d`. |
| One focused Chromium UI flow | **VERIFIED 1/1**, four sequential cases completed, exit 0; [execution](../evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-execution-run-1.json), [raw Playwright report](../evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-playwright-report-run-1.json). Playwright 6.675899 seconds / wrapper 8.172 seconds; one worker, zero retry, no unexpected, skipped or flaky results. |
| Independent runtime evidence review | **RUNTIME_EVIDENCE_CLEAR**, [review](../evidence/ultimate-stage8/project-coordination-project-switch-20261208/independent-runtime-evidence-review.json) found no remaining blocker. It confirms the build/test evidence chain and identity consistency, while retaining the focused-run limits. Review report SHA-256: `1f5f479a161214790a0658bee253109dc731d822c78af99615768e11eee963b1`. |

The [frozen test](../../../tests/browser/project-coordination-project-switch.spec.ts) used the production preview matching the recorded HTML bytes and hash, real IndexedDB and OPFS handles. Task/claim rows were synthetic fixtures, without a signature/authentication claim. Its [observations](../evidence/ultimate-stage8/project-coordination-project-switch-20261208/test-browser-observations-run-1.json) and raw passing assertions cover:

1. A and B each render their own stored synthetic tasks/claims.
2. While B's shared-status read is gated and its claim read receives an abort injection, the UI shows shared loading and explicit claim failure, with no A filenames, inbox state, client or claim statement; the tested **Connect inbox** action is absent. Other connection actions are source-reviewed as requiring ready status, but were not individually asserted in this run.
3. Allowing B reads and clicking the production retry button once replaces the failure with B's own claim.
4. After A2's new file/client/statement render, delivering the old A1 callbacks does not overwrite them. All three delayed-read gates report that their native transactions completed before callback delivery.

The recorded abort count is **one injection attempt**, not a count of native abort events. The passing UI failure and retry assertions supply separate evidence for the error path. No page errors were recorded. Twenty-seven selected files, HEAD, branch and production preview were unchanged across the run. The retained 164-byte stderr contains the Node `NO_COLOR`/`FORCE_COLOR` warning; it is not a product error. The independent review marked this evidence chain **RUNTIME_EVIDENCE_CLEAR**; it did not broaden the run into whole-product acceptance.

## Limits and change note

Proposal caching remains scoped by project ID rather than selection generation; returning to the same project can briefly show its earlier proposal cache. This increment targets connection status and claims. It does not cancel business writes already in flight or establish external-client, native-picker, cross-browser/OS, full-suite or resource acceptance. Shared-status failure and actual inbox-import invocation counts are source-reviewed only in this increment. The build input list is limited, rather than a complete dependency or host attestation.

No package rebuild; fixed `fd84296` excludes this change. Historical Windows 286 passed / 1 failed / 1 POSIX skip, Firefox/WebKit failures/interruption, WorkBuddy P1, native reauthorization, cleanup refusal and Stage 9 blockers remain open. This change adds scoped UI reads, five-language feedback, a focused test and this additive checkpoint; it does not complete Stage 8.
