# ThreadPack stage 7 security and reliability checkpoint

Date: 2026-11-29

Candidate branch: `release-candidate/third-round-stage5-baseline`

Starting candidate HEAD: `f08bbeb963001307bca6e4593cfd1e758fbfe269`

Source commit: `437065946770a30b40a6c009ad8b0f83eff3e14a`

Test and compatibility commits: `c670acf777ef11985e023eb8c16dcff91f2b4abc`, `3a69998fac16d7533f031cafa7cc491f0de585b5`, `9341c54ac02b4b3e883e5bd5aaab0946af3501b9`, `0752c5d01ba8006f1f4d20ab67795a5608cf6f9c`

Status: **IN PROGRESS**. This checkpoint closes one verified browser-policy defect and records the broader audit boundary. It is not Stage 7 completion.

## Finding and change

The production HTML CSP restricted `connect-src` to same-origin and a local Vite WebSocket, while the optional memory-extraction UI accepts user-selected HTTPS endpoints. A Chromium test against a locally intercepted `https://threadpack-ai.example.invalid/v1/chat/completions` request showed `fetch` blocked by CSP and the Playwright route handler was never reached.

The production CSP now allows HTTPS connections and HTTP only for localhost/loopback hosts, while preserving the existing default-deny policy for scripts, workers, images, fonts, forms, and objects. A later Linux run found that Chromium rejects the CSP source expression `http://[::1]:*`. The policy now uses the valid default-port source `http://[::1]`, and endpoint validation rejects custom ports for literal IPv6 loopback URLs while retaining `localhost` and IPv4 loopback custom ports. The browser regression asserts that CSP emits no invalid-source warning. The AI feature continues to require the explicit user opt-in, selected conversations, validated endpoint, and explicit submit action. Remote redirects remain rejected and browser credentials remain omitted. The browser test uses an `.invalid` HTTPS endpoint intercepted locally, so no external service receives test data.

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
| CSP IPv6 loopback source syntax and endpoint compatibility | VERIFIED, invalid-source assertion passes on Chromium, Firefox, WebKit and Ubuntu Chromium; literal IPv6 loopback HTTP accepts default port and rejects custom port |
| `npm audit --audit-level=high` | VERIFIED, zero known vulnerabilities reported |
| `npm audit --omit=dev --audit-level=high` | VERIFIED, zero known production vulnerabilities reported |
| ZIP entry-count and expansion-bomb bounds | VERIFIED, 257 entries rejected; a 102,454-byte archive declaring 104,857,601 expanded bytes was rejected before decompression |
| Windows 100 MiB project persistence/search | VERIFIED, one synthetic sample on Chromium, Firefox and WebKit |
| Ubuntu 26.04 WSL2 typecheck/unit/build/audits | VERIFIED, typecheck and build passed; 262/262 unit tests; both audits reported zero vulnerabilities |
| Ubuntu 26.04 WSL2 project-memory and MCP shared-state E2E | VERIFIED, Chromium 24/24, including the no-invalid-CSP-source assertion |
| Ubuntu 26.04 WSL2 large-project E2E | VERIFIED, 104,845,392-byte input and 104,871,301-byte saved revision survived reload and deep search |
| Forced process termination, disk-full recovery, multi-hour operation, Windows ACL behavior | NOT VERIFIED |

The remote-shaped endpoint resolves to `.invalid` and is intercepted by Playwright. No test request was sent to an external service. The Linux browser regression verifies the production CSP source syntax after the invalid IPv6 wildcard source was removed.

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
- **P2 IPv6 local endpoint limit.** CSP permits literal `http://[::1]` only on the default HTTP port because the browser rejected the wildcard-port form. Custom-port local endpoints should use `localhost` or `127.0.0.1`.
- **P2 Windows local credential permissions.** The MCP registry and config are user-local, but Windows ACL inheritance is not verified by the CLI.
- **NOT VERIFIED.** Peak decompression memory for complex/malformed archives, process-kill and disk-full recovery, multi-hour sessions, and Windows ACL behavior have not been measured. Linux Chromium passed the project-memory/shared-state suite and the 100 MiB persistence flow. Linux performance has only one sample and no baseline target. The tested ZIP cases cover entry count and declared expansion size limits.

The WorkBuddy temporary `mcp.json` and isolated synthetic test directory have been removed after verifying their exact contents and SHA-256 hashes. WorkBuddy retains a disabled cached connector row whose in-app deletion is irreversible and still awaits action-time confirmation. No active ThreadPack service, inbox, or config remains from the test.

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
- `docs/release/evidence/ultimate-stage7/linux-final-typecheck.txt`, `linux-final-unit-tests-redacted.txt`, `linux-final-production-build.txt`, `linux-final-npm-audit-all.txt`, and `linux-final-npm-audit-production.txt` are the exact-candidate checks rerun after the IPv6 CSP fix.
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

This closes a browser-level local inbox recovery gap. Stage 7 remains **IN PROGRESS** because forced process termination, disk-full recovery, multi-hour operation, Windows ACL behavior, and additional fault recovery cases remain NOT VERIFIED. The independent P1 WorkBuddy local-file boundary finding remains open under Stage 6.

## MCP inbox stale-lock recovery checkpoint

Cross-process MCP inbox locks now remove a lock immediately when its recorded owner PID is confirmed dead. Locks whose metadata is incomplete still use the existing age threshold so a concurrent process that just created a lock is not mistaken for a crashed owner. A regression writes a recent lock record with a non-running owner PID, submits an evidence-bound candidate, and verifies the candidate is appended as one newline-terminated JSONL record, the stale lock is removed, and the input project backup remains byte-for-byte unchanged.

| Validation | Result | Evidence |
| --- | --- | --- |
| TypeScript type check | VERIFIED, exit code 0 | `inbox-lock-typecheck.txt` |
| Full Node suite including stale-lock recovery | VERIFIED, 263 passed, 0 failed | `inbox-lock-unit-tests.txt` |
| Production web and CLI build | VERIFIED, exit code 0 | `inbox-lock-production-build.txt` |
| Chromium project/MCP/shared-state/coordinator/memory E2E after lock change | VERIFIED, 34 passed | `inbox-lock-browser-e2e.txt` |

This regression verifies detection of an exited PID represented by a fresh lock record. It does not simulate an operating-system crash at every possible instruction boundary, disk-full errors during fsync, Windows ACL denial, or multi-hour process survival. Stage 7 remains **IN PROGRESS**.

The existing inbox idempotency/concurrency test was increased from two to eight simultaneous MCP subprocesses sharing the same inbox. All eight calls succeed, exactly one record is appended, one response reports `pending`, and seven report `already-submitted`. The focused regression passed 1/1 after the change. This expands contention coverage without removing prior lock, retry, interrupted-response, project-isolation, or assertion checks.

The final test run after the eight-client contention change remains 263/263 with typecheck and production web/CLI build passing. The 34-case Chromium E2E run predates only the test-strengthening change; the production lock code did not change after that browser run. The commit report identifies those evidence scopes explicitly.
