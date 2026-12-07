# Project memory review guide

For the current ThreadPack candidate build. Project memory stays in the current browser profile. Download backups regularly so clearing browser data does not remove your only copy. See the [README](../../README.md) for installation and startup.

[简体中文指南](project-memory-review.md)

## Five minutes: save your first review item

This example requires no API key, AI client or local signing identity.

1. Open the app, choose English and select **Projects**.
2. Enter `Memory review example` in **Project name** and select **Create project**.
3. In **Project memory**, select **Add fact**.
4. Set **Category** to **Constraints**, enter `Network scope` as the **Topic**, and enter `This project uses internal networks only.` as the **Fact or current state**.
5. Set **Evidence type** to **User entry without a source** and select **Save for review**.
6. Wait for the form to close. Check that the card shows **Needs review** and **User entered**.

You have saved a claim for review. It has no signed confirmation or external evidence yet.

To try conflict review, add a second entry with the same category and topic, but enter `This project may use public networks.` Select **Save for review** again. Both entries enter conflict review; see the steps below.

## Check and request persistent browser storage

In **Projects**, select **Run diagnostics** under **System diagnostics** and check **Persistent browser storage**. If the browser supports persistence and the status is not **Available**, select **Request persistent storage**. ThreadPack reads the browser-reported status again and reports whether it is granted, denied or could not be confirmed.

The request applies to ThreadPack data for this site origin in the current browser profile; it cannot target just one project. The browser may deny it. Even when the status is **Available**, persistent storage cannot restore site data that you clear or a lost browser profile. Continue to download and keep a separate project backup.

## Browse saved conversations

The current project's **Conversations** list shows up to 100 saved conversations per page. For later results, use **Previous** and **Next**, checking the page and range, for example **101–105 of 105 conversations**. Search covers the whole project and saved historical content; changing the search or project returns to the first page. The total counts all matches, not just the current page.

Loading has its own status. If a read fails, select **Retry loading** or change the search. Source review covers going back from a failed later page when no other operation is busy; this combination was not exercised in the browser run. Changing page or search closes the old conversation's history and restore confirmation; reopen the intended history in the current results before restoring. Pagination does not delete conversations or replace the memory panel's complete session-state index with the visible page. Exact totals and historical search still scan data and do not promise faster queries. The production build passes, and one targeted Chromium flow passes 1/1. See the [pagination report](../release/phase-reports/ultimate-stage8-session-pagination.md) for scope and limits. The fixed `80e2f98` local candidate package does not include this change.

## Read status, origin and confirmation separately

Check the statement, lifecycle status, entry origin and evidence on each card. They convey different information:

| Display | Meaning |
| --- | --- |
| User entered | A user entered the record. This does not confirm its contents. |
| AI proposal · not confirmed | An AI extraction candidate awaits user review. |
| Needs review | The entry still needs review, for example because it is new or conflicts with another entry. |
| Confirmed by user | A user confirmed it. Also check the signature authentication notice on the card. |
| Signed by this project’s local trusted key · not independent verification | This device authenticated a confirmation authorized by the project key. This proves neither a real-world identity nor the truth of the claim. |
| Confirmed status · no authenticated confirmation event | A historical status claim was retained, but this device has not authenticated its confirmation event. |
| Rejected, Superseded, Expired or Revoked | A historical record that is no longer a current fact. |

Categories cover goals, decisions and completed work, user preferences, constraints, next steps, risks and open questions. **Next steps** entries are tasks. Their **Task progress** is separate from review status: **Done** does not mean a claim is confirmed.

## Attach evidence and review its relationship

To cite a conversation, import it in the workbench, then select **Save current conversation** in the project. When adding a fact, choose **Saved conversation message** and inspect **Conversation**, **Evidence version**, **Cited message** and **Exact excerpt**. Use **Find a message** to locate earlier content.

**Exact source match** (`source_matched`) only means the excerpt matches a message in the selected saved version. It does not mean the evidence supports the statement. A message saying “do not use public networks” cannot support “public networks are allowed” merely because the text was matched.

When signed confirmation is enabled and the evidence permits relationship review, use **Evidence relationship** to select **Supports this statement**, **Contradicts this statement**, **Context only**, **Insufficient evidence** or **Not assessed**. These choices record your review; they are not independent verification.

For a **Repository observation** or **Test result**, enter a file path or result reference, Commit SHA and excerpt. A test result can also include a **Test command**. ThreadPack records these inputs; it does not inspect the repository or rerun the command.

When correcting or reconsidering a fact, the form lists its retained original citations. Each citation is checked again, and its relationship to the new statement needs a new review. If the source is unavailable or changed, follow the error message, choose a source again and save.

### Page through cited messages

Messages in the selected **Evidence version** display all search matches in pages of 100. Options include the original ordinal, role, message ID, version and body excerpt. Search matches role and body by case-insensitive substring; changing it returns to the first page. A selected message outside the current page or search remains an extra option, excluded from match totals and ranges.

For example, to cite message 105 in a historical version containing 105 saved messages:

1. Select that historical **Evidence version** and check **1–100 of 105 matching messages**.
2. Select **Next**, then choose the target among messages 101–105. Check its original ID, ordinal, version and excerpt.
3. Changing search or pages retains the selected ID and quote. Select **Locate selected message** to clear search and return to the selected message's page.
4. Check the statement and quote, then select **Save for review**. The resulting record needs review; exact source matching still requires a separate judgment about whether the evidence supports the claim.

Paging, search and Locate do not save project memories. A new citation must wait for its messages to load; if **Could not load the saved messages.** appears, follow the guidance to select an available source. Editing an earlier fact without replacing its citation retains the existing citation path; this does not establish readiness for a new citation.

This candidate source passes the build and one six-step Chromium flow, including five languages at 390px, historical pagination and actual review saves. See the [evidence message pagination report](../release/phase-reports/ultimate-stage8-evidence-message-pagination.md) for coverage limits. The fixed `80e2f98` local candidate package excludes this increment.

### View saved source

Select **View saved source** beside conversation evidence on a fact card to inspect a read-only message from the exact cited project, saved conversation version and message ID. The viewer includes the role, available timestamp and body. Select **Hide saved source** to close it.

It reads the exact saved version and does not switch to the latest conversation version. The viewer initially shows up to 12,000 characters. For longer messages, select **Show more** to display up to another 12,000 characters, and check the displayed-character count.

If an older citation has no saved revision fingerprint, the viewer will state that limitation. Reading the historical message does not establish a fingerprint match for that citation. A missing source, mismatched version or message, or failed stored-fingerprint check makes the source unavailable. You can retry; the reader does not fall back to the latest version.

Opening or closing the source does not edit the fact, evidence relationship or confirmation status, and does not raise its trust level. Review the excerpt in context to decide whether it supports the claim.

## Enable signed confirmations

Before confirming facts, complete these steps under **Verifiable project confirmations**:

1. Enter a **Recovery-kit passphrase (12+ characters)** and confirm it.
2. Select **Create local trust identity**.
3. Select **Download encrypted recovery kit**. Keep the file, passphrase and **Recovery public-key fingerprint** safe.
4. After saving the file, select **I saved the recovery kit**.
5. Check for **Signed confirmations are enabled on this device.** Then select **Confirm** on a review card, or **Confirm and save** in the new-fact form.

If **Confirm** is unavailable, check recovery-kit acknowledgment, the signing key and unresolved conflicts. Resolve linked conflicts before confirming a conflicting fact.

A local signature binds the event to a specific fact version and its evidence. It proves authorization by the project key. You still need to judge the statement and evidence.

## Review conflicts together

1. Select **Review conflicts** in the warning, or check **Unresolved conflicts only**. Entering the queue clears search and resets category, lifecycle and task-progress filters to **All**.
2. Check **Showing X of Y conflicting facts.** The count is facts, so one conflicting pair usually counts as two. Ordinary review candidates and terminal history do not enter the queue just because of their status.
3. Read each statement, source and trust notice. **Compare linked facts** is expanded in the queue. If a linked record cannot be loaded, leave the item for review and check its source.
4. For a claim you will not use, select **Reject**, read the prompt, then select **Confirm rejection**. Use **Correct or replace** when needed. ThreadPack does not decide which claim is right.
5. Check the queue and card states after each action. When the final conflict is resolved, the queue shows **There are no unresolved conflicts.** Select **View all memories** to return to the full list.

For the network example, reject the public-network claim if you decide to keep the internal-network constraint. The remaining entry may still show **Needs review** and require a separate confirmation. An empty conflict queue does not confirm all memories.

You can apply search and other filters inside the queue. If X is smaller than Y, those filters hide some conflicting facts. **View all memories** exits the queue and clears those filters. Switching projects does not carry over the previous project's queue state.

If saving or reviewing fails, read the error, check whether the card is still awaiting review, then retry. Clicking a button alone does not establish success.

## Correct, reject, revoke and expire records

| Intent | Action and result |
| --- | --- |
| Defer a decision | Select **Needs review**. Check the card's confirmation notice to see whether a previous confirmation remains valid. |
| Reject a claim | Select **Reject** → **Confirm rejection**. The record remains as **Rejected** in history. |
| Change content | Select **Correct or replace**, or **Update task** for a task. The form loads the earlier statement and citations; saving creates a new entry. |
| Formally replace a fact | Choose an eligible entry under **Replaces an earlier fact**, then **Confirm and save**. Only authenticated, currently confirmed facts without unresolved conflicts are offered. |
| Propose a correction first | Edit, then select **Save for review**. This does not mark the earlier fact **Superseded**. |
| Withdraw a confirmation | On a confirmed card, select **Revoke** → **Confirm revocation**. The fact remains as **Revoked**. |
| Reopen a historical question | On a terminal record, select **Reconsider as a new review item**, edit, then **Save for review**. The new entry links to the original; the original does not become current again. |
| Set an expiration date | Enter **Valid until (optional)**. The date uses the browser's local calendar and ends at 23:59:59 that day. Expired entries are projected as **Expired** and excluded from current context. |

Duplicate protection applies to the same normalized statement as a rejected claim. To review it again, use the linked reconsideration action rather than creating another ID to bypass rejection history. This does not detect every paraphrase.

Expand a card's **Status history** to see recorded changes, times and event authentication notices. History does not independently verify the claim. Replacement and reconsideration entries also summarize their links to earlier facts.

### Revoke an accepted update

When an accepted record exists, find it under the current project's **Update audit history** and select **Revoke accepted update**. Check the project name, topic, candidate statement and **Linked fact ID** in the confirmation, then select **Confirm revocation**. The linked fact enters the terminal **Revoked** state and update/fact history remains. Previously rejected or superseded facts do not automatically become current again.

The confirmation initially focuses **Cancel**. Cancel or Escape closes it and returns focus to the original button. If the update changed or is no longer revocable, review it again before reopening confirmation. A write failure keeps the confirmation and error available for retry; check the resulting state instead of treating a click as success. Switching project closes the prior project's confirmation.

The repaired production build and one targeted Chromium flow pass (1/1, four steps), covering five languages, cancellation, project isolation, changed-target refusal and retry. The synthetic project has no signing identity, so signed revocation remains unverified. The first layout failure remains retained; see the [revocation confirmation report](../release/phase-reports/ultimate-stage8-update-revocation-confirmation.md) for scope. The fixed `80e2f98` local candidate package does not include this change.

## Browse the project memory timeline

**Project memory timeline** is collapsed by default. Select its heading to expand it. It combines status events for the current project's current facts and terminal history, independently of the memory list's search and browsing filters. Events appear newest first, with up to 50 per page. Use **Previous** and **Next** to change pages.

Each event shows the fact's current topic and category, the recorded status, its time and an authentication notice. Topic and category are not historical snapshots from when the event occurred. Check each event's notice:

- **Status event authenticated by this local project key** means this device authenticated the corresponding project-key event. It does not independently establish the claim's truth.
- **Status event is not authenticated on this device** applies to that event. Another authenticated event for the same fact does not authenticate this one.
- **Projected from the expiration date** identifies a date-derived expiration state. It is not an additional signed expiration event and does not gain authentication from the projection.
- **Date unavailable** means the time could not be parsed. Do not infer a precise event order from that entry.

Select **View fact** to clear the memory list's search and all browsing filters, leave the conflict queue, and scroll and focus the corresponding fact card. This does not confirm the fact or resolve its conflicts.

For example, after rejecting a review candidate, expand the timeline to inspect its review and rejection entries, then select **View fact** to inspect the card and evidence. The timeline browses saved project status; it is not a complete audit log or an independent investigation.

## Automatic display of memory expiration

In the current candidate, leaving the project memory panel open updates the read-only memory status and timeline at saved expiration dates. Returning focus to the window or making the tab visible also rechecks the time. A changed projection clears an old generated context; build it again. A focus wake that leaves state unchanged preserves valid context.

**Projected from the expiration date** identifies a date-derived view, not a new background signature. The clock does not read or write project storage or clear an editing draft. Later explicit storage operations retain the existing expiration-recording flow. Browsers may delay timers in background tabs, and system-clock changes can affect when the display updates. See the [expiration-clock report](../release/phase-reports/ultimate-stage8-memory-expiry-clock.md) for runtime verification scope.

## Prepare local client credential commands

1. In the current project's **MCP client setup guide**, enter a single CLI executable or command name. Enable local client identity to edit the client ID and registry-file path. Use a CLI version matching the page and first inspect `threadpack mcp-client --help`.
2. Expand **Local client credential command guide**. It defaults to listing this project's clients and PowerShell. Check the displayed project ID and select the shell your terminal uses.
3. Choose list, issue, rotate or revoke, then inspect **Command to run manually** and **Executable and arguments JSON**. Every command carries the current project ID. Issuance is read-only unless you explicitly select candidate-update or task-coordination permissions above; rotation preserves existing permissions.
4. After review, run the command yourself in a local terminal and inspect the CLI result. The page does not execute commands, read the registry or check success. Issue and rotate deliver a token once in CLI output; keep it in protected local secret storage, away from project memory, logs and reports.

`list --project-id` filters to that project. A project mismatch refuses guarded `rotate` and `revoke` operations. This helps prevent wrong-project operations; it does not add identity authentication. Old scripts that omit the option retain their behavior. To change permissions, issue a new client ID and then revoke the old one; a revoked ID cannot be issued again. Revocation neither reclaims existing copies nor restricts the client's other tools.

Paths are literal and do not expand environment variables or `~`. PowerShell text accepts letters, numbers, spaces and `_ . : / \ -` only. Otherwise valid paths with parentheses, apostrophes or other characters retain argument JSON only. JSON is not a terminal command: configure those arguments safely for the actual launcher rather than pasting it into a terminal. POSIX output quotes each argument but does not prove compatibility with every custom wrapper. Invalid inputs produce no runnable output. See the [command contract](../architecture/mcp-client-command-guide.md) and [focused verification report](../release/phase-reports/ultimate-stage6-client-credential-guide.md).

## Read through a configured MCP client

In the project's **MCP client setup guide**, expand **Read project memory after connecting** to select either read-only JSON request example. This panel provides instructions; it does not send requests or prove a connection. Invoke tools through a client you have already configured and authorized.

Minimal bounded-context request:

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"threadpack_project_context_bounded","arguments":{"maxBytes":24576}}}
```

`maxBytes` defaults to 24,576 and accepts 4,096–262,144. It limits the complete JSON-RPC response line in UTF-8 bytes, including the final LF; it is not a model-token count. Check the response's `coverage`: omission to fit the budget does not mean a record is absent. The server launch configuration selects the authorized project; do not add a `projectId` argument.

To start an independent complete-index read, request its first page:

```json
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"threadpack_project_index_page","arguments":{"maxBytes":24576,"offset":0,"limit":100}}}
```

To bind that index to the preceding context, put the context response's complete, actual `snapshot` in `arguments.snapshot` before sending the first page. Continue with the returned `nextOffset` and same snapshot; do not invent a fingerprint or combine pages from different snapshots. Assemble a complete baseline only after snapshots match, offsets are continuous, IDs are unique, accumulated rows match `totalCount` and the final page returns `complete:true`. On `SNAPSHOT_CHANGED`, discard the current page group and reread. A partial index is not a complete baseline.

A snapshot checks read-version consistency; it does not authenticate identity or prove a claim true. See the [MCP reading-guide report](../release/phase-reports/ultimate-stage8-mcp-reading-guide.md) and the [interface contract](../architecture/mcp-bounded-response.md).

## Restore a saved conversation version

Open **Version history** beside a saved conversation, find the target version and select **Restore**. Check the conversation and version in the prompt, then choose **Confirm restore** or **Cancel**. Opening or cancelling the prompt does not write anything.

A successful restore retains old history and makes the selected content the current saved version. Identical content creates no additional version. Existing memory citations and confirmation states do not automatically change; viewing a citation still uses its specified historical version. A failed write shows an error and keeps the confirmation target available for retry. Switching project or conversation history closes the prompt.

See the [revision-restore confirmation report](../release/phase-reports/ultimate-stage8-revision-restore-confirmation.md) for focused Chromium evidence and limits.

## Back up, restore and re-trust

A project backup and an encrypted recovery kit serve different purposes. The backup restores project content and history. The recovery kit restores or re-trusts the project identity on another device. Keep both.

1. In project details, select **Download backup**. It contains unredacted conversations and project records; protect it as sensitive data.
2. In **Local project library**, select **Restore backup** and choose a ThreadPack project backup.
3. Under **Review backup before restoring**, inspect the version, counts and memory-status preview. The importer accepts v1–v9; legacy migration and detailed record validation continue during restore.
4. Select **Restore as a separate project**. Restore does not replace an existing project. If the same backup was already imported, ThreadPack opens that imported project and keeps its current data.
5. Wait for **Backup import result** and check the migration path, record validation and trust notices. After an interruption, select the original file again; ThreadPack checks the saved prefix before attempting to resume.
6. Imported confirmation and lifecycle signatures are unauthenticated on this device by default. Under **Verifiable project confirmations**, choose the **Recovery kit JSON file**, enter its passphrase and the previously saved fingerprint, then select **Re-trust this device**.

Re-trusting requires the matching recovery kit, passphrase and fingerprint. Importing a backup, seeing a historical confirmed label or checking a file hash does not establish local trust. Use the same recovery process if the private key is missing.

The interface also offers **Rotate signing key**. Other eligible active signing keys can be revoked with **Revoke key** and its confirmation prompt. Key operations differ from revoking a fact; existing signed history is retained.

Full compatibility acceptance against real historical backup corpora remains incomplete. Recovery after forced process termination, power loss or disk exhaustion has not been verified. Keep the original backup until you have checked the restored results.

## Prepare context for the next AI

Under **Generate project context**, enter **What does the next task need to know?** Set category, lifecycle, trust and character-budget filters as needed, then select **Build context**. Review omitted items, conflicts and review signals before selecting **Copy context**, **Download context** or **Export AI context pack**.

A context pack is a snapshot at export time and does not sync automatically. MCP configuration guidance and local checks do not prove a client called tools or continued the task. Full real-client acceptance for bidirectional WorkBuddy–Codex review handoff remains incomplete. WorkBuddy's other local-tool permission boundaries remain open. ThreadPack project authorization cannot constrain every external-client tool or grant access to arbitrary web accounts.

Optional AI extraction is off by default. A request is sent only after you enable it for the session, configure the endpoint and model, enter an API key, select conversations and choose **Extract suggestions**. The request includes selected, length-limited excerpts, project status and confirmed-fact summaries. Results remain review candidates. The API key stays in the current page's memory only.

### Choose conversations for AI extraction

After selecting **Enable AI suggestions for this session**, enter part of a saved title, such as `Deployment notes`, in **Search conversation titles**. This searches titles, not message bodies. Search ignores letter case and normalizes compatibility characters, such as full-width and half-width letters. Each page contains up to 30 choices; use **Previous** and **Next** to reach other conversations. Changing search returns to the first page.

Select up to four conversations. Selection persists across pages and searches. Inspect every choice under **Selected conversations**, using its remove button to deselect an item hidden by the current results. An item showing only a conversation ID no longer has a title in the available list; remove it and choose an available source. After checking sources, configure the endpoint, model and API key, then select **Extract suggestions**. Browsing, searching and selecting do not submit an AI request. Search, source selection, paging and removal are unavailable while extraction is busy. Switching project clears this panel's selection, search, API key and unsaved drafts.

This increment also repairs saved-message ID compatibility in the reader shared by AI extraction and evidence editing. The repaired production build and one targeted Chromium flow pass (1/1); the first failure remains retained. A simulated endpoint does not establish real AI-service acceptance. Unavailable-ID fallback and page shrinkage after refresh have static-review coverage only. See the [AI source selector report](../release/phase-reports/ultimate-stage8-ai-session-selector.md) for scope. The fixed `80e2f98` local candidate package does not include this change.

## Sources and verification scope

Action labels and behavior follow the current [English UI text](../../src/locales/en.ts), [project memory panel](../../src/projects/ProjectMemoryPanel.tsx) and [project store](../../src/projects/store.ts). See the [trusted-memory model](../architecture/trusted-memory-model.md) and [trust boundary](../security/trust-boundary.md) for lifecycle and trust details, and the [Stage 6 report](../release/phase-reports/ultimate-stage6-client-ecosystem.md) for real-client limitations.

One comprehensive targeted Chromium conflict-queue flow passed. It covers five-language labels, filter reset, project isolation, failure retention and retry resolution; see the [test](../../tests/browser/memory-conflict-review.spec.ts) and [execution record](../release/evidence/ultimate-stage8/continuation-20261207/chromium-conflict-review.txt). This is not acceptance for all platforms or the whole product. This guide was checked against code and existing execution evidence; no separate manual walkthrough was performed.

The targeted Chromium timeline flow passed (1/1, exit 0), as did the build and type check. See the [timeline report](../release/phase-reports/ultimate-stage8-memory-timeline.md) and [test](../../tests/browser/memory-timeline.spec.ts) for scope. That timeline test's expiration-projection assertion uses a returned read-only fixture after a real import. It does not establish automatic expiry, long-running timers or failure recovery.

The later [expiration-clock flow](../release/phase-reports/ultimate-stage8-memory-expiry-clock.md) separately passed one Chromium test (1/1, exit 0, one worker, zero retries). It reads saved deadlines from real IndexedDB, crosses a deadline with a controlled browser clock, and dispatches focus after a system-time jump. It covers card/timeline updates, stale-context invalidation and retained draft text/input focus. All object-store record snapshots compare equal, supporting no observed record modification during the tested flow; the absence of clock-driven storage reads comes from source review. Visibility-change events, project-switch/unmount cleanup, clock rollback, native background throttling and long timers were not accepted at runtime.

The [MCP reading-guide flow](../release/phase-reports/ultimate-stage8-mcp-reading-guide.md) separately passed one Chromium test (1/1, exit 0, one worker, zero retries), covering five languages, keyboard use, a 390px layout, two valid JSON examples, no additional requests or picker calls while reading, unchanged project data and original configuration copying. Clipboard and picker APIs use test stubs; no real MCP client/server call or native permission check was performed. These two flows reused the same production preview but ran separately. The first shared build's four TS2352 test-type failures remain retained; after correcting only the assertion types, the second build passed. These results are not full-suite, multiple-browser or real cross-AI handoff acceptance.

The [credential command guide](../release/phase-reports/ultimate-stage6-client-credential-guide.md) separately passes 3/3 project-guard API/source CLI tests, 5/5 helper/synthetic Windows wrapper tests and one Chromium flow (1/1) covering four operations, permission separation, five languages and unchanged project records. The initial 0/1 browser locator failure remains retained; only four test locators changed afterward. The shared production build and final test-source type check pass. Browser checks cover the command guide with clipboard/picker stubs, not real credential issuance or external-client acceptance.

Saved-source viewing follows the integrated [read-only viewer](../../src/projects/EvidenceSourceViewer.tsx) and [historical-source reader](../../src/projects/evidence-source-view.ts). The [source-reader helper tests](../../tests/evidence-source-view.test.ts) passed 9/9, the integrated Chromium flow passed 1/1, and the build passed. The [saved-source report](../release/phase-reports/ultimate-stage8-saved-evidence-source.md) records scope and the retained first failure. Other browsers, complete suites and manual assistive-technology acceptance were not run; these focused passes do not establish complete product acceptance.
