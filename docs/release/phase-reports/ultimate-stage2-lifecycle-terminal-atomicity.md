# Stage 2 addendum: atomic terminal lifecycle events

Date: 2026-12-02

Repository: `hajimi1214/ThreadPack`

Candidate branch: `release-candidate/third-round-stage5-baseline`

Candidate HEAD before this addendum: `289f271a27dfdb897f53af2b888ad17e7d34699f`

Implementation and evidence commit: `ea71637f1cf50a8bce4b065dd8b852cd56005984`

## Conclusion

**Stage 2 remains CONDITIONAL PASS.**

This follow-up closes a persistence gap in trusted rejection, revocation and expiration. Before this change, the fact could become terminal in one IndexedDB transaction and its signed lifecycle event could fail in a second transaction. The current flow commits the target status, status-history event reference, trust-chain head, conflict cleanup and accepted-update audit changes together. A transaction abort leaves the prior fact and trust head intact. Expiration processes facts individually, so a later conflict does not leave an already-terminal unsigned fact.

The report also records a retry for a concurrent expiration whose trust head or fact snapshot became stale. A competing reader that already committed the expiration is treated as success. A still-due fact is re-read and retried once with its current revision. Repeated contention after that retry can still surface a read error; it cannot partially commit an unsigned terminal transition and remains a P2 stress limitation.

The lifecycle display now validates a past confirmation-revocation event against the matching historical status-history entry and its predecessor. A later rejection or revocation no longer makes that earlier authenticated revocation appear invalid.

No new P0/P1 issue was found in independent read-only review. The broader Stage 2 result remains conditional: Firefox/WebKit full-suite capability skips and the retained Windows contention flake are still open. Linux typecheck, unit/MCP tests and production build passed for this source snapshot; Linux browser E2E is **NOT VERIFIED** because no Linux browser is installed in the current WSL environment.

## Changes

- Trusted user rejection, revocation and expiration now use `appendProjectTrustEvent` to atomically mutate the fact and append its signed event. Authenticated confirmation revocation is included in the same transaction.
- The same transaction resolves conflict links and restores eligible review states. It revokes accepted MCP proposals linked to the fact. Explicit revocation of an accepted proposal also commits its `reviewing` and `revoked` audit entries with the fact and trust event.
- When the local trust identity is unavailable, the existing governance behavior remains available and records an unauthenticated terminal status. It does not claim that the status was signed.
- Expiration uses one transaction per due fact, checks stale revisions and conflict snapshots, and retries once after re-reading a stale contender.
- Added browser fault-injection coverage for rejected candidates, authenticated confirmation revocation, authenticated and unsigned expiration, accepted MCP update revocation, and concurrent readers. Added cross-project duplicate-isolation coverage and a confirmed → conflict review → rejected history regression.

## Verification

Test data is synthetic. The Linux run used an isolated copy of the current working tree on Ubuntu 26.04 WSL2, Node.js 22.16.0 and npm 10.9.2. The Linux browser runner was not installed.

The Windows checks and browser runs were executed from the candidate worktree while pre-existing Stage 8 edits were still present. The Stage 8 files were excluded from this Stage 2 commit; the focused lifecycle browser cases and source changes listed above are included in it.

| Scope | Result |
| --- | --- |
| Windows TypeScript check | **VERIFIED**, exit code 0. |
| Windows full Node/MCP suite | **VERIFIED**, 277 tests: 276 passed, 0 failed, 1 POSIX-only ACL test skipped. |
| Windows production Web/CLI build | **VERIFIED**, exit code 0. |
| Chromium full project-memory browser suite | **VERIFIED**, 40/40 passed on the current source. |
| Chromium shared-state/MCP workflows | **VERIFIED**, 2/2 passed, including the fault-injected accepted-update revocation and audit-history retry. |
| Firefox lifecycle and isolation regressions | **VERIFIED**, 7/7 passed. This is a focused suite, not the full Firefox project suite. |
| WebKit lifecycle and isolation regressions | **VERIFIED**, 7/7 passed. This is a focused suite, not the full WebKit project suite. |
| Ubuntu 26.04 WSL2 TypeScript check | **VERIFIED**, exit code 0 on the current source. |
| Ubuntu 26.04 WSL2 full Node/MCP suite | **VERIFIED**, 277 tests: 276 passed, 0 failed, 1 Windows-only ACL test skipped. |
| Ubuntu 26.04 WSL2 production Web/CLI build | **VERIFIED**, exit code 0 on the current source. |
| Linux browser E2E | **NOT VERIFIED**, the current WSL environment has no Linux Playwright browser installed. |
| Independent implementation review | **VERIFIED**, two reviewers found no new P0/P1. The single-retry contention limit remains P2. |

One initial Linux verification wrapper ran the checks and all 277 tests successfully but did not invoke the build because a Windows CRLF script line ending changed the final npm command. That attempt is retained. The wrapper was rewritten with Unix line endings and the complete check, unit/MCP suite and production build then passed. The first rejected-candidate and unsigned-expiry browser attempts also exposed fixture setup issues; the corrected fault-injection cases passed in Chromium, Firefox and WebKit. Failed attempts are not counted as passes.

## Remaining limitations

- Stage 2 remains **CONDITIONAL PASS**, not PASS. Full Firefox and WebKit suites retain platform-capability skips from earlier candidate verification; this follow-up ran focused browser regressions on the current code.
- Linux browser E2E is **NOT VERIFIED** on this source snapshot.
- Expiration retries one stale snapshot once. A second concurrent trust-head change may still return a read error, while preserving atomicity.
- Duplicate protection recognizes exact claims after Unicode NFKC and whitespace/case normalization; semantic paraphrases still depend on conflict review.
- Real external AI client behavior, physical multi-device recovery and real user identity remain outside this follow-up's evidence.

## Evidence

Current-source command outputs and focused browser runs are stored in `docs/release/evidence/ultimate-stage2/lifecycle-terminal-atomicity/`. `SHA256SUMS.txt` records their byte-level hashes. `ubuntu-wsl-verification-attempt-crlf.txt` preserves the incomplete first wrapper attempt; only `ubuntu-wsl-full-verification.txt` records the successful complete Linux run.

The accepted-update revocation regression exercises the existing same-machine shared-file workflow and synthetic MCP client. It does not establish real cross-AI client exchange.
