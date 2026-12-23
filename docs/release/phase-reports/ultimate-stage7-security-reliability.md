# ThreadPack stage 7 security and reliability checkpoint

Date: 2026-11-29

Candidate branch: `release-candidate/third-round-stage5-baseline`

Starting candidate HEAD: `f08bbeb963001307bca6e4593cfd1e758fbfe269`

Source commit: `437065946770a30b40a6c009ad8b0f83eff3e14a`

Test and compatibility commits: `c670acf777ef11985e023eb8c16dcff91f2b4abc`, `3a69998fac16d7533f031cafa7cc491f0de585b5`, `9341c54ac02b4b3e883e5bd5aaab0946af3501b9`, `0752c5d01ba8006f1f4d20ab67795a5608cf6f9c`

Status: **IN PROGRESS**. This checkpoint closes one verified browser-policy defect and records the broader audit boundary. It is not Stage 7 completion.

## Finding and change

The production HTML CSP restricted `connect-src` to same-origin and a local Vite WebSocket, while the optional memory-extraction UI accepts user-selected HTTPS endpoints. A Chromium test against a locally intercepted `https://threadpack-ai.example.invalid/v1/chat/completions` request showed `fetch` blocked by CSP and the Playwright route handler was never reached.

The production CSP allows HTTPS connections and HTTP only for localhost and IPv4 loopback hosts, while preserving the existing default-deny policy for scripts, workers, images, fonts, forms, and objects. A later Linux run found that Chromium rejects the CSP source expression `http://[::1]:*`. The follow-up changed it to `http://[::1]`, but a current-source Chromium startup check still reports that expression as invalid. The IPv6 source has now been removed, and endpoint validation rejects HTTP URLs using literal IPv6 loopback. `localhost` and IPv4 loopback retain their configured-port support. The browser regression checks the policy and asserts that startup emits no invalid-source warning. The AI feature continues to require the explicit user opt-in, selected conversations, validated endpoint, and explicit submit action. Remote redirects remain rejected and browser credentials remain omitted. The browser test uses an `.invalid` HTTPS endpoint intercepted locally, so no external service receives test data.

## Validation

| Validation | Result |
| --- | --- |
| `npm run check` | VERIFIED, exit code 0 |
| `npm test` | VERIFIED, 262 passed, 0 failed, 0 skipped |
| `npm run build` | VERIFIED, single-file web and CLI builds completed |
| Remote-shaped AI endpoint with prior production CSP | VERIFIED reproduction, fetch blocked and route interception count 0 |
| AI extraction browser regression on Chromium | VERIFIED, 1/1 passed |
| AI extraction browser regression on Firefox | VERIFIED, 1/1 passed |
| AI extraction browser regression on WebKit | VERIFIED, 1/1 passed |
| Current-source CSP syntax and loopback endpoint compatibility | VERIFIED, production policy omits the browser-invalid IPv6 source and no invalid-source warning is emitted on Chromium, Firefox, or WebKit; localhost and IPv4 loopback HTTP are accepted, while IPv6 loopback HTTP is rejected |
| Ubuntu validation after the final CSP correction | NOT VERIFIED, the current CSP/endpoint change was not rerun on Linux |
| `npm audit --audit-level=high` | VERIFIED, zero known vulnerabilities reported |
| `npm audit --omit=dev --audit-level=high` | VERIFIED, zero known production vulnerabilities reported |
| ZIP entry-count and expansion-bomb bounds | VERIFIED, 257 entries rejected; a 102,454-byte archive declaring 104,857,601 expanded bytes was rejected before decompression |
| Windows 100 MiB project persistence/search | VERIFIED, one synthetic sample on Chromium, Firefox and WebKit |
| Ubuntu 26.04 WSL2 typecheck/unit/build/audits | VERIFIED, typecheck and build passed; 262/262 unit tests; both audits reported zero vulnerabilities |
| Ubuntu 26.04 WSL2 project-memory and MCP shared-state E2E | VERIFIED, Chromium 24/24, including the no-invalid-CSP-source assertion |
| Ubuntu 26.04 WSL2 large-project E2E | VERIFIED, 104,845,392-byte input and 104,871,301-byte saved revision survived reload and deep search |
| Forced process termination, disk-full recovery, multi-hour operation, Windows ACL behavior | NOT VERIFIED at this initial checkpoint; the registry ACL subset is verified in the later Windows ACL checkpoint below |

The remote-shaped endpoint resolves to `.invalid` and is intercepted by Playwright. No test request was sent to an external service. The earlier Linux run verified removal of the wildcard-port source but did not catch Chromium's warning for the default-port IPv6 source. The current-source Chromium, Firefox, and WebKit regression verifies the corrected policy, and the endpoint validator rejects IPv6 HTTP URLs.

## Large-project measurements

The existing large-persistence browser test generated a 104,845,392-byte source and verified a 104,871,301-byte saved revision after reload and search. Timings are one sample per browser on the listed Windows or Ubuntu 26.04 WSL2 host with a local production preview. They are observations, not acceptance thresholds.

| Browser | Cold page start | Navigation | Import and parse | Project persistence | Reload | Search to result | Renderer JS heap after import/search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Chromium | 391 ms | 192 ms | 3.05 s | 3.10 s | 191 ms | 3.07 s | 11.9 MB / 11.9 MB |
| Firefox | 661 ms | 541 ms | 3.32 s | 4.46 s | 295 ms | 2.05 s | unavailable |
| WebKit | 237 ms | 195 ms | 2.94 s | 5.28 s | 682 ms | 2.30 s | unavailable |
| Ubuntu Chromium | 442 ms | 237 ms | 4.04 s | 6.51 s | 316 ms | 3.03 s | 11.2 MB / 11.2 MB |

`performance.memory` was available in Chromium on both Windows and Ubuntu and measures the page renderer's JavaScript heap, not total browser or worker-process memory. Firefox and WebKit did not expose it in the test context. These single samples do not establish long-run stability, peak memory, or a cross-device target.

## Broader security findings

- **P1 external-client boundary remains open.** WorkBuddy 5.11.3's read-only ThreadPack model request was accompanied by a built-in workspace-root action outside the synthetic test authorization. The final response said the default workspace was empty, but execution of the directory read is not independently verifiable. No further WorkBuddy model calls were made. See `docs/release/phase-reports/ultimate-stage6-workbuddy-readonly-validation.md`.
- **P2 CSP tradeoff.** Supporting a user-configured HTTPS endpoint requires `connect-src https:`. The app sends data only through its explicit AI flow, but an application-script compromise could use the broader network allowance. A nonce/hash-based inline-script policy is not implemented because the production bundle is single-file and currently requires inline script/style allowances.
- **P2 IPv6 local endpoint compatibility.** Chromium rejects the IPv6 loopback source expression in the production CSP. ThreadPack therefore rejects HTTP endpoints using `[::1]`. Use `localhost` or `127.0.0.1` for local HTTP endpoints. HTTPS remains available for validated endpoints.
- **P2 Windows client-config permissions.** The later Windows checkpoint enforces ACLs for ThreadPack's registered-client registry. The separate WorkBuddy/client config can still contain a bearer token and is governed by that client's directory ACL, which ThreadPack does not inspect.
- **NOT VERIFIED at the initial checkpoint.** Peak decompression memory for complex/malformed archives, process-kill and disk-full recovery, multi-hour sessions, and Windows ACL behavior had not been measured. The final Windows checkpoint below verifies registry file and parent-directory ACL rejection. Windows ACLs on third-party client configuration remain outside that test. Linux Chromium passed the project-memory/shared-state suite and the 100 MiB persistence flow. Linux performance has only one sample and no baseline target. The tested ZIP cases cover entry count and declared expansion size limits.

At the time of the initial read-only WorkBuddy run, its temporary `mcp.json` and synthetic test directory had been removed after hash verification. A later candidate-write follow-up restored a temporary config and data directory. Their current status is recorded in the Stage 6 follow-up and revocation checkpoint below; the earlier cleanup statement describes only that first run.

## Evidence files

- `docs/release/evidence/ultimate-stage7/csp-remote-endpoint-reproduction.txt` records the pre-fix production-browser reproduction against a locally intercepted `.invalid` endpoint.
- `docs/release/evidence/ultimate-stage7/csp-remote-ai-chromium-e2e.txt`
- `docs/release/evidence/ultimate-stage7/csp-remote-ai-firefox-e2e.txt`
- `docs/release/evidence/ultimate-stage7/csp-remote-ai-webkit-e2e.txt`
- `docs/release/evidence/ultimate-stage7/csp-typecheck.txt`
- `docs/release/evidence/ultimate-stage7/csp-unit-tests-redacted.txt` records 261/261 tests. The committed copy redacts the test-only secret sentinel; the raw output remains in the ignored local `raw/` directory.
- `docs/release/evidence/ultimate-stage7/csp-production-build.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-typecheck.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-unit-tests-redacted.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-production-build.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-chromium-e2e.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-firefox-e2e.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-webkit-e2e-final.txt`
- `docs/release/evidence/ultimate-stage7/ipv6-csp-typecheck.txt`, `ipv6-csp-unit-tests-redacted.txt`, and `ipv6-csp-production-build.txt`
- `docs/release/evidence/ultimate-stage7/npm-audit-all.txt`
- `docs/release/evidence/ultimate-stage7/npm-audit-production.txt`
- `docs/release/evidence/ultimate-stage7/linux-environment-redacted.txt`
- `docs/release/evidence/ultimate-stage7/linux-runtime-sha256.txt`
- `docs/release/evidence/ultimate-stage7/linux-node-version.txt`
- `docs/release/evidence/ultimate-stage7/linux-npm-ci.txt`
- `docs/release/evidence/ultimate-stage7/linux-typecheck.txt`
- `docs/release/evidence/ultimate-stage7/linux-unit-tests-redacted.txt` records 262/262 tests. The committed copy redacts a test-only sentinel; the original run log remains in the ignored local `raw/` directory.
- `docs/release/evidence/ultimate-stage7/linux-production-build.txt`
- `docs/release/evidence/ultimate-stage7/linux-npm-audit-all.txt`
- `docs/release/evidence/ultimate-stage7/linux-npm-audit-production.txt`
- `docs/release/evidence/ultimate-stage7/linux-final-typecheck.txt`, `linux-final-unit-tests-redacted.txt`, `linux-final-production-build.txt`, `linux-final-npm-audit-all.txt`, and `linux-final-npm-audit-production.txt` are the exact-candidate checks rerun after the initial IPv6 CSP change. The current-source follow-up above records the subsequent removal of the still-invalid source expression.
- `docs/release/evidence/ultimate-stage7/linux-playwright-install-chromium.txt`
- `docs/release/evidence/ultimate-stage7/linux-playwright-install-chromium-retry.txt` records initial Playwright CDN download resets. The final run used a direct official Google Storage headless-shell archive, verified against Google object MD5 metadata, and unpacked required libraries into a temporary directory without changing system packages.
- `docs/release/evidence/ultimate-stage7/linux-chromium-dependency-download-final.txt`, `linux-chrome-headless-integrity.txt`, and `linux-cft-chrome-version.txt` record the verified temporary browser/runtime setup.
- `docs/release/evidence/ultimate-stage7/linux-project-memory-mcp-e2e.txt` records 24/24 Linux Chromium project/memory/MCP cases, including the CSP-source validity assertion.
- `docs/release/evidence/ultimate-stage7/linux-large-project-e2e.txt` records the Linux large-project reload/search test and measured values.
- `docs/release/evidence/ultimate-stage7/linux-project-memory-mcp-e2e.txt` and `linux-large-project-e2e.txt` record the exact-candidate 24/24 project/MCP suite and large-persistence test after the CSP syntax correction.
- `docs/release/evidence/ultimate-stage7/linux-final-runtime-sha256.txt`, `linux-final-node-version.txt`, `linux-final-npm-ci.txt`, `linux-final-typecheck.txt`, `linux-final-unit-tests-redacted.txt`, `linux-final-production-build.txt`, and `linux-final-npm-audit-*.txt` are the exact-candidate Linux checks on commit `0752c5d`.
- `docs/release/evidence/ultimate-stage7/linux-project-memory-mcp-e2e.txt` and `linux-large-project-e2e.txt` were rerun from that exact source snapshot. They include the AI endpoint CSP-source assertion and the 100 MiB persistent snapshot measurement.
- `docs/release/evidence/ultimate-stage7/linux-csp-chromium-e2e.txt` records the initial Linux AI endpoint smoke test. The final 24-test run also contains and passes that AI extraction case with the CSP-source assertion.
- `docs/release/evidence/ultimate-stage7/stage7-security-unit-tests-redacted.txt` records the final 262/262 Node test run, including the ZIP-limit cases. The committed copy redacts a test-only sentinel; the original raw output remains in the ignored local `raw/` directory.
- `docs/release/evidence/ultimate-stage7/large-project-performance-chromium-final.txt`
- `docs/release/evidence/ultimate-stage7/large-project-performance-firefox-final.txt`
- `docs/release/evidence/ultimate-stage7/large-project-performance-webkit-final.txt`

## Files

- `index.html` widens `connect-src` to support the documented endpoint flow while retaining loopback-only HTTP.
- `tests/browser/project-memory.spec.ts` routes the AI extraction fixture through a remote-shaped HTTPS origin to exercise production CSP.
- `tests/browser/project-large-persistence.spec.ts` records one-sample cold/hot load, import, persistence, search, and renderer-heap measurements without changing its integrity assertions.
- `tests/worker.test.ts` rejects archives that exceed entry-count and declared expanded-size limits.
- `docs/security/threat-model.md` records assets, actors, controls, and unverified areas.
- `docs/security/trust-boundary.md` records instruction/data, fact/evidence, client/storage, and AI endpoint boundaries.
- `docs/release/evidence/ultimate-stage7/` holds the current checkpoint's test and audit logs.

## Shared update inbox permission recovery checkpoint

The project library previously treated loss of read permission on the candidate inbox as a project shared-state permission failure, and exposed no way to restore the inbox handle after reload. The app now tracks `inboxPermissionRequired` separately from the project snapshot's read/write state. The inbox panel names the affected file and offers a specific restore-access action. That action re-requests read access from the saved inbox handle, imports newly appended records through the existing validation and idempotency path, then refreshes candidate and task state.

| Validation | Result | Evidence |
| --- | --- | --- |
| TypeScript type check | VERIFIED, exit code 0 | `inbox-permission-typecheck.txt` |
| Full Node test suite | VERIFIED, 262 passed, 0 failed, 0 skipped | `inbox-permission-unit-tests.txt` |
| Chromium shared-state, project, memory, coordination and MCP E2E | VERIFIED, 34 passed, 0 failed, single worker | `inbox-permission-browser-e2e.txt` |
| Production web and CLI build | VERIFIED, exit code 0 | `inbox-permission-production-build.txt` |
| Permission expiration, reload, reauthorization, newly written candidate import and pending review state | VERIFIED in the browser permission simulator backed by OPFS | The E2E creates a project-scoped test client, writes an evidence-bound candidate to a separate inbox, changes the saved inbox permission to `prompt`, reloads, restores access, and observes one pending proposal |
| Native Windows picker permission UI and OS ACL behavior | NOT VERIFIED | Browser automation simulates File System Access permission changes and does not exercise Windows' native authorization dialog |
| WorkBuddy consumption of a refreshed shared snapshot | NOT VERIFIED | The WorkBuddy configuration remained bound to the static synthetic backup during the attempted real-client flow |

The permission regression uses a synthetic fixture and local MCP subprocess only. It does not transmit data to a real AI endpoint. The browser permission adapter is test code and does not change production permission policy. The full test runs also retain the existing project conflict, backup recovery, signature verification, MCP authorization and context trust assertions.

This closes a browser-level local inbox recovery gap. Stage 7 remains **IN PROGRESS** because real disk-full recovery, multi-hour operation, exhaustive crash-boundary fault injection, and Windows client-configuration ACL behavior remain NOT VERIFIED. The independent P1 WorkBuddy local-file boundary finding remains open under Stage 6.

## MCP inbox stale-lock recovery checkpoint

Cross-process MCP inbox locks now remove a lock immediately when its recorded owner PID is confirmed dead. Locks whose metadata is incomplete are preserved during a 2-second creation grace period, then reclaimed if they remain ownerless. This balances recovery after a creator exits between `open('wx')` and writing PID metadata against avoiding a race with a concurrent lock creator. One regression starts and terminates a child process, then constructs its recent dead-PID lock state together with an unterminated partial JSONL tail, as would remain after interrupted append. The next request recovers the partial tail, submits an evidence-bound candidate, and verifies exactly one complete newline-terminated JSONL record, stale-lock removal, and a byte-for-byte unchanged project backup. A second regression uses a recent malformed lock with an aged mtime to verify recovery after the metadata grace period. The pre-existing concurrency regression additionally submits the same idempotency key from eight concurrent MCP subprocesses and verifies one appended record and seven deduplicated results.

| Validation | Result | Evidence |
| --- | --- | --- |
| TypeScript type check | VERIFIED, exit code 0 | `inbox-lock-typecheck.txt` |
| Full Node suite including Windows ACL, stale-lock, malformed-lock, and concurrent-submission coverage | VERIFIED, 264 passed, 0 failed | `inbox-lock-unit-tests.txt` |
| Production web and CLI build | VERIFIED, exit code 0 | `inbox-lock-production-build.txt` |
| Chromium project/MCP/shared-state/coordinator/memory E2E after lock change | VERIFIED, 34 passed | `inbox-lock-browser-e2e.txt` |

These regressions verify detection of an exited PID, recovery of a partial JSONL tail, and delayed recovery of incomplete lock metadata after the configured grace interval. Later inbox persistence fault injection separately covers synthetic partial-write ENOSPC and sync/close errors. The tests do not exhaust real disk space, simulate an operating-system crash at every possible instruction boundary, or cover multi-hour process survival. Stage 7 remains **IN PROGRESS**.

The existing inbox idempotency/concurrency test was increased from two to eight simultaneous MCP subprocesses sharing the same inbox. All eight calls succeed, exactly one record is appended, one response reports `pending`, and seven report `already-submitted`. The focused regression passed 1/1 after the change. This expands contention coverage without removing prior lock, retry, interrupted-response, project-isolation, or assertion checks.

## Windows MCP client registry ACL verification

The candidate now verifies Windows access control lists on both the registered-client registry file and its parent directory. ACLs must be owned by the current user, grant the current user full control, and contain no allow entries for other identities beyond SYSTEM and built-in Administrators. Existing registries under a broadly writable/readable inherited directory fail closed. Newly created registry files have their DACL protected and explicitly limited before any token hash is written. Registry reads, client issue/rotate/revoke, and MCP authentication enforce the check. The CLI does not tighten an existing parent directory automatically, because changing that directory could affect unrelated files. Store registries in a dedicated user-protected directory.

The Windows-only regression creates the test root with a protected ACL, verifies issue/list, adds an `Authenticated Users` modify grant to the parent directory and confirms reads and new registry issuance fail, removes the added grant, then adds an `Authenticated Users` read grant to the registry file and confirms reads fail until that grant is removed. The test cleans up both temporary ACL grants in `finally` blocks. A prior read-only ACL inspection found the real temporary WorkBuddy config directory grants `CodexSandboxUsers` read access and the D: synthetic test directory grants `Authenticated Users` modify access. The temporary WorkBuddy credential is already revoked; no active ThreadPack MCP process remains. The config file itself remains outside the restricted-registry check and its bearer-token ACL is NOT VERIFIED by ThreadPack.

A live-session regression additionally starts a persistent authenticated MCP stdio server, verifies tool discovery, broadens the registry file ACL while that process is still running, and confirms the next request is rejected. After the added ACE is removed, the same session authenticates successfully again; subsequent credential revocation is also enforced. This verifies that cached ACL checks notice file change metadata and that an active session revalidates registry access after a permissions change. The standalone result is `windows-live-registry-acl-session.txt`.

| Validation | Result | Evidence |
| --- | --- | --- |
| Windows registry and parent-directory ACL regression | VERIFIED on Windows | `windows-registry-acl-regression.txt`; included in the final 264-test suite |
| ACL change during a live MCP session | VERIFIED on Windows | `windows-live-registry-acl-session.txt`; next request denied after ACL broadening and accepted again after the test ACE is removed |
| Reject broad directory grant before creating registry or lock | VERIFIED on Windows | The ACL regression grants `Authenticated Users` modify access to the protected test root, then verifies issue fails and no registry or lock file is created |
| Reject broad registry file read grant | VERIFIED on Windows | The ACL regression adds an `Authenticated Users` read ACE and verifies list fails until the ACE is removed |
| Existing user WorkBuddy configuration ACL | NOT VERIFIED by ThreadPack registry policy | The JSON config is external client configuration and is not the registry. Its path was inspected read-only in the local acceptance session and has inherited `CodexSandboxUsers` read access |
| Broad D: test directory ACL | FAILED against new registry requirement | The directory inherited `Authenticated Users` modify permission. It is unsuitable for new local registry issuance until placed in a protected per-user directory |

This closes the previously unverified Windows ACL behavior for ThreadPack's client registry on the tested Windows host. It does not secure the separate client config, protect against malicious processes running as the same user, or repair existing broad parent directories. POSIX registry mode checks on Ubuntu WSL2 and the named-user ACL mode projection are verified in the later checkpoint below; other filesystem-specific ACL behavior remains unverified.

At the final Windows ACL checkpoint, typecheck, **264/264** Node tests, production web/CLI build, the Windows ACL regression 1/1, and Chromium project/shared-state/coordinator/memory E2E **34/34** passed. After the lock-recovery test was extended to cover a malformed lock with an aged mtime, the current Windows candidate workspace passed typecheck, **265/265** Node tests, and production web/CLI build. The 34-case browser regression remains scoped to the project/shared-state, task-coordination and memory flows; inbox lock recovery is exercised by Node tests. The current full-test and build summaries are `inbox-lock-unit-tests.txt` and `inbox-lock-production-build.txt`.

At the eight-client contention checkpoint, the full suite passed 263/263 with typecheck and production web/CLI build passing. The current final counts below include the subsequent Windows ACL regression.

## Final Windows ACL candidate verification

The test harness now places browser-E2E MCP client registries in dedicated temporary directories with protected test-only ACLs. This allows the same ACL enforcement used by product clients to stay enabled during shared-state and task-coordination E2E tests.

On the final ACL candidate, the Windows-only registry ACL regression passes 1/1, and a live MCP session rejects registry ACL broadening before accepting requests again after ACL restoration. Full typecheck passes, the full Node suite passes **264/264**, and the web/CLI production build succeeds. The complete Chromium project library, project memory, shared-state, task coordination and MCP suite passes **34/34** after the test fixture directory was protected. Detailed results are in `docs/release/evidence/ultimate-stage7/windows-acl-final-typecheck.txt`, `windows-acl-final-unit-tests.txt`, `windows-acl-final-production-build.txt`, `windows-acl-browser-e2e.txt`, `windows-registry-acl-regression.txt` and `windows-live-registry-acl-session.txt`.

The ACL check covers the Windows-hosted ThreadPack registry and its immediate parent directory. The local WorkBuddy `.workbuddy` directory grants `CodexSandboxUsers` read access to the client configuration, and the D: synthetic acceptance directory grants `Authenticated Users` modify access. A registry in those broad directories now fails closed. The current WorkBuddy JSON configuration was changed to call a local wrapper and contains no bearer-token environment value. The token resides in a separate protected user directory, but WorkBuddy's own full-access mode remains outside ThreadPack ACL enforcement. Stage 6 retains the P1 WorkBuddy local-file boundary finding, and Stage 7 does not claim system-wide ACL coverage.

## Ubuntu 26.04 WSL2 exact-source validation

The Linux validation source was archived from candidate commit `fcbfb7728eb25df3d41f898273fce8e149ec96ac`, which is the source containing the Windows registry ACL implementation, inbox recovery and lock-recovery changes. The checkout was exported with `git archive` and extracted to `/tmp/threadpack-linux-candidate`; dependencies and browser libraries were installed/extracted in temporary WSL directories only. Node.js 24.14.1 was downloaded from nodejs.org and verified against its official `SHASUMS256.txt`.

`npm ci` installed 178 locked packages and reported zero known vulnerabilities. TypeScript checking passed. The full Node suite passed 263/264 with zero failures and one expected skip for the Windows-only MCP ACL regression. The single-file web and CLI production builds passed. The Linux Chromium shared-state, project-coordination, project-library and memory E2E suite passed 34/34 using Google Chrome for Testing headless shell 159.0.8154.6. Playwright's CDN downloads reset in this WSL network, so the browser archive was downloaded from the official Google Storage object and its 131,851,262-byte size and MD5 matched the object's metadata. Required libraries were extracted from Ubuntu packages to `/tmp` without installing packages into the WSL system.

| Linux validation | Result | Evidence |
| --- | --- | --- |
| OS and Node runtime | VERIFIED, Ubuntu 26.04 WSL2, Node 24.14.1, npm 11.11.0 | `docs/release/evidence/ultimate-stage7/linux-fcb-runtime.txt` |
| Candidate source | VERIFIED, `fcbfb7728eb25df3d41f898273fce8e149ec96ac` | `linux-fcb-runtime.txt`, source archive in the local validation workflow |
| Locked dependency installation | VERIFIED, 178 packages, 0 reported vulnerabilities | `linux-fcb-package-install.txt` |
| TypeScript check | VERIFIED, exit code 0 | `linux-fcb-typecheck.txt` |
| Full Node suite | VERIFIED, 263 pass, 0 fail, 1 Windows-only skip | `linux-fcb-unit-tests.txt` |
| Web and CLI production build | VERIFIED, exit code 0 | `linux-fcb-production-build.txt` |
| Chromium browser archive | VERIFIED against official Google Storage size and MD5 metadata | `linux-fcb-chromium-browser.txt` |
| Project, shared-state, coordination and memory browser suite | VERIFIED, 34/34 | `linux-fcb-browser-e2e.txt` |

This earlier Linux run verifies source commit `fcbfb7728eb25df3d41f898273fce8e149ec96ac`; it does not include later inbox persistence fault-injection and POSIX parent-directory validation changes. Windows ACL-specific behavior is verified on Windows and correctly skipped on Linux. At the time of this source snapshot, POSIX registry permission behavior was NOT VERIFIED. Current-source Linux results are recorded in the follow-up below. The evidence summary checksums are in `docs/release/evidence/ultimate-stage7/linux-fcb-SHA256SUMS.txt`.

## MCP inbox persistence fault-injection follow-up

### Scope

The inbox append path was fault-injected in isolated temporary fixtures. No user files or external clients were used. A preload hook wrapped Node's `fs/promises` handles only when the opened file path exactly matched the temporary inbox or lock file. It generated one-shot `ENOSPC` after a partial write, `EIO` on `sync()` after a complete write, and `EIO` on closing the temporary lock handle after the append.

The lock cleanup now attempts to unlink the lock path even when closing the lock handle throws. The original close error is still reported and the append status is not returned as success. Source and test commit `69f31256e1016dc99d12983cfc72b81771712aec`. This follow-up was subsequently included with POSIX parent validation in `2c1985a7b5fddc63f4b36f3254233c23946d37c0`.

### Validation

| Validation | Result |
| --- | --- |
| Partial JSONL append followed by synthetic `ENOSPC` | **VERIFIED**. First RPC returns an error. The lock is removed. Retrying the same idempotency key truncates the incomplete tail and appends one complete record with status `pending`. The project backup remains byte-identical. |
| Complete JSONL append followed by synthetic `fsync()` `EIO` | **VERIFIED**. First RPC returns an error. The lock is removed. Retrying the same idempotency key reports `already-submitted`, does not change the inbox bytes, and leaves the project backup byte-identical. |
| Lock handle close failure after append | **VERIFIED**. The caller receives an error, lock cleanup is still attempted, and a retry recognizes the already-appended candidate without duplicating it. |
| Focused fault-injection tests | **VERIFIED**, 3/3 passed. |
| `npm run check` | **VERIFIED**, exit code 0. |
| `npm test` | **VERIFIED**, 268 passed, 0 failed, 1 POSIX-only ACL test skipped on Windows. |
| `npm run build` | **VERIFIED**, production web and CLI build passed. |
| MCP browser regressions | **VERIFIED**, Chromium 3/3 for task claim/review, shared project update and inbox permission restore. |

Raw test summaries, browser results, and the SHA-256 manifest are in `docs/release/evidence/ultimate-stage7/inbox-persistence-faults/`.

### Remaining boundary

The fault hook simulates write, sync and close errors on disposable fixture files. It does not exhaust the physical disk, emulate filesystem/controller cache behavior, terminate the OS or kill the process at every instruction boundary. Those failure modes remain **NOT VERIFIED**. Stage 7 remains **IN PROGRESS**, and the existing WorkBuddy local-file boundary P1 remains open under Stage 6.

## POSIX MCP client registry permission checkpoint

Source commit: `2c1985a7b5fddc63f4b36f3254233c23946d37c0`.

On Ubuntu 26.04 WSL2, the candidate runtime source was copied into an isolated `/tmp` directory from this commit, including the inbox fault-injection changes from `69f31256e1016dc99d12983cfc72b81771712aec`. The Linux copy hashes match the Windows candidate for `cli/mcp-client-registry.ts`, `tests/mcp.test.ts`, and `package-lock.json`; details are in `linux-source-file-hashes.txt`. Node.js 24.14.1 was downloaded from the official Node distribution and checked against its published SHA-256 manifest. `npm ci --no-audit --no-fund` installed the locked dependencies.

At the source checkpoint described here, the registry rejected an existing registry file and a new registry path when the immediate parent directory exposed group/other permission bits. Reads checked the parent directory before and after opening the registry; POSIX reads also checked the file mode, and POSIX writes checked the parent around atomic replacement. Ancestor directories above that configured parent were outside that checkpoint's policy. The follow-up below extends the implementation; it does not retroactively change the recorded checkpoint test evidence.

A Linux test creates a registry in a private temporary directory, changes the directory to mode `0733`, and verifies listing and new issue operations fail without changing the existing registry or creating a new one. Restoring the directory to `0700` permits registry access again. The manual ACL probe writes a POSIX ACL xattr with a named-user grant to the registry parent and another to the registry file. On the tested Ubuntu WSL2 `/tmp` tmpfs, the Linux mode projection widens to `0730` and `0640`; the CLI rejects the broad parent and file permissions. Restoring parent `0700` and file `0600` permits listing. This establishes behavior only for the tested Ubuntu WSL2 tmpfs mode projection, not every filesystem or ACL implementation.

| Platform / check | Result | Evidence |
| --- | --- | --- |
| Windows 11, Node 24.14.1 | **VERIFIED**, current candidate `afc55bb6cb92fb3273f9fbe606c7c28b7dc5d9b5` typecheck, `npm test` 268 passed and 1 POSIX-only test skipped, production build, Chromium MCP E2E 11/11 | `windows-type-check.txt`, `windows-unit-tests-20261201.txt`, `windows-production-build.txt`, `chromium-project-mcp-e2e.txt` |
| Ubuntu Node distribution SHA-256 | **VERIFIED**, Node 24.14.1 tarball matched the official `SHASUMS256.txt` | `linux-runtime-check.txt` |
| Locked Linux dependency installation | **VERIFIED**, npm ci added 178 packages | `linux-npm-ci.txt` |
| Ubuntu 26.04 WSL2, Node 24.14.1, npm 11.11.0 | **VERIFIED**, typecheck, 268 passed and 1 Windows-only ACL test skipped, production build | `linux-type-check.txt`, `linux-unit-tests.txt`, `linux-production-build.txt` |
| POSIX parent-directory mode regression | **VERIFIED**, 1/1 passed | `linux-posix-parent-mode-test.txt` |
| Named-user POSIX ACL projection for file and parent | **VERIFIED** on the tested Ubuntu WSL2 `/tmp` tmpfs | `linux-posix-acl-registry.txt` |
| Real WorkBuddy/client configuration ACL | **NOT VERIFIED**, external client configuration remains outside this registry policy | See the Stage 6 report |
| Other filesystem-specific POSIX ACL behavior | **NOT VERIFIED** | Not exercised |
| Ancestor directory permissions above the configured immediate parent, at this checkpoint | **NOT VERIFIED** | Follow-up implementation and its validation boundary are recorded below |
| Same-OS-user process isolation | **NOT VERIFIED** | Outside the local registry boundary |

Evidence and SHA-256 manifest are in `docs/release/evidence/ultimate-stage7/inbox-persistence-faults/`. This checkpoint does not verify third-party client configuration ACLs, ancestor directories above the configured parent, other filesystem ACL semantics, same-user process isolation, real disk exhaustion, OS crashes, or arbitrary process termination timing. Stage 7 remains **IN PROGRESS**. Stage 6's WorkBuddy P1 local-file access boundary remains open.

## Registry ancestor directory boundary follow-up

Implementation added after `cac8e4d` on `release-candidate/third-round-stage5-baseline`; runtime regression validation remains pending. The configured registry path is resolved through its canonical parent on POSIX before lock, read, and write operations. POSIX validation checks the full directory chain: the registry's immediate parent must remain private and owned by the current UID; ancestors must be root/current-user-owned and not group/other-writable, except sticky shared directories whose next child is owned by root or the current UID. Directory identities, owners, and mode bits are rechecked across reads, lock creation, and atomic writes. Windows validation retains the strict immediate-parent ACL policy and additionally rejects reparse-point ancestors, untrusted ancestor owners, and non-trusted allow ACEs that grant file creation, deletion, ACL changes, or ownership changes; effective read/traverse-only access on ancestors remains acceptable.

Regression coverage now includes POSIX writable ancestors, sticky temporary ancestors, canonicalized directory aliases, root-run foreign-owner directories, Windows read-only ancestor grants, write-only/create-file grants, and modify grants. `npm run check` passes on the current Windows checkout. A read-only PowerShell evaluation of the Windows directory ACL rule reports a private user-owned profile directory as secure. The targeted `tests/mcp.test.ts` run on this workstation is **NOT VERIFIED** (11 passed, 14 failed, 2 skipped): registry setup under the existing D: temp hierarchy is correctly rejected because `D:\` grants `Authenticated Users` Modify, so the Windows ACL regression did not reach its fixture assertions. The security check was not weakened to bypass that inherited ACL. A CI runner with a protected temporary path or an isolated POSIX run is still needed to validate these regressions end to end.

The checks reduce exposure to untrusted ancestor replacement but do not bind all Node filesystem operations to a directory handle; a privileged or same-user actor able to swap and restore ancestors during an operation remains outside the proven guarantee. The real WorkBuddy configuration ACL and Stage 6 local-file P1 remain open. Stage 7 remains **IN PROGRESS**.

## POSIX ancestor regression execution — 2026-12-20

The focused POSIX registry tests were run from the same D-drive candidate source in Ubuntu WSL, using an isolated Node.js 22.16.0 Linux runtime checked against the official Node SHA-256 manifest. Linux esbuild dependencies and compiled test output stayed in a separate D-drive verification directory; permission fixtures used `/tmp`.

This follow-up satisfies the prior pending POSIX run only; the protected Windows ancestor-ACL runtime remains unverified.

- POSIX registry suite passes **3/3**: group/other parent access is rejected; writable ancestors are rejected while sticky temporary ancestors remain accepted; canonical path aliases are normalized and foreign-owned private parents are rejected.
- This verifies the Linux/POSIX implementation on the tested Ubuntu WSL filesystem only. Windows ancestor ACL integration, other POSIX filesystem ACL projections, full Node/MCP suite and same-user process isolation remain NOT VERIFIED.

## Windows protected-fixture CI wiring — 2026-12-20

The Windows job in .github/workflows/ci.yml now creates a unique ACL-protected directory beneath the hosted runner user's LocalAppData Temp and exports it as THREADPACK_MCP_TEST_ROOT before npm test. tests/mcp.test.ts uses that root for its Windows registry fixtures when the variable is present; local runs without the variable retain the existing system temporary-directory behavior. The workflow checks that only the current user, SYSTEM and Administrators have allow access, and removes only this run-specific fixture beneath the same per-user temp directory in an always-run step. This avoids inheriting the broad D-drive test root that blocked the local fixture without changing TEMP/TMP for subsequent build steps.

The workflow PowerShell blocks parse successfully with the local PowerShell parser, and the focused contract suite passes 15/15. These checks validate workflow structure and textual assertions only, not runtime ACL semantics on GitHub-hosted Windows. The hosted Windows ACL regression has not yet been observed after this wiring change. Until a candidate CI run reports the result, Windows ancestor ACL integration remains **NOT VERIFIED**. The protected directory is a test fixture, not a process sandbox; this does not constrain untrusted PR code or same-user processes on a self-hosted runner.

On 2026-12-21, the single focused packaging-contract case for protected Windows ACL fixture wiring passed **1/1** on the local workstation. This only rechecks workflow fixture variable coverage; it is not a Windows ACL runtime result from the GitHub-hosted runner. Hosted Windows registry and ancestor-ACL integration remains **NOT VERIFIED**.

The same day, the Windows ACL runtime test was also attempted with `THREADPACK_MCP_TEST_ROOT=D:\ThreadPack-Windows-Candidate-20261218\mcp-acl-root`. That isolated directory's direct ACL lists only the current user, SYSTEM and Administrators, but its D-drive/checkout ancestors still fail the production chain check (`ancestorWriteRules=2`). The targeted test failed before reaching its ACL grant assertions. No ACL policy was relaxed; this local failure does not establish a hosted CI result.

## Protected Windows authenticated launcher fixture — 2026-12-23

The focused authenticated launcher probe was rerun with THREADPACK_MCP_PROBE_TEST_ROOT set to a profile directory whose ACL allows only the current user, SYSTEM and Administrators. The synthetic fixture creates a DPAPI CurrentUser credential, protects the registry and credential paths, starts the verified PowerShell launcher with inherited stdio, and reads the protected project snapshot/task packet through the read-only MCP path.

- The focused tsx test command for the Windows authenticated launcher probe passes **1/1** on Windows in 52.8 seconds with the protected profile root.
- This is a positive local DPAPI/stdio/ACL fixture result. It does not verify the full mcp.test.ts ancestor-grant matrix, hosted Windows CI execution, same-user process isolation, third-party client configuration ACLs, or real WorkBuddy/Codex identity and tool use. Those remain **NOT VERIFIED**; the D-drive fixture rejection remains an environment boundary rather than a reason to weaken the production policy.

## Protected Windows registry ancestor matrix — 2026-12-23

The focused Windows registry ACL test was rerun with the same protected profile-root fixture. It exercises an unexpected file grant, a read/traverse-only ancestor grant, ancestor write/create/modify grants, direct-parent grants and direct-file grants. The production code rejects every unsafe case without creating an unsafe registry; the read path may intentionally collapse the internal ancestor diagnostic into the bounded generic secure-access error.

- The focused Windows MCP registry ACL test passes **1/1** with THREADPACK_MCP_TEST_ROOT set to the protected profile root. The test assertion now accepts either the internal ancestor diagnostic or the sanitized generic secure-access error; it does not weaken the security requirement.
- This is local Windows runtime evidence for the targeted matrix. The complete unit suite under hosted Windows CI, other filesystem ACL semantics, same-user process isolation, third-party client configuration ACLs and real WorkBuddy/Codex identity remain **NOT VERIFIED**.
