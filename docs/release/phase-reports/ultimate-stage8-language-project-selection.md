# Stage 8 project selection across language changes — 2026-12-07

Status: **VERIFIED for the scoped selection and source-preview flows**. Complete Stage 8/9 acceptance remains **IN PROGRESS**.

## Problem and fix

After creating project A and a newer project B, selecting A and changing language reset the library to B. The initialization effect depended on localized storage-error text, so each locale change reloaded projects and unconditionally selected the newest item. This discarded the visible session history and pending restore confirmation. Existing project/session scope guards prevented a demonstrated cross-project write; the confirmed defect was incorrect selection and loss of UI context.

The callback now uses a functional state update: keep the latest selected ID if it is still in the active project list, otherwise use the first available ID. Initial loading and removal fallback remain available. A user choice made while the read is pending also survives that callback. No dependency loop, storage, trust or permission change was added. Explicitly choosing another project still clears old history and confirmation through existing lifecycle boundaries.

The saved-source browser spec now asserts that language changes retain project A. Its previous waits for project B and explicit reselection of A, which accommodated the old defect, were removed.

## Focused verification

| Check | Result |
| --- | --- |
| Shared TypeScript and production Web/CLI build | **VERIFIED**, exit 0. |
| New Chromium language/selection flow | **VERIFIED**, 1/1, exit 0, 9.32 seconds total. |
| Updated Chromium saved-source flow | **VERIFIED**, 1/1, exit 0, 12.35 seconds total. |
| First Playwright startup attempt | **FAILED TO START**, exit 1, zero tests executed. Retained separately. |
| Firefox/WebKit, complete suites and manual assistive technology | **NOT VERIFIED**, not run in this increment. |

The new flow restores a synthetic v8 backup into real IndexedDB, creates a newer second project, selects the original project and opens its history and restore confirmation. Five language switches preserve project identity, history and the intended restore target. Cancellation and switching are checked against unchanged project/session/revision/memory/trust stores. It also delays delivery of a real read-only project-list callback, changes selection while that result is pending, and verifies that the latest valid user selection survives. Explicitly selecting B still clears A's history/confirmation. The separate saved-source flow rechecks historical text, trust/storage equality, failure/retry and five-language narrow layout without relying on the old reset.

The first invocation occurred after the earlier preview had exited. Playwright started its configured automatic `build:web` while the coordinator restored the preview, then failed because port 4367 was occupied. No test executed; the extra automatic web build and startup failure are recorded. Subsequent tests reused the confirmed HTTP 200 preview. Production source was not changed to accommodate startup.

Evidence: `docs/release/evidence/ultimate-stage8/project-language-selection-20261207/`. `language-selection-source.json` binds the three canonical changed source/test files and distinguishes the startup failure from both final passes. Existing failed suites, WorkBuddy's P1 and real-client/full-product acceptance remain open.
