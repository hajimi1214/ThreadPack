# Local MCP client authentication

## Scope

ThreadPack MCP currently uses local `stdio` processes. This credential registry authenticates a registered local client principal by bearer-token possession. It does not authenticate a WorkBuddy, Codex, Claude Code, or other platform account, and it does not identify a human operator.

## Credential lifecycle

- `threadpack mcp-client issue` generates 32 cryptographically random bytes encoded as base64url and prints the token once.
- The JSON registry stores only a SHA-256 token digest, an exact project ID, explicit permissions, timestamps, and revocation state.
- `list` omits both tokens and digests. `rotate` replaces the token and immediately invalidates the former token. `revoke` preserves a timestamped tombstone.
- Registry parsing rejects unknown schema versions, duplicate IDs, malformed permissions, symbolic links, oversized files, group/other-readable POSIX files, and Windows registry files or parent directories whose allow ACL grants access beyond the current owner, SYSTEM, and Administrators.
- Registry updates use a lock file and an atomic temporary-file rename. If a writer crashes and leaves a `.lock` file, an operator must confirm the writer stopped before removing that stale lock.
- The MCP process reads the token from a configurable environment-variable name, never from a command-line token argument. It revalidates the credential and registry grant before each project resource or tool request.

### Check the project before a credential operation

`list`, `rotate` and `revoke` accept an optional `--project-id <exact-id>`. Use the ID displayed for the current project, with the matching ThreadPack CLI version; `threadpack mcp-client --help` lists the supported forms. `list` filters to that project and returns `[]` when nothing matches. `rotate` and `revoke` compare the existing client's exact, case-sensitive project ID inside the update lock before generating a replacement token or changing the record. A mismatch refuses the operation without printing an object or token. The temporary lock is still created and cleaned up; unchanged registry bytes do not mean zero filesystem writes.

An explicitly empty or invalid project ID is rejected. Omitting the option retains the old registry-wide listing and ID-based update behavior, so this guard prevents wrong-project operations only when supplied. It does not add identity authentication or OS isolation. The corresponding internal API calls accept the same optional project argument; see the [contract](../architecture/mcp-client-command-guide.md).

The setup panel's **Local client credential command guide** generates project-checked commands and a JSON argument list. It does not execute them, read the registry or receive a new token. Only `issue` includes the two explicitly selected write-grant flags. Rotation preserves permissions; a permissions change needs a new client ID followed by revocation of the old one. A revoked ID remains reserved. For PowerShell inputs outside the guide's conservative character set, only the exact argument JSON is shown; it is not a terminal command. See the [user steps](../usage/project-memory-review.en.md#prepare-local-client-credential-commands).

## Authorization model

Every registered client is scoped to one exact project. Read access is granted to registered credentials. Candidate-update and task-coordination grants are independent, and runtime flags can only reduce the registered grants. A backup with another project ID fails closed. Unregistered local read-only instances remain available for compatibility when no `--client-id` is configured. Enabling either write tool requires a registered local client credential.

Candidate updates still enter a separate inbox and require user review before changing project facts. Task claims and historical client labels in the shared inbox remain unsigned coordination data. A runtime-authenticated process does not retroactively authenticate those stored records.

## Storage and limitations

The generated token is a bearer secret. The MCP server accepts it through an environment-variable name beginning with `THREADPACK_`, avoiding accidental replacement of common process variables such as `PATH`. The setup guide generates only the variable name: it does not accept or embed the bearer token in client configuration or copy it to the clipboard. Supply the value to the launched MCP process through a protected local wrapper or secret manager. Desktop credential issuance and rotation display the one-time token only in the main process's native dialog; the setup guide cannot retrieve it again. Protect the wrapper or secret store and use a per-user directory with operating-system access controls. POSIX registry files require mode `0600`. On Windows, registry reads and management operations verify the owner and file/directory ACLs. The current user must retain full control, and allow ACEs for other identities are rejected except for SYSTEM and built-in Administrators. A registry under a broadly writable or inherited shared directory fails closed. The CLI does not rewrite an existing broad directory ACL automatically.

The registry is a local authorization file, not a cryptographically signed trust root. A malicious process running as the same OS user may be able to read the client configuration or alter the registry. This design does not provide remote transport, cross-user authorization, network revocation, or OS sandboxing. External MCP client metadata received in `initialize` remains untrusted and is recorded separately from the authenticated local principal.

Windows ACL checks have a 5000 ms subprocess limit and fail closed. Errors distinguish a timeout, supported process-launch error codes, an exit code and invalid output, while retaining the registry security error prefix. Raw PowerShell stdout/stderr, script text and local paths are not included in those diagnostics; explicit piped stdio also prevents Node from forwarding raw child stderr. A timeout can be retried after the device is less busy. A process-launch error calls for checking Windows PowerShell availability. Neither condition permits skipping the ACL check or relaxing directory permissions.

## Evidence

`tests/mcp.test.ts` covers one-time issue output, hash-only registry storage, hidden token material in list output, exact project scoping, write-grant enforcement, token rotation, revocation, live-session revocation, unchanged project backups, and Windows ACL broadening rejection on Windows. The actual WorkBuddy, Codex, and Claude Code configuration and model behavior must be verified separately for each supported client version.

`tests/mcp-registry-acl-errors.test.ts` covers safe failure categories, invalid-output rejection, actual failed-child stderr containment, refusal to cache failed checks and cleanup after credential-protection failure. The latest complete-suite intermittent ACL failure remains recorded separately from passing focused diagnostics in `docs/release/phase-reports/ultimate-stage7-windows-acl-diagnostics.md`.

The focused [project-guard tests](../../tests/mcp-client-project-guard.test.ts) pass 3/3 on Windows using private temporary synthetic registries, direct APIs and source CLI subprocesses. They cover refusal without registry changes or lost old-token authentication, correct guarded operations, filtered lists, old unguarded calls, invalid guards and secret-free CLI refusal/list/revoke output. The [command tests](../../tests/mcp-client-command.test.ts) separately pass 5/5, including Windows PowerShell forwarding through synthetic `.cmd` and `.ps1` wrappers. The shared TypeScript/Web/CLI build, final locator-corrected type check and local built-CLI help check pass. One Chromium guide flow passes 1/1 after a retained 0/1 select-locator failure and four test-only locator corrections, covering the rendered guide, synthetic token exclusion and unchanged real IndexedDB record snapshots. Clipboard/picker APIs use stubs. These results do not establish a real installed client's behavior or close the WorkBuddy P1. Browser results and all execution limits are recorded in the [credential-guide report](../release/phase-reports/ultimate-stage6-client-credential-guide.md).
