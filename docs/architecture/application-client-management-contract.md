# Application-side local client management contract

> Update 2026-12-09: the optional Windows Electron candidate now has a limited source implementation for project-scoped registry listing, issue, rotation and revocation; see [host decision](windows-desktop-host.md). The candidate reports `runtimeValidated: false`, and Stage 8 acceptance remains incomplete.

Status: **LIMITED SOURCE CANDIDATE; RUNTIME AND PRODUCT ACCEPTANCE NOT VERIFIED**, 2026-12-09. This document separates the candidate's implemented preload API from the fuller adapter design below. The existing [command guide](mcp-client-command-guide.md) remains the supported browser/PWA manual path.

## 1. Architecture overview

The browser/PWA uses IndexedDB project storage. Its MCP setup panel renders configuration and manual credential commands; the browser/PWA has no registry-management bridge. The optional Windows Electron candidate adds a fixed preload API backed by the main process and the Node registry core. The separate setup configuration flow can accept an explicitly entered token in component memory; that existing opt-in behavior is distinct from managed credential delivery. The Node CLI owns the protected local registry. The MCP service uses stdio, reads an explicitly configured backup, and revalidates registered authorization for project requests. It does not expose credential-management tools.

These boundaries are implemented in [setup UI](../../src/projects/McpSetupGuide.tsx), [command UI](../../src/projects/McpClientCommandGuide.tsx), [pure command builder](../../src/projects/mcp-client-command.ts), [registry/CLI](../../cli/mcp-client-registry.ts), [MCP server](../../cli/mcp-server.ts) and [build/runtime scripts](../../package.json). See also the [local authentication model](../security/local-mcp-client-authentication.md) and [trust boundaries](../security/trust-boundary.md).

| Module | Responsibility and allowed dependencies | Current state |
| --- | --- | --- |
| Browser command guide | Render exact-project command text and argv JSON; depend only on pure validation/rendering and current UI fields. | Implemented; does not execute or observe registry operations. |
| Registry lifecycle core | Validate identities, inspect OS permissions, read bounded schema, lock mutations, rotate/revoke and atomically replace registry. | Implemented in Node; it has no browser-facing management protocol. |
| Optional management adapter | Bind a user-selected registry to the exact current project; expose typed summaries and explicit lifecycle actions. | Implemented as a limited Windows source candidate; Electron runtime remains unverified. |
| Optional trusted host | Supply fixed, sender-checked IPC, native confirmation and main-process-only secret delivery. | Implemented in the Windows candidate; `runtimeValidated` is always `false`. |
| External client | Hold its own bearer credential and invoke only its registered ThreadPack grants. | Separate trust domain; account identity and unrelated client tools are outside the registry's control. |

The optional adapter depends on the registry core, never on browser-generated shell text. The Electron renderer reaches it only through the fixed `window.threadpackHost` preload methods, and the main process checks the sender frame, project and typed arguments. Ordinary browser/PWA builds do not expose this bridge and continue to offer the manual guide. Adding an unauthenticated localhost listener, a general execute endpoint or a browser-to-shell bridge is not part of this contract.

**Candidate boundary:** registry selection, exact-project filtering and explicit credential lifecycle actions exist in source. The candidate does not establish packaged Electron runtime behavior, real-client connectivity, or full Stage 8/9 acceptance. The fuller interface below remains a design reference where it exceeds the exposed preload API.

## 2. Interface contract list

### Implemented Windows candidate preload API

These methods are exposed by `desktop/preload.cjs` to the Electron renderer. Ordinary browser/PWA builds do not expose this bridge. The examples document the source-level contract; they do not claim that the Electron runtime has been validated.

| Method | Example request | Example response | Behavior |
| --- | --- | --- | --- |
| `getManagementCapability()` | `await window.threadpackHost.getManagementCapability()` | `{ status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false }` | The delivery flag is boolean and controls whether issue/rotation are offered. Runtime validation remains false. |
| `listProjectClients(projectId)` | `await window.threadpackHost.listProjectClients('project:demo')` | `{ status: 'selected', clients: [{ maskedId: 'co••••ex', projectId: 'project:demo', clientHandle: '<opaque handle>', permissions: { readProject: true, candidateUpdates: false, taskCoordination: false }, createdAt: 1000, updatedAt: 1000, revokedAt: null }] }` | Opens the native registry picker and returns only exact-project summaries. Cancel returns `{ status: 'cancelled', clients: [] }`, clears the selected registry and invalidates previous handles. Refreshing also invalidates that project's prior handles. |
| `issueProjectClient(projectId, clientId, candidateUpdates, taskCoordination)` | `await window.threadpackHost.issueProjectClient('project:demo', 'codex', false, false)` | `{ status: 'issued', client: { maskedId: 'co••••ex', projectId: 'project:demo', clientHandle: '<opaque handle>', permissions: { readProject: true, candidateUpdates: false, taskCoordination: false }, createdAt: 1001, updatedAt: 1001, revokedAt: null } }` | A native main-process confirmation shows the masked ID and requested grants before issuing. Cancel returns `{ status: 'cancelled' }`. Uncertain delivery or post-mutation verification returns `{ status: 'OUTCOME_UNKNOWN' }`. On success, the UI appends the returned summary, clears stale handles from prior rows and retains the new handle. |
| `rotateProjectClient(projectId, clientHandle)` | `await window.threadpackHost.rotateProjectClient('project:demo', clientHandle)` | `{ status: 'rotated', client: { maskedId: 'co••••ex', projectId: 'project:demo', clientHandle: '<opaque handle>', permissions: { readProject: true, candidateUpdates: false, taskCoordination: false }, createdAt: 1000, updatedAt: 1002, revokedAt: null } }` | Native confirmation warns that the old token becomes invalid immediately and grants are preserved. Cancel returns `{ status: 'cancelled', clientHandle: '<fresh opaque handle>' }`. Uncertain delivery or verification returns `{ status: 'OUTCOME_UNKNOWN' }`. On success, the UI replaces the matching row with the returned summary, clears other stale handles and retains the new handle. |
| `revokeProjectClient(projectId, clientHandle)` | `await window.threadpackHost.revokeProjectClient('project:demo', clientHandle)` | `{ status: 'revoked', maskedId: 'co••••ex', revokedAt: 1003 }` | Requires native confirmation. Cancel returns `{ status: 'cancelled', clientHandle: '<fresh opaque handle>' }`. Successful mutation invalidates all backend handles for that project. |

The `<opaque handle>` notation represents a generated 43-character `clientHandle`; it is not a client ID, token or registry revision. After successful issue or rotation, the main process displays the new token in a one-time native message dialog. The token is not included in the IPC response or exposed to renderer code. The returned client summary contains only `maskedId`, `projectId`, `clientHandle`, permissions, timestamps and revocation state. The user transfers the displayed token to the MCP client's own configuration.

Canceling the registry picker clears the selected registry and displayed rows. Canceling issue leaves the current list available; canceling rotation returns a fresh handle so the existing row remains actionable. After successful issue or rotation, the UI applies the returned summary and removes stale handles from unchanged rows; select the registry again before another action on those rows. After successful revoke, the UI marks the row revoked with its timestamp and clears stale handles from the visible rows.

Minimal renderer example after selecting a registry:

```js
const result = await window.threadpackHost.issueProjectClient('project:demo', 'codex', false, false);
if (result.status === 'issued') {
  // The main process displayed the token in its native dialog.
  // result.client contains only the masked summary and opaque handle.
} else if (result.status === 'OUTCOME_UNKNOWN') {
  // Re-select the registry to inspect it; do not replay issue automatically.
}
```

This example requires the Electron host and a selected registry. It does not run in the ordinary browser/PWA, and the native dialog/IPC runtime remains unverified.

### Fuller adapter design

The following table is a broader proposed in-process contract, not the exact preload surface above and not an HTTP API. The candidate combines registry binding with `listProjectClients` and combines action preparation/commit into issue and rotation calls; the remaining details are future design guidance.

| Interface | Input | Output | Boundary behavior |
| --- | --- | --- | --- |
| `getManagementCapability` | Current host session; no project text or arbitrary executable. | Candidate: `{ status: 'available', nativeSecretDeliveryAvailable: boolean, runtimeValidated: false }`. | Ordinary browser/PWA has no host bridge; discovery performs no credential operation. |
| `bindRegistry` | Capability; explicit host file selection; exact current project ID. | Opaque `registryHandle` bound to session, selected file and project. | Host validates regular-file/path and parent protections using the existing core. No automatic directory ACL rewrite, path guessing or client-config scan. A missing registry may be bound only in an already secure chosen parent. |
| `listProjectClients` | Handle and exact project ID. | At most 256 summaries plus opaque `revisionToken`. | Filter by exact project before returning data. Summary contains `id`, `projectId`, registered permissions, creation/update times and revocation time; never token, token hash, raw registry, another project's record or full local path. |
| `prepareClientAction` | Handle, exact project ID, operation, client ID, revision token; issue-only explicit write-grant booleans. | Expiring, single-use `intentHandle` and a secret-free action summary. | Default issue grant is read-only. Host binds intent to the session, registry, project, operation and chosen permissions; no silent privilege increase. Native confirmation shows the same target and consequences. |
| `commitClientAction` | Intent handle; explicit host confirmation for this action. | Secret-free resulting client summary and a fresh revision token, or a typed error. | Under the registry lock, re-read and compare the prepared snapshot, exact project and active/revoked state before generation or mutation. Refuse stale state. `issue`/`rotate` deliver the new token through the host-only path below. |
| `closeManagementSession` | Session capability. | Closed status. | Invalidate handles, pending intents and snapshot mappings. Do not revoke clients, mutate project records or claim external-client disconnection. |

Identifiers are exact, case-sensitive strings with no trimming or Unicode normalization. A project ID must consume the complete `[A-Za-z0-9][A-Za-z0-9._:-]{0,199}` grammar; a client ID must consume the complete `[a-z0-9][a-z0-9._-]{0,63}` grammar. Empty values, control characters and final line terminators fail before registry access. Adapter operations always require a project ID even though the legacy CLI's list/rotate/revoke guard remains optional for compatibility. A client ID remains unique across one registry; revocation keeps its tombstone and does not free the ID. Rotation preserves grants. Permission changes require a newly issued ID and an explicitly planned revocation of the old one.

`revisionToken` is a random, opaque, session-bound handle to a backend-only snapshot comparison, not `updatedAt`, a token digest, a signed identity or a public hash of registry contents. The host retains the comparison material only for the short session/intent lifetime. The initial implementation should conservatively reject any registry change since preparation, including an unrelated client's update. Comparison occurs on the locked bytes/state that will be changed; a prior unlocked list is insufficient. A restarted host requires a fresh list and confirmation. These additions are not present in the current registry schema/API.

For a future first adapter, allow one registry binding and one pending mutation intent per application session; expire an intent after 60 seconds or any project switch, whichever comes first. Serialize mutations with the existing registry lock and retain its busy response rather than adding an unbounded retry queue. Preserve the 1 MiB registry and 256-client limits. Do not poll automatically or load the registry into project storage. These are proposed bounded-resource defaults, not measured performance claims. Deployment requires a separately distributed and authenticated host matched to the adapter contract; the existing static web/CLI package does not supply it.

Tokens are generated only after the registry core's locked checks succeed and the replacement registry is saved. In the Windows source candidate, the main process passes a new token only to its one-time native message dialog; the preload response and renderer receive no token. The dialog is the user's explicit transfer step for configuring the client. The ordinary browser/PWA continues to use the manual CLI path. Do not substitute a browser download, hidden plaintext config write or invented OS keychain support. Existing CLI one-time stdout delivery is unchanged.

| Error code, proposed | Required handling |
| --- | --- |
| `UNAVAILABLE` / `SESSION_EXPIRED` | Keep manual instructions available; obtain a new host session if supported. |
| `INVALID_INPUT` / `PROJECT_MISMATCH` | Reject without secret delivery or registry-record mutation; do not disclose the stored other-project ID. |
| `UNSAFE_REGISTRY` / `ACL_CHECK_FAILED` | Fail closed; use the core's bounded, sanitized diagnostics. Do not disable ACL checks or repair broad permissions silently. |
| `BUSY` / `STALE_SNAPSHOT` | Do not retry mutations automatically. Re-read after contention; a changed target requires new confirmation. Never delete an unverified stale lock. |
| `CLIENT_EXISTS` / `CLIENT_NOT_ACTIVE` / `CLIENT_NOT_FOUND` / `LIMIT_REACHED` | Report the actual lifecycle condition without inventing success. Repeated matching revocation may return the existing tombstone. |
| `SECRET_DELIVERY_UNAVAILABLE` | Refuse issue/rotate before mutation. |
| `OUTCOME_UNKNOWN` | A save/acknowledgment or host failure may leave a committed change. Re-read metadata, explain uncertainty and require an explicit follow-up action. Never replay issue/rotate automatically or claim the old token still works. |

Mutation refusal can still create and clean up the existing lock file; unchanged registry records are not proof of zero filesystem writes. A token lost after commit cannot be recovered from the registry's digest. A later rotation is a new explicit action. Revocation blocks subsequent credential checks, not already copied data, an already authorized in-flight action or the external client's other tools.

Audit for a future adapter records bounded operation metadata, exact local principal/project, outcome and time without secrets, paths, request bodies or project contents. It is an OS-local operational record, not a human/platform authentication event or signed fact confirmation. Current [MCP connection logging](../../cli/mcp-connection-log.ts) observes MCP methods and cannot be presented as an existing credential-lifecycle audit trail. A future audit design must separately specify partial-commit recovery and retention before claiming durable audit completeness.

Acceptance for an implementation must cover stale intents, project switching, wrong-project refusal, concurrent lifecycle actions, replayed/expired handles, secret exclusion and failure after save. These are future checks, not results from this document. Use temporary synthetic registries first. Native confirmation, actual secret delivery and each host/OS combination require separate evidence; the existing command-guide checks do not establish them.

## 3. Technology selection table

| Selection | Reason and applicability | Alternatives and limits |
| --- | --- | --- |
| Retain browser command guide and local stdio MCP now | Reuses the verified execution boundary and adds no daemon or ambient web authority. | Direct browser registry import cannot safely supply lifecycle locking, OS ACL verification and secret delivery. |
| Reuse Node registry core behind any later host adapter | One implementation of parsing, project checks, locking and atomic replacement. | Reimplementing registry writes in the browser would create divergent security behavior. |
| Fixed typed preload IPC for the Windows candidate; no HTTP or daemon transport | Gives the Electron renderer only the explicit project-scoped operations described above. | Local HTTP, WebSocket and extension transports need separate authentication, origin and distribution designs; none is selected here. |
| Backend-only snapshot comparison and one-use intents | Prevents a stale UI action from silently acting on a later credential version. | Timestamps can collide; UI-only disables and a list followed by an unlocked mutation do not provide concurrency protection. |
| Native, host-only secret delivery as a prerequisite | Keeps newly issued secrets outside project/browser state and makes delivery an explicit user operation. | CLI stdout remains the current manual path; automatic client-config edits or browser token downloads are not selected. |
| Existing Windows ACL and POSIX file/parent checks | Preserve fail-closed local protections. | Do not infer universal filesystem ACL behavior or real-client config protection from registry checks. Each supported platform needs actual evidence. |

## 4. ADR list

1. **ADR-CM-01 — Do not add a browser execution bridge.** Context: the browser cannot call the current Node registry API. Decision: ordinary browser/PWA keeps the manual guide; the Windows candidate uses a fixed, sender-checked preload API. Reason: command preview is not authority to run a process or manage secrets. Cost: the candidate remains host-specific and runtime-unverified.
2. **ADR-CM-02 — Treat project and client identity separately.** Context: a bearer token authenticates a local principal, not a platform account or human. Decision: every adapter operation requires the exact current project and the same locked snapshot; returned summaries exclude secrets and other projects. Cost: old registry-wide CLI behavior remains a separate compatibility path, not a model for adapter defaults.
3. **ADR-CM-03 — Refuse stale or ambiguous mutations.** Context: duplicate rotation, host interruption and concurrent writers can invalidate UI assumptions. Decision: the candidate uses single-use opaque handles, native confirmation, locked revision checks, no automatic mutation replay and explicit unknown-outcome recovery. Cost: changed snapshots require a fresh list and confirmation; broader adapter session rules remain design guidance.
4. **ADR-CM-04 — Preserve external-client blockers.** Context: WorkBuddy's recorded full-access mode and out-of-scope local-tool behavior remain an open P1. Decision: no new real WorkBuddy request as part of this work. Resume only after a verifiably restricted client environment, necessary file reauthorization and real user review are available; previously rejected cleanup must be resolved without bypass. Cost: real bidirectional acceptance remains blocked. See the [client-ecosystem report](../release/phase-reports/ultimate-stage6-client-ecosystem.md). This does not block synthetic core fixes or design work.
5. **ADR-CM-05 — Separate source implementation from acceptance.** Context: native credential management now exists in candidate source, but source tests/builds cannot prove native runtime behavior or real-client interoperability. Decision: keep runtime validation and Stage 8/9 acceptance separate from this limited API description. Cost: no packaged-host or platform support claim follows from the candidate source alone.
