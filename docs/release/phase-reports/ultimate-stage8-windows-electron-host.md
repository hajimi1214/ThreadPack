# Stage 8 Windows Electron host checkpoint — 2026-12-09

Status: **SOURCE CANDIDATE; Stage 8 remains IN PROGRESS and product acceptance remains INCOMPLETE.** This checkpoint documents the optional Windows Electron host in the current candidate worktree; it does not close Stage 8 or Stage 9.

## Candidate behavior

- The host serves the built React UI from a custom `threadpack://` protocol. Its renderer enables context isolation and sandboxing, disables Node integration, and blocks unexpected navigation, redirects, webviews, new windows and permission requests. The protocol serves only the exact application URL and attaches a content security policy. Sources: [`main.cjs`](../../../desktop/main.cjs), [`security.cjs`](../../../desktop/security.cjs).
- The preload exposes only `getManagementCapability()`. It returns `unavailable` with reason `management-adapter-not-implemented`; registry binding, client management and secret delivery are not available. Source: [`preload.cjs`](../../../desktop/preload.cjs).
- `npm run desktop` starts the source-run Electron host; `npm run test:desktop` targets its security contract tests. The smoke harness uses an explicit temporary profile and checks that React renders and management remains unavailable. Source: [`package.json`](../../../package.json), [`smoke.cjs`](../../../desktop/smoke.cjs).

## Verification and limits

- Desktop security tests: **PASSED 3/3**; `npm run build:web`: **PASSED**. These earlier results were supplied by the main agent and were not rerun for this report.
- Electron startup and React smoke: **NOT VERIFIED**. The latest artifact check found no `node_modules/electron/dist`, `electron.exe` or `resources/default_app.asar`. npm logs contained no runtime-download failure; the official 45.6.1 binary and checksum URLs returned HTTP 200, but the checksum response had no matching `45.6.1 win32-x64` entry, and the official GitHub release API returned HTTP 403 rate-limit exceeded. No runtime archive was downloaded without a matching checksum; the available local Electron cache was for 35.7.5 and was not used. The hanging smoke/install process was terminated. This is an unresolved verified-runtime-artifact boundary, not a test failure or a pass.
- The candidate is a source-run Windows host, **not a signed installer**. Signing, installer/update/uninstall behavior, clean installation, cross-machine use, Linux/macOS and desktop/browser data migration are not verified.
- Real-client use, WorkBuddy authorization and the remaining external acceptance belong to separate acceptance work. This host does not provide credential management or establish external-client interoperability.

The ten-stage roadmap keeps Stage 8 **IN PROGRESS** and Stage 9 **NOT STARTED**; authorized real-client acceptance remains open. See the [roadmap](../../roadmap/ultimate-product-roadmap.md) and [Windows host decision](../../architecture/windows-desktop-host.md).
