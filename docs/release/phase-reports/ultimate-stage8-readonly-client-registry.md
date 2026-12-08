# Stage 8 read-only desktop client registry — 2026-12-09

Status: **SOURCE IMPLEMENTED; ELECTRON RUNTIME NOT VERIFIED.** Stage 8 remains **IN PROGRESS** and product acceptance remains **INCOMPLETE**.

## User behavior

In the Electron MCP setup guide, the user can choose a local ThreadPack client registry file. The main process reads it with the existing `listMcpClients` registry service, filters records to the guide's current project ID, and returns only a masked client ID, project ID, permissions, and lifecycle timestamps. The main process masks the client ID before IPC and shows permissions, active/revoked status, and creation/update times. Switching projects hides prior results and invalidates in-flight responses. The picker can be cancelled without reading a file.

The registry path, token and token hash are not returned to the renderer. The fixed IPC rejects untrusted senders, non-main frames, invalid project IDs and additional arguments. It provides no write, shell, process, general filesystem or credential API. Browser/PWA environments report the desktop-only view as unavailable. If the selected registry cannot be read safely, the localized UI now directs the user to check the file type and current-account access, then reselect it without exposing local paths or ACL details.

This is a view of registration records only. It does not indicate live client connectivity or online status and does not implement credential issue, rotation or revocation. Those flows still require native confirmation, stale-intent rejection and secure secret delivery.

## Verification

- `npm run test:desktop`: **PASSED, 10/10**; covers authorization, project scoping, picker cancellation and returned-field redaction.
- `npm run check`: **PASSED**.
- `npm run build:desktop`: **PASSED**; builds the ESM registry service bundle consumed by the Electron main process.
- `git diff --check`: **PASSED**.
- Electron startup and actual IPC/dialog/UI integration: **NOT VERIFIED**. The candidate host environment lacks the runtime artifacts recorded in [the host checkpoint](ultimate-stage8-windows-electron-host.md); source checks do not establish runtime behavior.
- Real external-client connectivity and online state: **NOT VERIFIED**.

This slice is a limited read-only desktop user path, not completion of Stage 8 or the desktop management lifecycle.