# Stage 8 desktop MCP client credential issue and rotation — 2026-12-09

Status: **SOURCE IMPLEMENTED; ELECTRON RUNTIME NOT VERIFIED.** Stage 8 remains **IN PROGRESS** and product acceptance remains **INCOMPLETE**.

The optional Windows Electron candidate now exposes the confirmed `issueProjectClient(projectId, clientId, candidateUpdates, taskCoordination)` and `rotateProjectClient(projectId, clientHandle)` contracts. Issue defaults to read-only access; optional grants require explicit user selection. A native confirmation describes the masked client and grants, and rotation warns that the old token is invalidated immediately while preserving its grants. The main process binds each action to the selected registry, exact project, client, permissions and snapshot revision, then sends that expected revision to the registry core for a lock-held check. Cancelled rotation returns a fresh one-use handle. Opening a new registry picker invalidates the prior selection and its row handles; cancelling cannot reuse the previously selected path. After issue, rotation or revocation, the UI clears all stale row handles and asks the user to select the registry again.

A generated token is passed only from the registry core through Electron main to a one-time native dialog. It is absent from IPC responses, preload results, renderer state and registry summaries. Delivery failure or an uncertain follow-up read returns the fixed `{ status: 'OUTCOME_UNKNOWN' }` without automatic retry. Capability reports `nativeSecretDeliveryAvailable` separately from the permanently false `runtimeValidated` marker.

## Verification

- `npm run test:desktop`: **PASSED, 28/28**; covers issue/rotation contract, explicit grants, project/revision checks, secret non-disclosure, cancel handling, stale registry selection, fixed unknown outcome and trusted-frame argument validation.
- Registry core targeted test: **PASSED, 5/5** (`tests/mcp-client-project-guard.test.ts`); stale expected revisions reject without registry mutation.
- `npm run check`: **PASSED** after UI changes.
- `npm run build:desktop`: **PASSED** after final adapter change.
- `git diff --check`: **PASSED**.
- Electron startup, packaged runtime, native dialog appearance and real client integration: **NOT VERIFIED**. Source tests/build do not establish runtime behavior. Registry records do not establish live client connectivity or prove a client process has stopped.

This is a limited source implementation, not completion of Stage 8 or real-client acceptance.
