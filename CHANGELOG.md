# Changelog

## 1.7.2-rc.1 — unpublished candidate

Candidate-source user flows below add no package-runtime acceptance evidence.

- Correcting an expired project fact creates a linked needs-review item, keeps the original expired record unchanged, and does not carry its old expiry into the new item.
- Parse CLI check receipts through an allowlist, copy a redacted summary, and route a local client-authentication failure to the current project's credential manager.
- Reject new MCP task-claim and candidate-update writes if the selected backup changes before inbox append; refresh the snapshot and retry instead.
- Recover an interrupted project restore from its verified source-chain checkpoint, or explicitly discard an inactive staging project after a second confirmation and in-transaction recheck.
- Paginate per-client MCP claim and candidate-update history with bounded offsets and snapshot fingerprints; claim-history pages pin one lease evaluation time, and changed history restarts from offset 0.
- Page MCP task-result receipts together with matching update-inbox submissions; pending rows remain explicitly unreviewed, duplicate saved/inbox proposals merge, and changed project snapshots restart at offset 0 without changing the default response.
- Return path-redacted JSON diagnostics from failed `threadpack mcp --check` runs and let the setup guide review the allowlisted result; clearly distinguish local credential authentication from external client identity.
- Copy or download a standalone, fresh-snapshot `TASK_CONTINUATION.md` without first generating separate AI memory-context text; show the client filesystem permission boundary in MCP credential management.
- Show the localized stale task-revision warning in per-claim task history when its latest result references an older task revision; an isolated Chromium IndexedDB UI regression passes **1/1**. The full shared-file coordination E2E and real external-client flow remain unverified.
- Refresh current-source Windows Setup and single-file Portable from `94f10192`. Both exact artifacts match `SHA256SUMS.txt`; this is unsigned build/hash evidence only, not an install or runtime smoke.
- The exact `94f10192` Setup passes isolated install, project restart, packaged MCP read-only probe, uninstall and user-data retention assertions. Smoke exits nonzero only during profile cleanup (`EPERM`); the retained profile is recorded in the Windows candidate report. The exact Portable still has build/hash-only evidence.
- Current-source Setup and Portable artifacts from `3e45aef8` match their SHA-256 manifest. Setup UI-only install, project restart persistence, uninstall and sentinel retention passed, but final smoke-profile removal failed with `EPERM`; MCP and Portable runtime acceptance are not claimed. Artifacts are unsigned and remain unpublished.
- Rebuild Setup and Portable from source `09ebf178`; package hashes match the generated manifest and the wrapper removes current-run debug/build intermediates. This exact build has not been runtime-smoked; artifacts are unsigned and unpublished.

Candidate changes since the published v1.7.1. This prerelease identifier is for local candidate artifacts only; the Windows candidate artifacts are unsigned and no new public release has been published.

- Add a one-click AI handoff that combines fresh project-memory text and a task continuation snapshot, plus a pasteable JSONL candidate inbox with preview and explicit import; imported candidates remain pending user review.
- Let users resume signed, conflict-free completed or blocked tasks through a reviewed in-progress replacement; the prior task and lease history remain in the audit until explicit confirmation.
- Remember the MCP client target and per-client local config/log paths per project, ignore stale desktop config-check receipts after inputs change, and clear setup preferences, task-anchor cursors and probe baselines when a project is deleted.
- Prefer the bundled MCP service in the installed desktop setup guide, keep explicit CLI choices, and fall back to CLI if the desktop entry is unavailable. Desktop-specific steps no longer ask users to install an additional runtime.
- Remember explicit MCP CLI/desktop launch choices per project and client, preserving advanced CLI setups across guide reloads without transferring one client's choice to another.
- Build current-source 1.7.2-rc.1 Setup and single-file Portable from `323d9b40`. Exact Setup passes isolated install/restart, packaged read-only MCP context/task reads, token-free config download, connection-log observation, uninstall and user-data retention smoke; exact Portable passes adjacent-data persistence, protected ACL and the no-desktop-MCP boundary. Both remain unsigned local candidates.
- Refresh Windows Setup and Portable from application source `66695ab`. The exact Setup passed isolated install/restart/project persistence/packaged MCP/token-free config/uninstall-retention, and Portable passed adjacent-data persistence/protected-ACL/no-desktop-MCP smoke. Exact sizes and SHA-256 values are in the Windows candidate report. The packaging script now creates the executable manifest automatically, and candidate CI verifies it before adding the Bundle ZIP hash. Both artifacts remain unsigned and unpublished.
- Add a read-only Windows candidate preflight for Node/Electron prerequisites, output/temp/cache write access and a 4 GiB free-space floor; gate the hosted Windows package job on its redacted JSON result.
- Allow users to edit an unconfirmed, user-authored task fact in place with revision/updated-time guards; the item remains pending review and is not implicitly confirmed.
- Add a versioned, explicitly untrusted single-task claim snapshot with a manual-copy fallback and direct JSON download; warn that exports may contain task text and client labels that should be reviewed before sharing.
- Recover a bounded, metadata-only list of a configured MCP client's recent candidate proposal IDs after a lost receipt, then query an individual proposal against the selected backup snapshot.
- Recover a bounded history of the configured client's task claim, renewal and release events across the selected backup and inbox snapshots after reconnect.
- Give backup restore quota failures a localized retry/checkpoint explanation and a direct action to run storage diagnostics without replacing existing projects.

- Cap each MCP NDJSON input frame at 1 MiB (1,048,576 bytes), discard oversized frames through the next newline, and reject malformed JSON/JSON-RPC envelopes while allowing subsequent valid requests.
- Add MCP stdout backpressure waits and a shutdown flush fence, with local stream tests for drain, close, errors and stalls; packaged/real-client output behavior remains unverified.
- Export a project decision register as JSON with current, historical and pending-review decisions; statements remain unredacted, evidence text and paths are omitted, and the export is not a restorable backup or independent verification.
- Include bounded task claim and result summaries plus an explicit observation timestamp in the portable AI context pack through a fenced `TASK_CONTINUATION.md`; the data is a static, untrusted snapshot, not identity or proof of completed work.
- Move Windows MCP ACL CI fixtures to a per-run, ACL-protected directory under the runner user profile; GitHub-hosted Windows CI remains unconfirmed.
- Make the Windows package command reject missing, empty, stale, or checkout-redirected Setup/Portable outputs; `--out` accepts a new empty directory outside the source checkout.
- Use the existing ThreadPack 512px application icon for the Windows desktop executables.
- Store single-file Portable app data in a `data` directory beside the Portable executable, so moving the app means moving that directory with it.
- Protect the single-file Portable data directory with a non-inherited Windows ACL limited to the current user, SYSTEM, and Administrators; refuse to open an existing non-empty profile with an insecure ACL and preserve its files.
- Return a bounded, task- and client-scoped task-result review history in MCP task context, and expose each listed task's latest receipt without disclosing another client's review note.
- Add an additive latestTaskResult receipt to MCP task context so a configured client can resume from its newest matching review without scanning the bounded history.
- Show the latest matching task-result review state in the local project coordination panel across all five UI languages.
- Show submitted task progress and bounded reviewer notes alongside the latest matching claim result in the local coordination panel.
- Accept the optional mcp command prefix in the packaged desktop MCP entry for launcher compatibility.
- Make the Windows NSIS smoke follow the registered /currentuser uninstall command and wait for asynchronous cleanup before asserting the install directory is empty.
- Preserve ChatGPT branch graphs, active-branch selection, source references, raw timestamps, and linked tool-call/result events.
- Retain unknown provider records as timeline events and report content-free integrity issue codes in browser, CLI, and context-bundle reports.
- Add a versioned ThreadPack JSONL envelope for branch graphs and timeline events while keeping ordinary conversations in message-per-line JSONL.
- Extend import support for OpenAI-compatible tool calls, Claude Code tool-use blocks, Claude/OpenAI timestamps, and parent references.

## 1.7.1 — URL credential redaction boundaries

- Redact credentials in bare database, Redis, and HTTP(S) URLs, including percent-encoded user information and IPv6 hosts.
- Prevent optional email detection from partially matching multi-`@` credential strings or URL authorities.
- Report custom-rule occurrences separately from custom replacements and total replacement spans.

## 1.7.0 — Markdown reading view

- Add optional GFM Markdown rendering for conversation messages and handoff previews.
- Keep raw HTML escaped, replace remote images with text labels, and preserve cleaned source text for copy and export.
- Integrate `react-markdown` and `remark-gfm` with offline license notices.

## 1.2.0 — 2026-11-19

- Open imported files in a compact workbench, keep export actions visible, and collapse mobile cleanup settings until needed.
- Increase contrast and readability of tool output, privacy reminders, and message controls.
- Read local files through Web Streams in a Web Worker, with progress and cancellation.
- Keep complete archives and cleanup results in the worker; return at most 30 bounded previews per query.
- Search complete original and packed text, reset scroll position on pagination, and build full exports in the worker using transferable ArrayBuffers.
- Add installable PWA support that caches only public application resources, plus explicit update controls that do not reload other tabs.
- Fix stale cleanup revisions and prevent failed handoff generation from leaving an old document available for download.

## 1.1.0 — 2026-11-19

- Add English, Simplified Chinese, Japanese, French, and Spanish interfaces with language detection and an accessible language menu.
- Refresh the interface with a blue and white palette, centered hero, floating illustration cards, and a grid workspace inspired by the supplied visual reference.
- Add custom literal redaction in the browser and CLI (`--redact-file`), including handoff notes; keep custom values out of reports and diagnostics.
- Preserve separate handoff drafts for each conversation while an archive remains open.
- Filter changed messages, show cleanup categories, and display search matches from the middle of long messages.
- Bind worker operations to explicit archive references so cancelled imports cannot change the file being cleaned.
- Reduce duplicate CI runs, group dependency updates, and keep release artifacts in version-specific directories.

## 1.0.0 — 2026-11-19

Initial stable release.

- Offline single-file browser workbench and Node.js CLI sharing a TypeScript processing core.
- Codex, Claude Code, ChatGPT, Claude, generic message JSON, Markdown, and text import.
- Reviewable removal of embedded image data, tool-output clipping, exact output deduplication, and local pattern-based redaction.
- Markdown, normalized JSONL, statistics reports, and handoff exports with user notes and pinned context.
- English and Simplified Chinese interfaces, responsive layout, and synthetic sample data.
- Core, CLI, browser, offline, file-protection, cancellation, and redaction regression tests.
