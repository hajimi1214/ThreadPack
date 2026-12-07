# Stage 8 evidence-read continuation — 2026-12-07

Status: **CONDITIONAL CHECKPOINT**. Stage 8 remains **IN PROGRESS**. This is not complete Stage 8 or final product acceptance.

## Preserved development baseline

The actual source history has progressed beyond the supplied Stage 1 handoff. Stages 2–5 already have implementation and conditional acceptance reports. The interrupted follow-up worktree was on `release-candidate/stage8-ui-followup-2026-12-03`, at `6d82d633d1fcb146d7ac24002871d5fbc387bfbc`, with 14 staged files. Those changes were copied with a binary Git patch to a new worktree and branch:

- Worktree: `C:\Users\30317\.codex\worktrees\threadpack-stage8-continuation\ThreadPack`.
- Branch: `release-candidate/stage8-continuation-2026-12-07`.
- Original `main`, the older baseline candidate, and the interrupted worktree remain separate. A private local preservation inventory records their HEADs and the SHA-256 values of 22, 4, and 14 modified or untracked files respectively. No project database, credential, private preservation patch, or real client configuration is included in this checkpoint.

The continuation started with the mission's single-Agent requirement. The user's subsequent instruction explicitly requests parallel subagents and fewer repeated tests. A typed `code-reviewer` independently reviewed the scoped cache and ignore-rule changes without finding a new blocking issue. A `product-manager` identified the next conflict-review UI increment; `developer` and `debugger` roles are implementing separate UI and ACL diagnostic follow-ups. Those later changes have their own verification boundaries.

The generated package ignore rule is now rooted at `/release/`. Its previous `release/` form also ignored new files under `docs/release/`, hiding untracked reports and evidence unless explicitly forced into Git. Generated root packages remain ignored, while new release documentation appears in normal Git status. This changes repository bookkeeping only.

## Implementation and review

`createProjectMemoryFactInternal` now shares pending evidence revision reads within one creation operation. The cache key includes project ID, session ID, and version. Both newly selected and retained conversation citations use that operation's cache. The cache is discarded after the operation and does not establish cross-request trust.

The final IndexedDB write transaction still rereads the saved session and revision, compares their serialized snapshots, and revalidates the retained source fact. The optimization does not replace evidence binding, permit an AI-origin `evidenceSource`, or change confirmation or lifecycle authority. Independent scoped review by the `code-reviewer` found no new blocking issue. The review suggested that a future test-only cleanup can remove serial fail-fast behavior from the six otherwise independent browser cases; this is not a product defect.

The six-case browser spec uses the real store and IndexedDB from a same-origin test harness. It checks repeated same-revision work and rejects malformed source references, duplicate selected IDs, duplicate stored evidence IDs, cross-project source references, and AI-origin retained-source inputs without increasing the fact count. The three-citation measurement still records five session gets, five revision gets, four content digests, and 24 message-line parses. These operation counts are not a general performance benchmark.

## Current-source verification

Evidence directory: `docs/release/evidence/ultimate-stage8/continuation-20261207/`.

| Check | Result | Evidence |
| --- | --- | --- |
| Locked dependency installation | **VERIFIED**, 179 packages installed; npm audit reports zero known vulnerabilities at this observation | `dependency-install.txt` |
| Windows TypeScript | **VERIFIED**, exit 0 | `windows-check.txt` |
| Windows complete Node/MCP suite | **FAILED**, 286 passed, one failed, one POSIX-only skip; 288 total, exit 1 | `windows-test.txt` |
| Windows production Web/CLI build | **VERIFIED**, exit 0 | `windows-build.txt` |
| Chromium evidence-source spec | **VERIFIED**, 6/6, exit 0 | `chromium-evidence-source.txt` |
| Firefox evidence-source spec | **VERIFIED**, 6/6, exit 0 | `firefox-evidence-source.txt` |
| WebKit evidence-source spec | **VERIFIED**, 6/6, exit 0 | `webkit-evidence-source.txt` |
| Chromium complete related browser suites | **VERIFIED**, 95/95, exit 0, 640.86 seconds; includes memory lifecycle, backup restoration, evidence editing, project library and MCP setup | `chromium-related-suite.txt` |
| Firefox complete related browser suites | **NOT VERIFIED**, interrupted after 91 passes and one capability skip; no complete-suite exit code | `firefox-related-suite.txt`, `related-suite-interruption.json` |
| WebKit complete related browser suites | **NOT VERIFIED**, not started | `related-suite-interruption.json` |

The failing Node test is `Windows MCP client registries reject ACL grants to other accounts`. It failed during its initial `issueMcpClient` call, before adding the broad ACL grant under test. The stack ends in `runWindowsRegistryAclScript` / `protectWindowsRegistryFile` with `The MCP client registry is invalid or cannot be accessed securely.` The existing wrapper hides the original subprocess error for some failure paths. A timeout, process startup error, and ACL failure are not distinguished by this log; its root cause remains **NOT VERIFIED**. An isolated pass would not replace this full-suite failure.

The production preview for the browser checks is `http://127.0.0.1:4367`, started from this worktree after the recorded build. Browser runs use one worker. The direct store harness serves current source separately from the production preview, so its six-case results must not be described as complete production UI acceptance.

The user requested less repeated testing and more parallel product work while the broad browser batch was running. The Chromium run had finished; the Firefox run was stopped before completion and the WebKit broad run was not started. These incomplete runs are not marked passed. The recorded build, full Node/MCP run and browser runs predate the next conflict-review and ACL-diagnostic source edits. Their results apply to the cache checkpoint's source boundaries, not those later changes.

## Open acceptance boundaries

The earlier four-file Firefox and WebKit suite failures remain recorded until current-source full runs establish their current behavior. Browser parallel stability, full accessibility and assistive-technology review, real historical backup corpus compatibility, physical disk exhaustion, OS crash/power-loss recovery, current-source Linux validation, and complete Stage 8/9 acceptance remain **NOT VERIFIED**.

The existing Stage 6 WorkBuddy local-file access P1 is still open. Its revoked credentials and protected local wrapper do not constrain the client's other tools. No real WorkBuddy request, real user data import, trust operation, `main` merge, deployment, or publication is performed by this checkpoint. Real cross-AI continuation requires the client boundary and human review prerequisites recorded in the Stage 6 report.
