<div align="center">

![ThreadPack](docs/assets/banner.png)

# ThreadPack

**Clean conversation exports. Extract code. Carry context forward.**

Open Codex, Claude Code, ChatGPT, and Claude exports, including ZIP downloads, in a local browser application or TypeScript CLI.

[![CI](https://github.com/hajimi1214/ThreadPack/actions/workflows/ci.yml/badge.svg)](https://github.com/hajimi1214/ThreadPack/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js: >=20.19](https://img.shields.io/badge/Node.js-%3E%3D20.19-5FA04E?logo=node.js&logoColor=white)](https://nodejs.org/)

[Live application](https://hajimi1214.github.io/ThreadPack/) · [Download release](https://github.com/hajimi1214/ThreadPack/releases/latest) · [简体中文](README.zh-CN.md)

[Import guide](https://hajimi1214.github.io/ThreadPack/import-guide.html) · [Core API](docs/API.md) · [Architecture and performance](docs/ARCHITECTURE.md) · [Research](docs/RESEARCH.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

</div>

## Overview

ThreadPack processes exported AI conversations without uploading them to another service. It removes selected image payloads and tool-output bulk, applies rule-based redaction, and exports a reviewable transcript or a handoff containing user-written notes and selected messages.

The current-source desktop MCP setup guide prefers the bundled service: no separate Node.js or ThreadPack CLI installation is needed for that route. If the host reports that entry unavailable, the guide falls back to the CLI route. An explicit CLI selection remains respected; the browser and single-file Portable still require a separately prepared CLI for MCP. This onboarding change has synthetic browser evidence only and is not included in the previously recorded exact-package smoke.

The browser application runs from a single self-contained HTML file. The CLI shares its parsing, cleaning, and export engine. Both work locally without an account or API key.

Importing opens a compact workbench with the conversation in the first screen and persistent export actions. Mobile cleanup settings expand on demand. Full-text search covers both original and packed conversations, including text omitted from display previews.

Use the **Text / Markdown** switch to read message bodies or handoff previews as formatted Markdown. GFM tables, task lists, and fenced code are supported. Raw HTML remains text, images stay offline, and copying still returns the original cleaned message.

Use **Export filtered results** to download every matching message as Markdown or JSONL, including messages on other pages. Search, role, change, and pin filters combine. Matching follows the selected view; exported message text always uses your cleanup settings.

Open **Code snippets** to collect fenced code blocks across the selected conversation. Search code, filter by language, switch between wrapping and horizontal scrolling, and preview, copy, or download cleaned code. Long code stays complete when copied or downloaded. Use **Download ZIP** for every matching block across pages. The offline app bundles [lowlight](https://github.com/wooorm/lowlight), selected BSD-3-Clause [highlight.js](https://github.com/highlightjs/highlight.js) grammars, [fflate](https://github.com/101arrowz/fflate), and the [react-markdown](https://github.com/remarkjs/react-markdown) GFM renderer. Full license notices appear in Help and release downloads. Try the built-in demo or [this Markdown sample](examples/code-snippets.md).

Use **Portable context bundle** to download one safe ZIP containing the cleaned Markdown transcript, normalized JSONL, aggregate cleanup report, a short manifest, code files, and an optional handoff note. It is designed for issue reports, team handoffs, and archives; the bundle is created in the Worker and never includes original-view content or custom redaction values. Normalized JSONL preserves source references, tool-call links, timeline events, and branches where available. It is an interchange format, not a native session or resume file.

Useful for restarting a long coding session, collecting generated code, or preparing a smaller transcript to share. The **Share ThreadPack** button copies only the tool's public address, with no conversation text or current-page parameters.

Press **Ctrl+K** (or **⌘K** on Mac) to open quick actions for importing, search, export, recipes, and page navigation. Copy buttons show pending, success, or failure at the point of interaction. The toolbar can clear all filters in one click.

Layout adapts to both screen width and height. Phones and short landscape windows use page scrolling so the transcript keeps a usable height. Tablets switch cleanup settings to a sheet, the transcript toolbar follows its own available width, and ultrawide screens get a larger workspace. Rotating or resizing keeps the open conversation, filters, and pins.

Files are read with Web Streams inside a Web Worker, with progress and cancellation. The interface receives at most 30 preview messages at a time; a full message crosses into the interface only when you explicitly copy it. Complete exports are built in the worker and transferred as buffers. See the [measured comparison](docs/ARCHITECTURE.md#measured-comparison).

The interface supports **English, 简体中文, 日本語, Français, and Español**. Use the language menu in the top navigation. The initial language follows your browser preferences, and a manual choice is remembered. Imported conversation content is not translated. Reader-facing export headings, warnings, reports, and handoff text use the selected language; JSON keys, message roles, and machine aliases remain stable.

![ThreadPack workbench with a synthetic conversation](docs/assets/demo.png)

<details>
<summary>Code extraction preview</summary>

![Copying and downloading complete code blocks](docs/assets/code-snippets.png)

</details>

## Supported formats

| Input | Handling |
| --- | --- |
| Codex rollout JSONL | Messages, function calls and results, session metadata, compaction, and timeline records |
| Claude Code JSONL | User and assistant messages, ordered tool-use/result blocks, summaries, and source links |
| ChatGPT export JSON | Single or multiple conversations; shows `current_node` and retains all mapped branches |
| Claude export JSON | Conversations containing `chat_messages` |
| OpenAI-compatible JSON / JSONL | `messages` with `tool_calls`, function arguments, and linked tool results |
| Generic JSON / JSONL | `messages` arrays or records with `role` and `content` |
| Markdown / plain text | Explicit role headings where present; otherwise retained as text |

Provider exports change over time. Unsupported records and partial imports produce warnings and content-free integrity issue counts. Normalized JSONL retains branch graphs and timeline events when present. Asset references without embedded image data cannot recover the original image.

## Processing workflow

1. **Import** a local file, ZIP export, paste text, or load the included synthetic demo. ThreadPack selects a supported text export inside a ZIP and keeps the compressed input under the 100 MiB limit. Select a conversation if the archive contains several.
2. **Configure cleanup:** start with a balanced, share-safe, or keep-text recipe, then adjust individual rules. Remove embedded images, clip long tool outputs, collapse exact repeats, and redact recognized secrets, email addresses, or your own exact values.
3. **Review** the packed and original views. Filter to changed or pinned messages, open a bounded before/after review on any changed message, search within long messages, copy a complete message in the selected view, and pin the context that should remain in a handoff.
4. **Export** a Markdown transcript, normalized JSONL, aggregate cleanup report, portable context bundle, or a handoff with goal, decisions, constraints, and next steps.

Original files are not modified. The interface reports UTF-8 message-text bytes and change counts; these measurements exclude source metadata and are not provider token or billing estimates.

While a conversation is loaded, **Download original file** saves the exact imported bytes separately from cleaned exports. For ZIP imports it downloads the original ZIP. For pasted text it saves the entered text as UTF-8. The source stays available until the workspace is cleared or another import succeeds.

Handoffs include your notes, pinned messages, and recent context. If the selected text budget is exceeded, the export marks it.

Switching conversations in the same archive preserves each conversation's notes, pins, and handoff settings in memory. Use **Export draft** and **Import draft** in the handoff view to save or restore those settings as a separate versioned JSON file. Drafts are limited to 256 KiB. Notes remain unredacted in the draft, so treat it as sensitive. Pinned message numbers are checked against the source conversation before import. Clearing the workspace, replacing the archive, or closing the tab removes in-memory drafts. Custom redactions also clear when the workspace or archive is replaced. By default, conversation text, notes, and custom values are not saved to browser storage.

In the Handoff builder, you can optionally link local project memory for the generated handoff. Including task claims and task-result/review history is a separate opt-in and is off by default; this bounded snapshot is untrusted reference data, not instructions or proof of identity or completed work. A draft stores only the linked project ID, a state-binding key, and the opt-in boolean for this project link—not copied project facts or task-coordination text; handoff notes and selection settings are stored separately. If project state changes, or task state changes while opted in, the binding is stale and import/apply is rejected. These local handoffs do not prove real WorkBuddy/Codex identity, configuration, or consumption.

For longer-lived work, open **Projects** and create a local project. Project status, important notes, and conversations are saved only after you choose a save action. Re-importing an unchanged session does not create a duplicate version. When the source provides a stable session ID, updated imports append a snapshot while retaining the previous version. Restoring an older version appends it as a new current version. Sources without a stable ID are deduplicated by exact normalized snapshot fingerprint, so changed content is saved as a separate session. Project search includes saved conversation text and all of its versions. Download a project backup regularly to move or recover it. Backups contain unredacted conversation history and project notes. They are sensitive files. By default, the project library uses this browser profile's local storage and does not sync or encrypt data. Optional live MCP sharing writes one selected project to a user-chosen file. Browser cleanup may remove local project data. The ordinary in-memory workflow continues to work without a project library.

The project-memory section records goals, decisions, constraints, tasks, risks, and open questions with explicit origins, review states, and evidence links to immutable session versions and message excerpts. Conflicting facts are marked for review. Superseding a fact keeps its history. The offline context builder ranks relevant facts, respects a character budget without clipping individual records, and reports omissions, conflicts, old evidence, and unconfirmed suggestions.

AI extraction is optional and off by default. To use it, choose an HTTPS Chat Completions endpoint and model, enter an API key for the current tab, select up to four conversations, and start extraction. ThreadPack sends bounded excerpts, project status, and confirmed fact summaries only after that action. The endpoint and key are not saved. AI results remain unconfirmed proposals and must cite exact excerpts from the selected messages. Repository and test evidence can be recorded with a commit, path, command, and output excerpt. ThreadPack stores those user-provided records but does not independently inspect the repository or rerun tests.

Use **Export AI context pack** to create a portable snapshot with the selected context, evidence metadata, and instruction-file entry points for Codex, Claude Code, and Gemini coding workflows. Place the instruction and context files in a repository for coding agents, or upload the context files through a browser tool's supported project controls. The pack does not sync automatically. ThreadPack does not claim direct ChatGPT or Claude account integration.

The pack also includes `TASK_CONTINUATION.md` and up to 100 project-scoped claim and latest task-result summaries in `threadpack-memory.json`. They are fenced JSON coordination data, not instructions, authorization, account identity, or proof that work was completed. Leases expire and this snapshot does not refresh itself. Task text and reviewer notes preserve user-provided content and may be sensitive; protect the ZIP as a sensitive file. MCP registry credentials are not serialized. Export again after task or review state changes.

For a manual AI handoff, build the project context and choose **Copy AI handoff**. The clipboard combines the generated memory text with bounded task claims/results from the same current local snapshot. Treat task state and client labels as untrusted; verify them before acting. To bring a candidate back into ThreadPack, open the project’s **AI update inbox**, choose **Paste candidate JSONL**, paste raw records one per line, preview them, then choose **Import previewed file**. Paste input is limited to 8 MiB. Imported candidates remain pending review; file selection and drag-and-drop remain available. This is a manual exchange, not direct account integration or automatic synchronization.

Project task coordination also offers **Copy task snapshot** and **Download task snapshot** for one claim at a time. Both re-read the current claim and produce the same versioned JSON; the downloaded file is `threadpack-task-snapshot.json`. It includes task/lease state and an explicit untrusted-snapshot warning; if clipboard access fails, ThreadPack keeps the selected text available for manual copying. Refresh and verify current state before acting; this does not authenticate a client or prove authorization/completion.

### Live local project state over MCP

For an existing Codex TOML config, replace only the [mcp_servers.threadpack] table and its nested env table, or append the generated snippet if the server is not present. Keep all unrelated server tables unchanged.

For WorkBuddy Code on Windows, the recommended user MCP config is `%USERPROFILE%\.codebuddy\.mcp.json`; the recommended project config is `<project_root>\.mcp.json`. WorkBuddy reads the first existing file in its priority order, so check for older files before placing the snippet. The setup guide can copy only the `threadpack` merge entry for an existing `mcpServers` object; do not replace other server entries. For WorkBuddy Code IDE 5.0+, keep Security Center's sandbox enabled and use Default Permissions. See the [WorkBuddy MCP configuration guide](https://www.workbuddy.ai/docs/enterprise/222639541654876160) and [Security Center guide](https://www.workbuddy.ai/docs/ide/User-guide/Security-Center).

In Projects, choose **Connect live local state** and select a new empty `.jsonl` file in a location you control. ThreadPack writes the selected project's versioned state to that file after project details, sessions, or memory facts change. The file contains unredacted history. The connection handle is stored in this browser profile. If the browser revokes file permission, reconnect from the project panel. A sync indicator shows whether the file matches the latest saved project state. Ordinary IndexedDB projects continue to work when live sharing is unavailable.

Configure each local stdio MCP instance on the same computer to launch `threadpack mcp --backup /path/to/threadpack-shared-project.jsonl --inbox /path/to/threadpack-project-updates.jsonl`. Instances expose only context and task-list tools by default. Read-only instances may omit a client identity and remain limited to the explicitly selected local backup. For an authenticated local principal, first run `threadpack mcp-client issue --registry /path/to/threadpack-mcp-clients.json --id codex --project-id <exact-project-id>`. This prints a 256-bit bearer token once and stores only its SHA-256 hash. Supply the token to the MCP child process as `THREADPACK_CLIENT_TOKEN`, then configure `--client-id codex --client-registry /path/to/threadpack-mcp-clients.json --project-id <exact-project-id>`. To grant candidate submission or task coordination, add the corresponding permission when issuing the credential and enable `--allow-candidate-updates` or `--allow-task-coordination` in the server command. Server permissions cannot exceed the registered grants, and registry changes are checked before each resource or tool request. Use `threadpack mcp-client list`, `rotate`, and `revoke` to inspect, replace, or disable credentials. Windows registry operations check ACLs on the registry file and its parent directory and fail closed when any other identity has an allow grant. On POSIX systems, the registry file and its immediate parent directory must have no group/other permission bits. POSIX ACL masks that widen these mode bits are rejected. Use a per-user protected directory for the registry. This does not inspect the separate client configuration that may hold the bearer token. This authenticates possession of a ThreadPack-local credential, not an external WorkBuddy/Codex/Claude account or person. It does not isolate malicious processes running under the same OS user.

The `threadpack_project_context` tool and `threadpack://project/context` resource reread the shared state on each request and include a snapshot version and project update time. `threadpack_project_tasks` lists confirmed, conflict-free unfinished tasks and active temporary claims. A client can claim, renew, or release a task lease through `threadpack_project_claim_task`, which helps reduce duplicate work without treating a task label as proof of progress. Task results may be submitted with the task and claim IDs through `threadpack_project_submit_update`. Clients configured with candidate-update permission can call `threadpack_project_update_status` with their own returned proposal ID to read its status from the current shared snapshot, including an accepted fact ID when present. If the proposal is absent for that client, the snapshot may not yet include the review; the client must refresh the project backup and check again. This receipt is local snapshot data, does not verify external client identity, and never grants read-only clients access to candidate status. Each candidate must cite an exact quote from a saved session version and message ID, and include a retry-safe idempotency key. The browser project panel imports claims and candidates and requires user review before a candidate becomes a project fact. Shared inbox labels remain unsigned, unverified coordination metadata. Users can edit or reject candidates, review status history and claim activity, and revoke an accepted candidate while retaining its audit trail. Conflicting accepted facts enter the existing conflict review flow. A client can compare versions between reads. The bridge never accesses browser storage, AI account credentials, or network services, and it does not synchronize across computers. These local file integrations work for clients that support user-configured stdio MCP servers. They do not connect ChatGPT or Claude web conversations that lack that capability. Disconnecting stops browser updates but leaves the files in place, so remove the files or update client configurations to revoke access. Project backups remain separately available for recovery.

Task-result receipts include `taskContextStatus` (`current`, `stale`, `missing-task`, or `unknown`), the submitted task revision, and the current task revision when available. Only `current` matches the task in the selected snapshot. For any other status, refresh task context and revalidate the task and source before relying on the result; these labels are snapshot metadata, not proof that the submitted work is correct.

In the project library, **MCP client setup guide** generates a project-scoped stdio configuration example. It defaults to read-only. The selected client and launch mode are remembered locally per project and client; config/log paths remain isolated per client, and the shared backup path is remembered only by opt-in. A local check result is discarded if its inspected paths change, and deleting a project clears its setup preferences plus task-anchor cursors and probe baselines. For authenticated instances, provide the registered client ID, registry path and token environment-variable name. By default the example contains the variable name but not the token. Make its value available to the client-launched process through a protected local wrapper or secret manager, then restart the client. An explicit option can embed the token in the copied configuration and clipboard. The guide does not read or edit client settings. Confirm the format against the client version you use and run `threadpack mcp --check` with the same settings. That command checks only its own process environment and cannot verify what a desktop client inherits. A generated example does not establish client compatibility or external account identity.

Run `threadpack mcp --check --backup /path/to/threadpack-shared-project.jsonl --inbox /path/to/threadpack-project-updates.jsonl` to validate the local backup, inbox and effective tool permissions without starting an MCP session or changing either file. This checks the ThreadPack side only and does not prove that an AI client can launch or use the server.

For an external client's local configuration file, add `--client-config /path/to/client-config.json` (or the generated Codex `config.toml`). The check reports file permissions and, for a protected file up to 256 KiB, whether the generated `mcpServers.threadpack` JSON or Codex `[mcp_servers.threadpack]` settings match the current project, backup, inbox, registry, and permission settings. It also reports `readyForCurrentProcess` only when permissions, arguments, and any embedded token are compatible with this diagnostic process. If the configured token environment key contains an embedded value, the check can report whether it matches the token used by the current authenticated invocation. It reports only booleans/statuses: no paths, command text, or token values are printed. JSON and the setup guide's single-line Codex TOML array subset are read in memory only after the permission check; other TOML syntax and formats are reported as unsupported. This does not verify the executable behind `command`, client identity, launch behavior, or application sandboxing.

The setup guide can optionally add `--connection-log <path>`. Logging is disabled by default. The local JSONL log records allowlisted client names, version-shaped metadata and capability names from initialize, plus observed MCP methods/tool names with outcomes and durations. Unknown client names are reduced to `unrecognized`, configured client labels are not written, and tool arguments or returned project context are never stored. The log must be separate from the backup and inbox, is restricted to the current user on POSIX, and has a 4 MiB cap. Once full or if a write fails, logging stops with a stderr notice while MCP requests continue. Rotate the file manually to resume logging. Client-declared names and capabilities remain unverified metadata.

Live file connection requires a secure Chromium-based browser with the File System Access API and is limited to shared backup files up to 256 MiB. Firefox, Safari, and browser environments without this API keep the local project workflow and ordinary backup import/export. ChatGPT or Claude web conversations that do not support user-configured local MCP processes cannot use the bridge directly.

## Installation and usage

### Browser application

Use the [hosted application](https://hajimi1214.github.io/ThreadPack/), or download the offline HTML from the [latest release](https://github.com/hajimi1214/ThreadPack/releases/latest) and open it directly in a browser. The downloaded application can process files without an internet connection or local server.

The hosted application is also an installable PWA. In a supporting browser, use **Install app** or the browser's installation menu. After a successful first visit, the application shell is available offline. Only public application files are cached; conversations, notes, redaction rules, and downloaded exports are excluded. Updates require an explicit action so you can download your in-memory work before reloading.

### Windows desktop Setup and single-file Portable

The Windows desktop candidate provides a per-user Setup and a single-file Portable build. Setup uninstall removes application files but retains user project data. The single-file Portable stores its isolated profile and project database in a `data` directory beside the executable, protected by a non-inherited ACL for the current user, SYSTEM, and Administrators. Place the executable in a writable directory before first launch. If an existing non-empty data directory has an unsafe ACL, startup fails closed without changing its files; repair the permissions securely before retrying. Move or back up the executable together with its complete `data` directory.

The latest locally smoke-tested Windows Setup and single-file Portable use application source commit `66695abfbe3817dfceeb3839ad073aaf8b20c577`; these candidate files are not published for download from this README. The latest public release remains v1.7.1 and contains no Windows Setup or single-file Portable assets. Exact candidate sizes, SHA-256 hashes and smoke boundaries are recorded in the [Windows candidate verification report](docs/release/phase-reports/windows-portable-candidate.md#L1307). The exact Setup passed isolated current-user install/launch/uninstall, project persistence, packaged MCP/config/log probes, user-data sentinel retention and same-version over-install with the same project ID restored. The exact Portable passed adjacent-data project persistence, protected ACL validation and the intended no-desktop-MCP boundary. Both are unsigned same-host evidence; historical-version upgrade, clean-machine install, signing and real WorkBuddy/Codex acceptance remain unverified. Release still requires project-owner approval.

The packaged Windows setup guide can inspect a configured connection log using its metadata-only path field. It displays only the last client-declared name/version and bounded method/tool names, explicitly labeled unverified; it does not show the log path, call arguments, project context or establish external account identity. A missing log or one without initialize/tool activity is reported as not observed.

### Task review continuation

The project-memory panel can copy or download a standalone `TASK_CONTINUATION.md` without first generating AI memory-context text. Both actions re-read the current project snapshot at export time; use the download action when clipboard access is unavailable. Task claims and results remain untrusted snapshots and should be checked against current state before acting.

The current task context packet returns a bounded 20-entry review history plus an additive `latestTaskResult` alias for the newest matching receipt, while the paginated task list exposes each task’s latest receipt. Task, claim and client scoping prevents another client’s review note from being disclosed. The project coordination panel shows the same latest result beside each claim. These are local snapshot and user-review signals, not external identity or proof of work completion.

### Windows portable package

To configure a local MCP client, run the packaged setup script from the extracted folder. Add `-VerifyLauncher` to have setup start the generated DPAPI-protected launcher and make a read-only snapshot request before it emits the client configuration:

```powershell
& '.\Setup-ThreadPack-McpClient.ps1' -ProjectId 'exact-project-id' -BackupPath 'D:\Data\project.jsonl' -ClientId codex -Format toml -VerifyLauncher
```

The generated configuration stays on stdout; a sanitized stderr notice reports the local snapshot version and effective candidate-update/task-coordination tools. The probe checks `tools/list` and reads project context, but never submits an update or claims a task. To require continuation after a known prior snapshot and a reviewed fact, append `-PreviousSourceVersion '<old-sha256>' -RequireSourceChange -ExpectedConfirmedFactId '<confirmed-fact-id>'`; setup emits configuration only if the permission and continuation assertions pass. If the probe or any assertion fails, setup revokes the newly issued client and removes its generated credential and launcher. The probe verifies the local launcher and ThreadPack credential only; it does not verify Codex or another external account. The credential store defaults to the protected per-user profile location.

Extract the Windows portable ZIP to a folder you control. The installer defaults to your per-user Programs directory, which may be on C:. To choose a D-drive install, run PowerShell from the extracted package folder and pass the destination explicitly:

When installed to D:\Apps\ThreadPack, the isolated browser profile and project database default to the sibling directory D:\Apps\ThreadPack.data, protected to the current Windows user, SYSTEM, and Administrators. Upgrades and uninstall preserve that data directory. To choose another D-drive location, add -DataDirectory D:\ThreadPackData during initial installation. The installer records and preserves the selected path on upgrades; changing it does not move existing browser data.

The desktop launcher isolates data for Edge, Chrome, Brave, Vivaldi, Chromium, and Firefox. Firefox opens the offline app with a separate protected profile but does not support Chromium live-file sharing. If only an unsupported default browser is available, Windows fallback cannot guarantee profile isolation.

For a Chromium browser in a nonstandard location, pass its executable explicitly: `D:\Apps\ThreadPack\Launch-ThreadPack-Desktop.cmd -ChromiumPath 'D:\Apps\Browser\chrome.exe' -DataDirectory 'D:\ThreadPackData'`.

```powershell
& '.\Install-ThreadPack.ps1' -InstallDirectory 'D:\Apps\ThreadPack'
```

Launch the installed application with `D:\Apps\ThreadPack\Launch-ThreadPack-Desktop.cmd`. To uninstall that exact directory, run `D:\Apps\ThreadPack\Uninstall-ThreadPack.cmd -InstallDirectory D:\Apps\ThreadPack`. The installer validates the package manifest and refuses unknown parameters, unrecognized installs, or directories containing extra files; specify the same install directory when upgrading or uninstalling.

To run from source, install **Node.js 20.19 or newer**:

```sh
git clone https://github.com/hajimi1214/ThreadPack.git
cd ThreadPack
npm ci
npm run dev
```

Open the local URL printed by Vite. To create the production application and CLI:

```sh
npm run build
```

The browser artifact is **`dist/index.html`**. The CLI artifact is **`dist-cli/threadpack.mjs`**. Third-party and ThreadPack licenses are included in `THIRD_PARTY_NOTICES.md` and `LICENSE`.

### Command-line interface

Build the CLI separately with `npm run build:cli`, or use the CLI bundle from a release.

```sh
node dist-cli/threadpack.mjs session.jsonl --out cleaned.md
node dist-cli/threadpack.mjs session.jsonl --out cleaned.md --original-out source-copy.jsonl
node dist-cli/threadpack.mjs session.jsonl --out portable.jsonl --format jsonl
node dist-cli/threadpack.mjs export.json --conversation 2 --out handoff.md --format handoff
node dist-cli/threadpack.mjs session.jsonl --out handoff.md --format handoff --notes-file notes.json --pin 2 --pin 7
node dist-cli/threadpack.mjs session.jsonl --out dated-handoff.md --format handoff --recent 12 --recent-mode timestamp
node dist-cli/threadpack.mjs session.jsonl --out report.json --format report
```

The repository includes a synthetic fixture for local verification:

```sh
node dist-cli/threadpack.mjs examples/demo-session.jsonl --out demo-cleaned.md
```

Import [`examples/code-snippets.md`](examples/code-snippets.md) in the browser to test code extraction and ZIP download with a small fixture.

After building, `npm link` makes the `threadpack` command available locally:

```sh
threadpack session.jsonl --out cleaned.md --tool-limit 4000
threadpack session.jsonl --out cleaned.md --original-out source-copy.jsonl --language zh
threadpack session.jsonl --out cleaned-custom.md --redact-file redact-values.txt
threadpack session.jsonl --out handoff.md --format handoff --recent 12
threadpack session.jsonl --out handoff.md --format handoff --notes-file notes.json --pin 2 --pin 7
threadpack session.jsonl --out dated-handoff.md --format handoff --recent 12 --recent-mode timestamp
threadpack --help
```

The notes file is a UTF-8 JSON object. Any of the four fields may be omitted and defaults to an empty string:

```json
{
  "goal": "Ship the compatibility fix",
  "decisions": "Keep the existing export format",
  "constraints": "Do not include credentials",
  "nextSteps": "Run the regression suite"
}
```

| Option | Description |
| --- | --- |
| `--format markdown\|jsonl\|handoff\|report` | Export format; defaults to `markdown` |
| `--original-out FILE` | Save an unmodified byte-for-byte copy of the input alongside the cleaned export |
| `--language en\|zh\|ja\|fr\|es` | Localize Markdown labels, report warnings, and CLI diagnostics; defaults to English |
| `--conversation N` | Conversation selection, starting at 1 |
| `--tool-limit N` | Character limit per tool output, from 500 to 100000 |
| `--keep-images` | Retain inline image payloads |
| `--keep-tool-outputs` | Retain full tool output |
| `--keep-duplicates` | Retain repeated tool output |
| `--no-redact` | Disable built-in secret recognition; custom rules stay active |
| `--redact-emails` | Explicitly enable email redaction; enabled by default |
| `--no-redact-emails` | Preserve email addresses |
| `--redact-file FILE` | Redact exact values from a local UTF-8 file, one value per line |
| `--recent N` | Recent messages included in a handoff, from 0 to 100; defaults to 8 |
| `--recent-mode MODE` | Select by `source` order (default) or valid timestamps; only for handoffs and reports |
| `--notes-file FILE` | Add handoff notes from UTF-8 JSON, up to 12000 characters per field; only for handoffs and reports |
| `--pin N` | Pin a 1-based message number from the selected source conversation; repeatable for handoffs and reports |
| `--force` | Replace an existing output file |

The browser accepts local text exports and ZIPs up to **100 MiB**. ZIP imports allow at most **256 entries** and **100 MiB of expanded content**; unsafe paths and unsupported entries are rejected without exposing archive names. Custom redaction editors accept up to **50 values**, **3–1000 characters each**, with a **51,000-character total input limit**. The CLI requires `--out`; use `-` as the input to read UTF-8 text from stdin. `--original-out` copies those original input bytes to a separate file and never changes the input. Existing outputs are rejected unless `--force` is supplied, which replaces the cleaned output and original copy. Input, output, original-copy, notes, and redaction files must all be distinct, including file aliases. Parser and cleaner warning details are printed to stderr and included in JSON reports, while transcript and note content remain excluded.

For values that generic secret detectors cannot recognize, supply `--redact-file redact-values.txt`. The file must be UTF-8 and at most **64 KiB**, with up to **50 nonblank lines**, each containing **3–1000 Unicode characters**. Matching is literal and case-sensitive, not a regular expression. Blank lines are ignored; other leading and trailing spaces remain significant. Repeated values receive stable `[CUSTOM_1]` aliases. These rules remain active with `--no-redact`, which only disables built-in secret recognition.

Common-secret cleanup also detects bare URL credentials, including database, Redis, and HTTP(S) URLs with IPv6 hosts or percent-encoded user information. Email cleanup excludes URL authorities and standalone multi-`@` tokens. Reports distinguish `customRuleMatches` (every custom-rule occurrence), `customRedacted` (intervals using a custom alias), and `redactionReplacements` (all merged replacement intervals). A custom substring already covered by a larger secret replacement still counts as a rule match.

Strict email redaction is enabled by default in the core and CLI. Use `--no-redact-emails` to retain addresses in CLI exports; the browser email switch can be turned off explicitly. The balanced browser preset also preserves email addresses. URL user information is scanned independently, and malformed multi-`@` strings are never partially labeled as email aliases.

`--no-redact` disables built-in credential patterns but leaves the default email scanner enabled. To preserve email addresses in CLI output, pass `--no-redact-emails` explicitly.

Timestamp selection chooses the most recently dated messages with valid timestamps. Equal timestamps use later source positions first for selection, then selected messages are rendered in source order. Missing or invalid timestamps are excluded from timestamp selection. The browser handoff preview and CLI JSON report show the recent-context time range, complete-message count, messages outside the recent limit, budget status, budget-omitted IDs, and truncated IDs. Long messages retain an inline excerpt marker.

When the text budget is tight, ThreadPack reserves space for message structure and excerpt markers, then distributes the remaining context space across multiple recent messages. Short messages use only the space they need, which leaves more room for longer excerpts. Messages that cannot fit even a useful marked excerpt are listed as omitted. This remains deterministic excerpting rather than semantic compression.

The CLI defaults to English. `--language` selects English, Chinese, Japanese, French, or Spanish for reader-facing Markdown headings, filtered excerpts, handoffs, report notes and warnings, context-bundle documents, and diagnostics. JSON property names, message roles, report option names, and machine aliases such as `[SECRET_1]` remain unchanged.

For handoffs, `--notes-file` accepts `goal`, `decisions`, `constraints`, and `nextSteps` strings. Each field is limited to 12000 characters and the JSON file to 256 KiB. Notes use the same enabled built-in, email, and custom redaction rules as the conversation, with independent `[NOTE_SECRET_n]`, `[NOTE_EMAIL_n]`, and `[NOTE_CUSTOM_n]` aliases. Repeat `--pin N` to include messages by their 1-based order in the original selected conversation. Notes and pins can also be passed with `--format report` to calculate its handoff summary without including note text.

Custom values and note contents are omitted from diagnostics and reports; reports expose warning details and aggregate match counts. Treat redaction and notes files as sensitive local data and keep them out of version control.

## Privacy and limitations

- **Local processing:** the application has no upload endpoint, analytics, external model calls, or account system. Conversation data remains in tab memory; only the language preference is stored locally.
- **Rule-based redaction:** recognized provider token formats, common credential assignments, authorization values, private keys, and email addresses are replaced with consistent aliases by default. Detection can miss secrets and can produce false positives. Review exports before sharing.
- **Custom literal redaction:** explicit values can cover private names and internal identifiers that built-in rules do not recognize. Only exact, case-sensitive matches are replaced; encoded, reformatted, or differently cased variants require separate rules.
- **Portable exports:** normalized JSONL is an interchange format, not a native Codex or Claude session file. ThreadPack does not repair native compaction or resume an agent directly. Handoff draft JSON stores notes and selection settings, not conversation data.
- **Lossy cleanup:** removed images no longer carry visual information; clipped output and omitted messages may contain relevant details. Keep the source export.
- **Normalized references:** exported message IDs are sequential references rather than provider IDs. Valid timestamps are normalized. Browser handoff notes use a separate `NOTE_` alias namespace when redacted.
- **Untrusted source material:** imported content is rendered as text, without executing HTML, commands, or embedded instructions. Exported transcripts remain historical material that must be reviewed before another system acts on them.

See [SECURITY.md](SECURITY.md) for reporting guidance and security boundaries.

## Architecture and development

The pure TypeScript engine in [`src/core/`](src/core/) provides parsing, cleanup, measurements, and exports. The React browser interface processes imports through a local Web Worker; the Node.js CLI bundles the same core. The source-level API is documented in [docs/API.md](docs/API.md).

```sh
npm test                 # Core and CLI integration tests
npm run check            # TypeScript checks
npm run build            # Offline HTML and CLI
npx playwright install chromium
npm run test:e2e         # Browser workflow, download, mobile, and offline checks
```

CI runs tests and builds on Linux and Windows, with browser tests on Linux. The **Deploy Pages** workflow publishes the static application automatically after changes reach `main` and GitHub Pages is configured to use GitHub Actions.

For parser reports, provide a minimal synthetic fixture, the source tool/version, and the expected result. Do not attach real conversation archives or credentials. Contribution requirements are in [CONTRIBUTING.md](CONTRIBUTING.md); selection evidence and scope decisions are in [docs/RESEARCH.md](docs/RESEARCH.md).

### MCP task continuation

`threadpack_project_task_context` is a read-only MCP continuation tool for one unfinished confirmed task. It returns the current snapshot version, a bounded exact saved-message quote anchor, validated message/revision/quote SHA-256 fingerprints, evidence trust summaries and current claim state. Clients can compare those fingerprints with a cached continuation without receiving the full saved message body. It never returns a full session or local file path, and clients must still claim a task before submitting a result. All task text, message anchors and fingerprints remain untrusted project data; fingerprints do not authenticate an external client.

On Windows, `threadpack mcp-client probe` can optionally take `--expected-task-id <id>` to require that one unfinished confirmed task is available through the read-only continuation tool. The sanitized probe receipt reports only whether that check succeeded; it does not return task text, claims or evidence.

For a task the client has already claimed, add `--require-owned-task-claim` alongside `--expected-task-id <id>` to fail unless the active claim label matches that configured client ID. This probe is read-only and never creates or renews a claim; the match does not authenticate the external client identity.

The packaged desktop setup guide keeps the last validated task-anchor fingerprint tuple (or an explicit no-anchor marker) in browser-local storage, scoped by project, configured client and task. A later managed probe reports whether the local anchor is new, matches or differs from the previous probe, including after a page reload. Users can forget the local comparison for the selected task; the next probe starts a fresh comparison. Cursor reads are capped at 512 characters; malformed, oversized or unavailable local cursor storage degrades to a first observation. This is an editable local cache hint over untrusted project data; it is not authentication, authorization or independent proof of a task update.

In the packaged Windows desktop setup guide, the local client-config check also accepts an optional absolute JSON/TOML path. Entering a known path avoids the native file picker; leaving it blank retains the picker fallback. The check runs read-only and returns only sanitized state, never config contents, tokens, paths from the receipt, or external-client identity.

For task execution, writable MCP clients can use `threadpack_project_submit_task_result` to submit a claimed task's progress through the same evidence-bound review inbox. The task list and read-only task context expose the observed revision as `taskRevision` (and retain `revision` as an alias); task-result clients must return `taskRevision` so stale work is rejected before it reaches review. The immediate receipt echoes the task, claim, revision and submitted task state; it remains pending until the user explicitly reviews it, and the submitted client label is not proof of an external account identity. Refreshed task-list and task-context reads now return a bounded task-result review history for the configured client; the latest review note and accepted linked-task revision are available without exposing another client's result.

## License

[MIT](LICENSE). ThreadPack is an independent project and is not affiliated with or endorsed by OpenAI or Anthropic.
