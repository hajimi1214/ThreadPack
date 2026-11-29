# ThreadPack acceptance matrix

This matrix is updated at each product stage. `PASS` denotes direct evidence for the named scope. `NOT VERIFIED` denotes missing platform or external-client evidence.

| Area | Stage 0 | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Current limitation |
| --- | --- | --- | --- | --- | --- | --- |
| TypeScript check | PASS | PASS | PASS | PASS | PASS | Windows host only |
| Node unit and MCP tests | PASS | PASS | PASS, 245 tests | PASS, 247 tests | PASS, 253 tests | Stage 4 candidate regression log in release evidence |
| Production web and CLI build | PASS | PASS | PASS | PASS | PASS | Linux build NOT VERIFIED |
| Chromium E2E | PASS | PASS | PASS, 101 tests across serial groups | PASS, 19/19 | CONDITIONAL, 21 passed and 1 flaky passed on retry | Candidate full-suite first failure and retry retained |
| Firefox E2E | NOT VERIFIED | PASS | CONDITIONAL, capability skips | PASS, 18 pass and 1 capability skip | CONDITIONAL, 19 pass, 1 capability skip, 1 flaky passed on retry | Coordinated task file-handle feature unavailable |
| WebKit E2E | PASS with one capability skip | PASS | CONDITIONAL, capability skips and grouped target-close failure | PASS, 18 pass and 1 capability skip | CONDITIONAL, 17 pass, 1 capability skip, 3 flaky passed on retry | Coordinated task file-handle feature unavailable |
| Trust lifecycle | NOT IN SCOPE | PASS | PASS in targeted tests | PASS in migration/restore coverage | PASS in projection regression | Physical multi-device account transfer NOT VERIFIED |
| Expiration, rejection, supersession and reconsideration | NOT IN SCOPE | NOT IN SCOPE | PASS | PASS in restore/round-trip | PASS across shared projections | Semantic duplicate detection is exact-text normalization |
| Canonical Browser/Markdown/JSON/MCP Context/Tasks projection | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | PASS | Agent handoff client exchange remains manual |
| Filtered incremental context and historical deltas | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | PASS | User must exchange a project-bound baseline file |
| Linux | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | Requires Linux CI or host |
| Backup migration v1-v8 to v9 | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | PASS with generated fixtures | PASS regression | Real-world historic backup corpus NOT VERIFIED |
| v9 manifest tamper and staging rollback | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | PASS | PASS regression | Arbitrary process-kill timing and disk-full recovery NOT VERIFIED |
| Real cross-AI client exchange | NOT VERIFIED | NOT IN SCOPE | NOT IN SCOPE | NOT IN SCOPE | NOT VERIFIED | Planned for stage 9 with authorized clients |

Firefox and WebKit skips are tied to tests requiring local file-handle permission or Chromium Origin Private File System capabilities. Chromium runs those paths. Stage 4 browser runs used CI retry policy, and all flaky retries passed. The first-attempt failures remain recorded in the full logs and are classified as conditional results. Tests were not removed or weakened to obtain these results. Stage 4 detailed evidence is in `docs/release/ultimate-stage4-context-projection-report.md`.

After the Stage 4 export-boundary regression fixes, the context generation, incremental export, and empty-project pack flows each passed 3/3 in Chromium, Firefox, and WebKit. The complete Chromium project-memory suite passed 21 cases and had 1 additional case pass on retry. Detailed candidate logs are under `docs/release/evidence/ultimate-stage4/`.

## Stage 5 collaboration addendum

The current candidate adds least-privilege MCP instance settings. Read and task-list tools are available by default. Candidate submission and task coordination require separate opt-ins plus a fixed client label and exact project ID. The model cannot provide or override the client label in tool arguments. This is local operator configuration, not external-client authentication. See `docs/release/ultimate-stage5-collaboration-report.md` and logs in `docs/release/evidence/ultimate-stage5/`.

## Stage 6 client ecosystem checkpoint

The project-library suite passed 8/8 in Chromium with one worker. A separate 8-worker run had six timeouts under resource contention and is retained. The passing run verifies existing project isolation and backup flows, archive/reload/restore preserving the project ID and saved history, and a local stdio snippet generator that defaults to project-scoped read-only access. The MCP diagnostic test verifies that `threadpack mcp --check` reports an absent inbox without creating it, reports a present empty inbox as valid, enforces project scope and leaves files unchanged. The generated Codex TOML and JSON samples do not edit user config, and only their text/permission combinations were tested. Full Node tests passed 254/254, TypeScript checking and web/CLI production builds passed. Detailed logs and the incomplete-stage report are in `docs/release/evidence/ultimate-stage6/` and `docs/release/phase-reports/ultimate-stage6-client-ecosystem.md`.

The checkpoint does not implement authenticated client identity, client-specific configuration validation, external-client capability detection or durable connection logs. The in-product guide generates manual examples only. Real WorkBuddy, Codex, Claude Code, Linux, Firefox and WebKit behavior remains NOT VERIFIED for this checkpoint. Stage 6 remains IN PROGRESS.

### Stage 6 WorkBuddy candidate-write and follow-up

WorkBuddy 5.11.3 performed a real MCP candidate submission against `synthetic-project-stage6-workbuddy`. The metadata log records the `threadpack_project_submit_update` success and the preserved inbox record contains project/session/version/message identifiers and source fingerprints. The proposal is still pending in `updates.jsonl`. The browser project library had retained an empty `threadpack-live-project.jsonl` inbox handle, so it showed zero pending proposals and did not import the actual candidate. No user acceptance or rejection event occurred. Reading a newer shared snapshot from WorkBuddy is NOT VERIFIED.

The WorkBuddy local-client credential was subsequently revoked. The registry still binds it only to the synthetic project and grants no task coordination. No matching ThreadPack MCP process remains active. The temporary user-level WorkBuddy configuration still references the revoked client because the command tool rejected restoring the file to its original absent state. WorkBuddy's visible full-access mode and an out-of-scope claim that the model wrote to its own local memory leave a P1 boundary issue open. The claimed memory write was not verified and that local file was not read.

### Stage 7 inbox permission recovery follow-up

The project library now distinguishes a stale inbox read grant from the shared project snapshot's read/write grant. After reload, the inbox panel identifies its file and offers an explicit permission restore action. Restoring permission reimports new inbox records through the existing project, message, fingerprint, idempotency, and candidate-validation rules. A Chromium E2E used an OPFS-backed local handle adapter and a project-scoped test MCP client to submit an evidence-bound candidate, expire the inbox permission, reload the page, restore permission, and verify one pending candidate. TypeScript checking passed, all 262 Node tests passed, the web/CLI production build passed, and the combined Chromium project/shared-state/coordinator/memory regression passed 34/34. The native Windows picker permission dialog remains NOT VERIFIED. Logs and the evidence manifest are in `docs/release/evidence/ultimate-stage7/inbox-permission-*.txt`.

### Stage 7 stale inbox lock recovery follow-up

The MCP server now reclaims a recent inbox lock when its recorded owner PID is not running. A regression starts a real child process, records its PID as the inbox-lock owner, terminates the child, and submits an evidence-bound candidate. The request succeeds without waiting for the old 60-second stale-age threshold, appends exactly one complete JSONL record, removes the stale lock, and leaves the project backup byte-identical. The same-idempotency-key contention regression now runs eight concurrent MCP subprocesses. All calls succeed, only one complete inbox record is appended, and seven calls report `already-submitted`. The full Node suite passes 263/263, the Chromium project/MCP/shared-state/coordinator/memory suite passes 34/34, TypeScript checking and the production build pass. Disk-full during append/fsync, forced termination at every write boundary, and Windows ACL behavior remain NOT VERIFIED. Evidence and SHA-256 manifest are in `docs/release/evidence/ultimate-stage7/inbox-lock-*.txt`.

### Stage 6 WorkBuddy read-only follow-up

WorkBuddy 5.11.3 accepted a temporary local stdio configuration, discovered 2/2 ThreadPack tools, and made three successful model-driven ThreadPack calls against a synthetic v8 snapshot. Its answer preserved the legacy-unverified confirmation and unattached evidence boundary. The same interaction showed a WorkBuddy built-in workspace-root action outside the test authorization. Whether that local listing completed is NOT VERIFIED. Candidate writing, human review, two-project isolation, injection testing, Codex and Claude Code remain NOT VERIFIED. See `docs/release/phase-reports/ultimate-stage6-workbuddy-readonly-validation.md` and `docs/release/evidence/ultimate-stage6/workbuddy-stage6-real-connection-log.jsonl`.

## Stage 7 security checkpoint

The CSP now permits the documented, explicitly user-configured HTTPS AI endpoint and loopback HTTP endpoints. Linux Chromium exposed an invalid IPv6 wildcard-port CSP source, which was replaced with a valid default-port IPv6 source and matching endpoint-validator rule. Chromium/Firefox/WebKit Windows AI extraction regressions pass 1/1 each using a locally intercepted `.invalid` HTTPS destination and assert no invalid-source warning. Windows and Ubuntu 26.04 WSL2 each pass TypeScript checking, 262/262 Node tests, and production web/CLI builds. Full and production-only dependency audits report zero known vulnerabilities. ZIP tests reject excessive entries and a 102,454-byte archive declaring 104,857,601 expanded bytes. Linux Chromium passes 24/24 project-memory/shared-state cases, including the CSP check, and passes the 100 MiB-class import, persistence, reload and search scenario. One-sample timings and limitations are in the Stage 7 report. Stage 7 remains IN PROGRESS. Repeated/long-run performance, total process memory, forced-kill recovery, disk-full behavior, and Windows ACL checks are NOT VERIFIED. The WorkBuddy local-tool boundary remains P1. See `docs/release/phase-reports/ultimate-stage7-security-reliability.md`.

## Stage 2 lifecycle hardening follow-up

On the current candidate, TypeScript checking, 261 Node tests, and the production web/CLI build pass. The Chromium project-memory/shared-state regression passes 24/24 serially. The replacement lifecycle tests pass 2/2 on Chromium, Firefox and WebKit after the final ordering change. Full Firefox and WebKit project suites passed 23 tests with one capability skip each on the preceding code state. An 8-worker Chromium attempt had four failures, while the serial rerun passed, so parallel stability remains P2 and the test logs are retained. Linux and fault-injected interruption/recovery are NOT VERIFIED. See `docs/release/phase-reports/ultimate-stage2-lifecycle-hardening.md` and `docs/release/evidence/ultimate-stage2/`.
