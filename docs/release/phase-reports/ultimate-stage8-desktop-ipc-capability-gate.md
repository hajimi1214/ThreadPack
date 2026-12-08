# Stage 8 desktop IPC capability gate — 2026-12-09

Status: **IMPLEMENTED; Electron runtime NOT VERIFIED.** Stage 8 remains **IN PROGRESS** and product acceptance remains **INCOMPLETE**.

## Change

The desktop preload now exposes one fixed management-capability query routed to the main process. The handler accepts only the exact `threadpack://app/index.html` main frame belonging to the trusted application window, rejects extra arguments and returns the existing `unavailable` capability until the management adapter is complete. It exposes no generic IPC, filesystem, process, shell, registry or credential API.

## Verification

- `node --test desktop/security.test.cjs`: **PASSED, 4 tests**. The tests cover the exact trusted main frame, wrong webContents, a distinct subframe, null frame, wrong URL, extra arguments and the unchanged unavailable response.
- Electron startup and runtime bridge: **NOT VERIFIED** because the current candidate environment lacks the Electron runtime artifacts recorded in [the host checkpoint](ultimate-stage8-windows-electron-host.md).
- This gate does not implement registry changes or credential handling. Client management remains unavailable until native confirmation, exact-project binding, stale-intent rejection and secure secret delivery are implemented.

This increment hardens the adapter entry point; it does not establish external-client interoperability or complete Stage 8 acceptance.
