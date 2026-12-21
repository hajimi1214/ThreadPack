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

## Authorization model

Every registered client is scoped to one exact project. Read access is granted to registered credentials. Candidate-update and task-coordination grants are independent, and runtime flags can only reduce the registered grants. A backup with another project ID fails closed. Unregistered local read-only instances remain available for compatibility when no `--client-id` is configured. Enabling either write tool requires a registered local client credential.

Candidate updates still enter a separate inbox and require user review before changing project facts. Task claims and historical client labels in the shared inbox remain unsigned coordination data. A runtime-authenticated process does not retroactively authenticate those stored records.

## Storage and limitations

The generated token is a bearer secret. The MCP server accepts it through an environment-variable name beginning with `THREADPACK_`, avoiding accidental replacement of common process variables such as `PATH`. The setup guide can include it in a client configuration `env` map, so the resulting configuration and clipboard history require protection. Use a per-user directory with operating-system access controls. POSIX registry files require mode `0600`. On Windows, registry reads and management operations verify the owner and file/directory ACLs. The current user must retain full control, and allow ACEs for other identities are rejected except for SYSTEM and built-in Administrators. A registry under a broadly writable or inherited shared directory fails closed. The CLI does not rewrite an existing broad directory ACL automatically.

The registry is a local authorization file, not a cryptographically signed trust root. A malicious process running as the same OS user may be able to read the client configuration or alter the registry. This design does not provide remote transport, cross-user authorization, network revocation, or OS sandboxing. External MCP client metadata received in `initialize` remains untrusted and is recorded separately from the authenticated local principal.

## Evidence

The Windows launcher integration test also skips when its temporary directory ancestors fail the registry ACL policy. Set THREADPACK_MCP_PROBE_TEST_ROOT to an existing ACL-safe directory to exercise the protected launcher on that host.

`tests/mcp.test.ts` covers one-time issue output, hash-only registry storage, hidden token material in list output, exact project scoping, write-grant enforcement, token rotation, revocation, live-session revocation, unchanged project backups, and Windows ACL broadening rejection on Windows. The actual WorkBuddy, Codex, and Claude Code configuration and model behavior must be verified separately for each supported client version.

On Windows, `threadpack mcp-client probe` launches the configured DPAPI-protected PowerShell 5.1 client wrapper, performs MCP initialization, requests `tools/list`, and reads a project context. It compares the presence of the candidate-update and task-coordination tools with the requested launcher flags, but never invokes either write-capable tool. Its sanitized receipt includes the verified local permissions, project ID, and snapshot source version. Optional continuation checks can require a changed source version or a named confirmed fact. The probe verifies local bearer-credential possession and local snapshot access only; `externalClientIdentityVerified` is always false, so the receipt is not evidence that WorkBuddy, Codex, or another external account launched or consumed the configuration. `tests/mcp-client-probe.test.ts` exercises the protected launcher, tool-permission discovery, and continuation failure path on Windows; other platforms skip this Windows-only integration test.

Run the probe from the portable package's command prompt or with `threadpack` on `PATH`, using the same paths and permission flags as the registered launcher:

```powershell
threadpack mcp-client probe `
  --launcher "$env:USERPROFILE\.threadpack-mcp\portable\credentials\Run-workbuddy-ThreadPack-Mcp.ps1" `
  --credential "$env:USERPROFILE\.threadpack-mcp\portable\credentials\workbuddy.dpapi" `
  --registry "$env:USERPROFILE\.threadpack-mcp\portable\clients.json" `
  --backup 'D:\Projects\sample\project.jsonl' `
  --project-id sample-project --id workbuddy `
  --client-token-env THREADPACK_CLIENT_TOKEN
```

Add `--allow-candidate-updates` or `--allow-task-coordination` only when those grants are enabled for this launcher. A successful JSON receipt confirms the local launcher, credential, permissions, and current project snapshot; it does not authenticate the external client account.

The installed Windows desktop also offers **Verify managed client launcher** in the desktop MCP setup guide when authenticated client settings are selected. This action checks only the standard DPAPI profile above; the desktop derives the launcher and credential paths from the client ID, requires the registry path to match the standard profile registry, verifies the launcher against the packaged ThreadPack script, and runs the bundled read-only probe with a filtered environment. It does not execute the command from a client configuration, disclose the token, or prove that WorkBuddy/Codex loaded the settings. Custom `-DataDirectory` locations and same-user process isolation are not covered.
