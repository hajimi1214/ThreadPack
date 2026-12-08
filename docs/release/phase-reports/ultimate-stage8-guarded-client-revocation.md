# Stage 8 guarded desktop MCP client revocation — 2026-12-09

Status: **SOURCE IMPLEMENTED; ELECTRON RUNTIME NOT VERIFIED.** Stage 8 remains **IN PROGRESS** and product acceptance remains **INCOMPLETE**.

The desktop MCP registry view can revoke an active client for the current project. The main process creates random 60-second opaque handles bound to the selected registry path, project, client identity, masked ID and full validated-registry SHA-256 revision. Refreshing that project's list invalidates its previous handles. A fixed IPC accepts only the trusted main frame, exact project ID and opaque handle. Handles are consumed before native confirmation, so replay, expiry and project mismatch cannot mutate the registry. Cancelling returns a fresh single-use handle for the same snapshot so the visible action remains usable. Expiry uses a monotonic process clock. The native dialog displays only the masked client ID and explains that access changes immediately and client reconfiguration restores it.

After confirmation the protected main process reads the registry again, checks that the revision still matches and that the same client remains active, then calls the core revoke operation with the expected revision. The core performs the revision check under the registry lock. Any stale snapshot or failure is returned as a path-, ID- and ACL-free error. Success returns only `{ status: 'revoked', maskedId, revokedAt }`. The UI updates that row and offers revocation only for active entries in all five locales.

## Verification

- `npm run test:desktop`: **PASSED, 16/16**; includes trust-boundary and exact-argument rejection, project scoping, list-refresh invalidation, expiry, mismatch, cancel-without-write, single-use replay rejection, full-revision stale rejection and sanitized success.
- `npm run check`: **PASSED**.
- `npm run build:desktop`: **PASSED**.
- `git diff --check`: **PASSED**.
- Electron startup, native confirmation appearance, actual IPC and end-to-end desktop behavior: **NOT VERIFIED**. The source-run host environment still lacks the runtime artifacts recorded in [the Windows host checkpoint](ultimate-stage8-windows-electron-host.md).
- Revocation updates the local registry authorization. It does not prove a third-party client process has stopped or is offline.

This is a guarded local revocation slice, not completion of Stage 8 or real-client acceptance.
