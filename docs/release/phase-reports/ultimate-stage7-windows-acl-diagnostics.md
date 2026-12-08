# Stage 7 Windows ACL diagnostic checkpoint — 2026-12-07

Status: **VERIFIED for the scoped diagnostic and output-containment changes**. Stage 7 remains **IN PROGRESS**. The earlier complete Node/MCP failure is not resolved by this checkpoint.

## Problem and implemented behavior

The preceding Windows Node/MCP suite reported 286 passed, one failed and one POSIX-only skip. `Windows MCP client registries reject ACL grants to other accounts` failed during its first credential issuance, before the test broadened the ACL. The registry helper collapsed the underlying PowerShell error into a generic storage-security message. An isolated reproduction passed; it does not establish whether the original cause was timeout, process startup or another failure.

`cli/mcp-client-registry.ts` now preserves a private `WindowsRegistryAclError` through the registry read wrappers. It reports fixed diagnostic categories for the unchanged 5000 ms timeout, allowlisted process-launch codes, integer exit codes, invalid output and unknown failures. Original stderr, stdout, command text and registry paths are omitted from the public diagnostic.

The subprocess explicitly uses `stdio: 'pipe'`. Without that option, the local Node implementation forwards an unsuccessful synchronous subprocess's stderr to its parent before the caller can sanitize the thrown error. The new regression wraps the real `execFileSync`, launches a real failing Node child that writes a synthetic private marker, and verifies parent stderr remains empty. This confirms containment at the actual subprocess channel rather than only checking the error message.

All existing permission checks remain. No timeout increase, retry, ACL broadening or fallback authorization was added. A failed ACL check is not cached as trusted. Failed credential issuance does not publish a registry; the temporary file and lock are removed.

## Verification

The added `tests/mcp-registry-acl-errors.test.ts` covers safe timeout/startup/exit handling, invalid output rejection, actual child stderr containment and failed-issuance cleanup. It uses synthetic paths and output and does not access a real client configuration or token.

| Check | Result |
| --- | --- |
| Original complete Node/MCP | **FAILED**, 286 passed, one failed, one skip; retained in `windows-test.txt` |
| First three added cases on preceding source | **FAILED**, 0/3, exit 1; proves the diagnostic defects |
| Real Windows ACL focused diagnostic | **VERIFIED**, 1/1, exit 0; observed 13 successful PowerShell calls, approximately 1.1–1.6 seconds each |
| Real Windows ACL after error classification | **VERIFIED**, 1/1, exit 0; predates the final `stdio: 'pipe'` addition |
| Final four diagnostic regressions | **VERIFIED**, 4/4, exit 0; includes the real failing subprocess output check |
| Initial TypeScript attempt | **FAILED**, test mock overload assertion; subsequently corrected |
| Intermediate shared TypeScript attempt | **FAILED**, incomplete concurrent UI locale keys; subsequently completed |
| Integrated production Web/CLI build, including TypeScript | **VERIFIED**, exit 0; final CLI and conflict-review UI source |
| Final complete Node/MCP rerun | **NOT VERIFIED**, not run; user requested focused validation and product progress |

Evidence and exit metadata are in `docs/release/evidence/ultimate-stage8/continuation-20261207/windows-acl-*`, `parallel-product-build.txt` and the checkpoint SHA-256 manifest. A separate `code-reviewer` reviewed the final implementation and real-child regression, finding no remaining merge blocker in scope.

## Remaining limits

The original occasional full-suite ACL failure's cause remains **NOT VERIFIED**. The diagnostic improvement makes a future failure actionable; it is not evidence of full-suite stability. Real disk exhaustion, arbitrary process/OS crashes, same-user process isolation, external client configuration security and the existing WorkBuddy local-file access P1 remain open. No real WorkBuddy request or account change was made.

## 2026-12-08 focused replay of the historical failure

Checkpoint baseline/current source HEAD: `fb2c2c44430c6e7073a71027a483e94638d1d4d0` on `release-candidate/stage8-continuation-2026-12-07`. No ACL production code or permission policy changed in this replay.

The retained historical Windows run remains **FAILED: 286 passed, 1 failed, 1 POSIX-only skip**. The failed test took 7.895 seconds and failed during its first `issueMcpClient()` call while protecting a synthetic temporary registry. The failure preceded the test's broad-ACL `icacls` assertions and only the generic secure-registry error was retained. The original PowerShell exception and stdout/stderr are unavailable, so the old cause remains **NOT VERIFIED**.

On the current source, the same ACL test was selected once with the exact-name filter:

```powershell
node --import tsx --test --test-concurrency=1 `
  --test-name-pattern="^Windows MCP client registries reject ACL grants to other accounts$" `
  tests/mcp.test.ts
```

The focused test **PASSED 1/1**, exit 0: 17.852 seconds for the test and 18.696 seconds for the outer command on Node v24.14.1 / Windows `10.0.26300.0`. The `tests/mcp.test.ts` hooks secured a synthetic `os.tmpdir()` fixture, built the test-only CLI bundle, issued/read a synthetic client, exercised the file and parent ACL rejection assertions, removed those grants and completed fixture cleanup. No real registry or credentials were used. HEAD remained unchanged. The runner retained only safe TAP summary fields; it did not retain raw process output, paths, SIDs or PowerShell invocation telemetry. The structured result and scope note are in [`reproduction-run-1.json`](../evidence/ultimate-stage7/windows-acl-reproduction-20261208/reproduction-run-1.json) and [`checkpoint-note.md`](../evidence/ultimate-stage7/windows-acl-reproduction-20261208/checkpoint-note.md).

This current-source focused pass shows that the case did not reproduce on this run. It does not identify the cause of the older failure, replace its **FAILED** status, or establish full-suite stability. No `npm run check`, complete Node/MCP suite, production build or browser suite was run for this follow-up. The prior complete-suite result remains failed, and Stage 7 remains **IN PROGRESS**. The safe reproduction record was pushed in evidence commit `d3681cfce303e120b04a0ec45599d00134337684`; this report is updated separately.

If a later isolated run fails, retain only the fixed safe error category, process exit/signal classification, test phase, elapsed time and output byte count. Do not log the underlying command, registry path, SID, credentials or raw PowerShell/Node stdout or stderr. A passing isolated rerun is not a reason to rerun or reclassify the historical full suite; broaden verification only after a concrete defect or required acceptance boundary justifies it.
