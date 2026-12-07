# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: project-storage-persistence.spec.ts >> persistent storage requests stay explicit, origin-wide, truthful, localized and outside project data
- Location: tests\browser\project-storage-persistence.spec.ts:52:1

# Error details

```
Error: expect(locator).toBeDisabled() failed

Locator: locator('.project-dialog').locator('.project-diagnostics').getByRole('button', { name: 'Request persistent storage', exact: true })
Expected: disabled
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeDisabled" locator('.project-dialog').locator('.project-diagnostics').getByRole('button', { name: 'Request persistent storage', exact: true }) with timeout 5000ms
  - waiting for locator('.project-dialog').locator('.project-diagnostics').getByRole('button', { name: 'Request persistent storage', exact: true })

```

```yaml
- link "Skip to main content":
  - /url: "#main-content"
- banner:
  - link "ThreadPack":
    - /url: "#"
    - text: ThreadPackv1.7.1
  - navigation "Workbench":
    - button "Workbench"
    - button "Handoff builder" [disabled]
    - button "Projects":
      - img
      - text: Projects
  - button "Quick actions":
    - img
    - text: Ctrl K
  - button "How it works":
    - img
    - text: How it works
  - img
  - combobox "Language / 语言":
    - option "English" [selected]
    - option "简体中文"
    - option "日本語"
    - option "Français"
    - option "Español"
  - img
- main:
  - text: Local conversation tools
  - heading "Clean conversations. Export what you need." [level=1]
  - paragraph: Open a conversation file, remove bulky content, and export a cleaned copy or handoff.
  - strong: Workbench
  - text: Local processing
  - img
  - strong: All processing stays on this device
  - text: Codex · Claude Code · ChatGPT · Claude · JSON · Markdown
  - button "Import file"
  - 'button "Drop a conversation here or choose a file · up to 100 MiB · ZIP: 256 entries / 100 MiB expanded"':
    - img
    - strong: Drop a conversation here
    - text: "or choose a file · up to 100 MiB · ZIP: 256 entries / 100 MiB expanded"
  - button "Try the demo":
    - img
    - text: Try the demo
  - button "Paste text":
    - img
    - text: Paste text
  - region "Preview cleanup.":
    - text: SAMPLE DATA
    - heading "Preview cleanup." [level=2]
    - paragraph: Compare original and cleaned text using a sample conversation.
    - img
    - text: Local processing
    - img
    - text: Review changes
    - img
    - text: Handoff builder
    - button "Explore the sample":
      - text: Explore the sample
      - img
    - link "GitHub":
      - /url: https://github.com/hajimi1214/ThreadPack
      - img
      - text: GitHub
      - img
    - button "Share ThreadPack":
      - img
      - text: Share ThreadPack
    - strong: Original
    - text: conversation.jsonl All processing stays on this device 01 API_KEY="demo_value_for_documentation_only_12345678" 02 CONTACT=developer@example.test
    - img
    - strong: Packed
    - text: threadpack-transcript.md 01 API_KEY="[SECRET_1]" 02 CONTACT=developer@example.test
    - paragraph:
      - img
      - text: Keep the context you need for the next conversation.
  - region "Start with your export":
    - heading "Start with your export" [level=2]
    - paragraph: "Codex / Claude Code: open a JSONL session file."
    - paragraph: "ChatGPT / Claude: open the downloaded JSON export."
    - paragraph: No export file? Paste text or Markdown.
    - link "Import guide":
      - /url: https://hajimi1214.github.io/ThreadPack/import-guide.html
      - text: Import guide
      - img
  - img
  - text: Codex & Claude Code
  - img
  - text: ChatGPT & Claude
  - img
  - text: Markdown & text
- contentinfo:
  - img
  - text: ThreadPack · Conversation tools Local processing /
  - link "Open-source licenses":
    - /url: ./third-party-licenses.txt
  - text: / MIT
- dialog "Local project library":
  - button "Close":
    - img
  - img
  - text: Projects
  - heading "Local project library" [level=2]
  - paragraph: Save conversations and project notes on this device. Saving is always explicit.
  - button "Restore backup":
    - img
    - text: Restore backup
  - button "Restore backup"
  - region "System diagnostics":
    - heading "System diagnostics" [level=3]:
      - img
      - text: System diagnostics
    - paragraph: Check local project storage and browser capabilities, then download a report to share with support.
    - button "Run diagnostics" [disabled]
    - paragraph: 2 active projects · 0 archived projects
    - list:
      - listitem:
        - text: Local project database
        - strong: Available
      - listitem:
        - text: Web Crypto
        - strong: Available
      - listitem:
        - text: Secure browser context
        - strong: Available
      - listitem:
        - text: Shared project file access
        - strong: Available
      - listitem:
        - text: Update inbox file access
        - strong: Available
      - listitem:
        - text: Browser storage estimate
        - strong: Available
    - paragraph: Approximate browser-origin storage usage 0 bytes / 1,000,000 bytes
    - paragraph: Persistent browser storage Unavailable
    - button "Requesting storage persistence…" [disabled]
    - status: Requesting storage persistence…
    - paragraph: This request applies to all ThreadPack projects stored by this site in this browser. Persistent storage does not restore cleared site data or a lost browser profile. Keep a separate backup.
    - paragraph: Report generated Dec 7, 2026, 5:11 PM
    - paragraph: The report excludes project names, conversation content, local file paths, credentials and stack traces.
    - region "Recent application events":
      - heading "Recent application events" [level=4]
      - paragraph: This tab keeps up to 100 recent event times and fixed event codes. Error text, project data and stack traces are not recorded.
      - paragraph: No application events have been recorded in this tab.
    - paragraph: Enter a short description and reproduction steps to enable the report download.
    - text: Issue summary
    - textbox "Issue summary"
    - text: Steps to reproduce
    - textbox "Steps to reproduce"
    - paragraph: The downloaded report includes the text you enter here, ThreadPack version, browser details, diagnostic results and up to 100 fixed event codes with timestamps from this tab. It excludes raw error messages, project content and stack traces. Review it before sharing.
    - button "Download support report" [disabled]:
      - img
      - text: Download support report
  - text: Project name
  - textbox "Project name"
  - button "Create project" [disabled]:
    - img
    - text: Create project
  - region "Projects":
    - button "Persistence origin project B Dec 7, 2026, 5:11 PM" [pressed]:
      - strong: Persistence origin project B
      - text: Dec 7, 2026, 5:11 PM
    - button "Persistence origin project A Dec 7, 2026, 5:11 PM":
      - strong: Persistence origin project A
      - text: Dec 7, 2026, 5:11 PM
  - heading "Persistence origin project B" [level=3]
  - text: Updated · Dec 7, 2026, 5:11 PM
  - button "Download backup":
    - img
  - button "Archive project":
    - img
  - button "Delete project":
    - img
  - strong:
    - img
    - text: Connect live local state
  - text: Choose a new empty file in a location you control. It contains unredacted history and updates automatically after project changes.
  - button "Connect live local state":
    - img
    - text: Connect live local state
  - strong:
    - img
    - text: AI update inbox
  - text: Connect a local inbox for candidate updates. Nothing changes until you review it.
  - button "Connect inbox" [disabled]:
    - img
    - text: Connect inbox
  - group: MCP client setup guide
  - text: Project name
  - textbox "Project name": Persistence origin project B
  - text: Current status
  - textbox "Current status"
  - text: Important records
  - textbox "Important records"
  - button "Save project details"
  - region "Project memory 0":
    - heading "Project memory 0" [level=3]:
      - img
      - text: Project memory 0
    - paragraph: Source-linked facts, review states, conflicts, and task progress.
    - button "Add fact":
      - img
      - text: Add fact
    - region "Verifiable project confirmations":
      - img
      - strong: Verifiable project confirmations
      - paragraph: Confirmations are signed by a local key. The encrypted recovery kit is needed to restore or re-trust this project identity on another device.
      - text: Recovery-kit passphrase (12+ characters)
      - textbox "Recovery-kit passphrase (12+ characters)"
      - text: Confirm recovery-kit passphrase
      - textbox "Confirm recovery-kit passphrase"
      - button "Create local trust identity" [disabled]:
        - img
        - text: Create local trust identity
    - paragraph: No project facts have been recorded.
    - group: Project memory timeline
    - group:
      - img
      - text: Optional AI extraction +
    - region "Generate project context":
      - heading "Generate project context" [level=3]
      - img
      - textbox "What does the next task need to know?"
      - text: Character budget
      - combobox "Character budget":
        - option "4,000"
        - option "8,000"
        - option "12,000" [selected]
        - option "24,000"
        - option "48,000"
        - option "100,000"
      - button "Build context"
      - text: Category
      - combobox "Category":
        - option "All" [selected]
        - option "Goal"
        - option "Decisions & completed work"
        - option "User preference"
        - option "Constraints"
        - option "Next steps"
        - option "Risk"
        - option "Open question"
      - text: Lifecycle
      - combobox "Lifecycle":
        - option "All" [selected]
        - option "Current"
        - option "Historical"
        - option "AI proposal · not confirmed"
        - option "Confirmed by user"
        - option "Needs review"
        - option "Rejected"
        - option "Superseded"
        - option "Expired"
        - option "Revoked"
      - text: Trust
      - combobox "Trust":
        - option "All" [selected]
        - option "Authenticated"
        - option "Unverified"
        - option "AI proposal"
      - text: Fact ID
      - textbox "Fact ID"
      - text: Source session
      - combobox "Source session":
        - option "All" [selected]
      - text: Evidence kind
      - combobox "Evidence kind":
        - option "All" [selected]
        - option "Saved conversation message"
        - option "Repository observation"
        - option "Test result"
        - option "User entry without a source"
      - text: Evidence reference
      - textbox "Evidence reference"
      - text: Updated after
      - textbox "Updated after"
      - button "Import baseline for changes"
      - button "Download state baseline"
      - button "Import baseline for changes"
  - heading "Conversations 0" [level=3]
  - img
  - searchbox "Search project history…"
  - paragraph: No conversations saved in this project.
  - paragraph: To add project history, return to the workbench, import a conversation, then save it here.
  - button "Return to workbench"
  - paragraph:
    - img
    - text: Projects stay in this browser profile by default. Optional live sharing writes the selected project to a private file for local MCP clients.
  - paragraph:
    - img
    - text: Backups contain unredacted conversations and project notes. Keep backup files private.
```

# Test source

```ts
  114 |   expect((await stubState()).persistCalls).toBe(0);
  115 |   await run.click();
  116 |   await expect(diagnostics).toContainText('Persistent browser storage');
  117 |   await expect(diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true })).toBeVisible();
  118 |   expect((await stubState()).persistCalls).toBe(0);
  119 | 
  120 |   const originalStoredState = await readStoredState(page);
  121 |   const timestamp = await diagnostics.locator('p').filter({ hasText: /Report generated/ }).textContent();
  122 |   const checks = await diagnostics.locator('li').allTextContents();
  123 |   const request = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  124 |   await request.click();
  125 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceDenied);
  126 |   expect((await stubState()).persistCalls).toBe(1);
  127 |   expect(await diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }).textContent())
  128 |     .toContain(dictionary('en').projectDiagnosticUnavailable);
  129 | 
  130 |   // The permission belongs to this origin and remains in flight across project selection.
  131 |   await page.evaluate(() => {
  132 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  133 |     state.deferredPersist = true;
  134 |     state.deferredStatus = true;
  135 |     state.deferredResult = true;
  136 |   });
  137 |   const retry = diagnostics.locator('.project-persistence-request');
  138 |   await retry.evaluate(button => {
  139 |     // Dispatch twice synchronously so the ref guard is exercised before a state-driven render.
  140 |     button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  141 |     button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  142 |   });
  143 |   await expect(retry).toBeDisabled();
  144 |   await expect(run).toBeDisabled();
  145 |   await expect.poll(async () => (await stubState()).persistCalls).toBe(2);
  146 |   await secondProject.click();
  147 |   await expect(secondProject).toHaveClass(/active/);
  148 |   expect((await stubState()).persistCalls).toBe(2);
  149 |   await page.evaluate(() => (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.());
  150 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceGranted);
  151 |   await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
  152 |     .toContainText(dictionary('en').projectDiagnosticAvailable);
  153 |   await expect(diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true })).toHaveCount(0);
  154 |   expect(await diagnostics.locator('p').filter({ hasText: /Report generated/ }).textContent()).toBe(timestamp);
  155 |   expect(await diagnostics.locator('li').allTextContents()).toEqual(checks);
  156 |   expect(await readStoredState(page)).toEqual(originalStoredState);
  157 | 
  158 |   // API rejections and unverifiable responses retain the last readable state and expose fixed feedback.
  159 |   await page.evaluate(() => {
  160 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  161 |     state.deferredPersist = false;
  162 |     state.persisted = false;
  163 |     state.persistError = true;
  164 |   });
  165 |   await run.click();
  166 |   await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  167 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  168 |   await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
  169 |     .toContainText(dictionary('en').projectDiagnosticUnavailable);
  170 |   expect((await stubState()).persistCalls).toBe(3);
  171 | 
  172 |   await page.evaluate(() => {
  173 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  174 |     state.persistError = false;
  175 |     state.persistResult = undefined;
  176 |   });
  177 |   await run.click();
  178 |   await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  179 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  180 |   expect((await stubState()).persistCalls).toBe(4);
  181 | 
  182 |   // The report can be stale while the origin state changes; re-query it before calling persist().
  183 |   await page.evaluate(() => { (window as StoragePersistenceStub).__threadpackStoragePersistence!.persisted = false; });
  184 |   await run.click();
  185 |   const checkBeforeRequest = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  186 |   await expect(diagnostics).toHaveAttribute('aria-busy', 'false');
  187 |   await expect(checkBeforeRequest).toBeVisible();
  188 |   await page.evaluate(() => { (window as StoragePersistenceStub).__threadpackStoragePersistence!.persisted = true; });
  189 |   await checkBeforeRequest.click();
  190 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceGranted);
  191 |   expect((await stubState()).persistCalls).toBe(4);
  192 | 
  193 |   await page.evaluate(() => {
  194 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  195 |     state.persisted = false;
  196 |     state.persistedErrorOnCall = state.persistedCalls + 3;
  197 |   });
  198 |   await run.click();
  199 |   await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  200 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  201 |   expect((await stubState()).persistCalls).toBe(5);
  202 | 
  203 |   // A true request return does not prove persistence when the final status is still false.
  204 |   await page.evaluate(() => {
  205 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  206 |     state.persisted = false;
  207 |     state.deferredPersist = true;
  208 |     state.deferredResult = true;
  209 |     state.deferredStatus = false;
  210 |   });
  211 |   await run.click();
  212 |   const unverifiableRequest = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  213 |   await unverifiableRequest.click();
> 214 |   await expect(unverifiableRequest).toBeDisabled();
      |                                     ^ Error: expect(locator).toBeDisabled() failed
  215 |   await page.evaluate(() => (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.());
  216 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  217 |   await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
  218 |     .toContainText(dictionary('en').projectDiagnosticUnavailable);
  219 |   await expect(diagnostics).not.toContainText(dictionary('en').projectPersistenceGranted);
  220 |   expect((await stubState()).persistCalls).toBe(6);
  221 | 
  222 |   // If the API already reports true, diagnostics preserve that fact and skip a new request.
  223 |   await page.evaluate(() => {
  224 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  225 |     state.persisted = true;
  226 |     state.deferredPersist = false;
  227 |     state.persistedErrorOnCall = 0;
  228 |   });
  229 |   await run.click();
  230 |   await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
  231 |     .toContainText(dictionary('en').projectDiagnosticAvailable);
  232 |   expect((await stubState()).persistCalls).toBe(6);
  233 | 
  234 |   // Unsupported implementations stay read-only and explain why no action is available.
  235 |   await page.evaluate(() => {
  236 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  237 |     state.persisted = false;
  238 |     state.persistSupported = false;
  239 |   });
  240 |   await run.click();
  241 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceUnsupported);
  242 |   expect((await stubState()).persistCalls).toBe(6);
  243 | 
  244 |   await page.evaluate(() => {
  245 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  246 |     state.persistSupported = true;
  247 |     state.persistResult = false;
  248 |   });
  249 |   for (const locale of SUPPORTED_LANGUAGES) {
  250 |     const t = dictionary(locale.code);
  251 |     await page.setViewportSize({ width: 1440, height: 1000 });
  252 |     await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
  253 |     await expect(dialog.locator('.project-list-item.active')).toContainText('Persistence origin project B');
  254 |     await run.click();
  255 |     const localizedRequest = diagnostics.getByRole('button', { name: t.projectPersistenceRequest, exact: true });
  256 |     await localizedRequest.focus();
  257 |     await page.keyboard.press('Enter');
  258 |     await expect(diagnostics.getByRole('status')).toHaveText(t.projectPersistenceDenied);
  259 |     await expect(diagnostics.locator('p').filter({ hasText: t.projectDiagnosticPersistence.split('{status}')[0] })).toBeVisible();
  260 |     await expect(diagnostics).toContainText(t.projectPersistenceScope);
  261 |     await expect(diagnostics).toContainText(t.projectPersistenceBackupHint);
  262 |     await page.setViewportSize({ width: 390, height: 844 });
  263 |     const dimensions = await page.evaluate(() => ({
  264 |       viewport: document.documentElement.clientWidth,
  265 |       document: document.documentElement.scrollWidth,
  266 |       dialog: document.querySelector<HTMLElement>('.project-dialog')!.scrollWidth,
  267 |     }));
  268 |     expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  269 |     expect(dimensions.dialog).toBeLessThanOrEqual(dimensions.viewport);
  270 |   }
  271 |   expect(await readStoredState(page)).toEqual(originalStoredState);
  272 | 
  273 |   // A deferred request invalidated by unmount cannot update a newly opened panel.
  274 |   await page.evaluate(() => {
  275 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  276 |     state.persisted = false;
  277 |     state.deferredPersist = true;
  278 |   });
  279 |   await run.click();
  280 |   const lastRequest = diagnostics.locator('.project-persistence-request');
  281 |   await lastRequest.click();
  282 |   await expect(lastRequest).toBeDisabled();
  283 |   await page.getByRole('button', { name: dictionary('es').close, exact: true }).click();
  284 |   await expect(dialog).toHaveCount(0);
  285 |   await page.setViewportSize({ width: 1440, height: 1000 });
  286 |   await page.getByRole('button', { name: dictionary('es').projects, exact: true }).click();
  287 |   const reopenedDiagnostics = page.locator('.project-dialog').locator('.project-diagnostics');
  288 |   await expect(reopenedDiagnostics.locator('.project-diagnostics-heading').getByRole('button')).toBeVisible();
  289 |   const readsBeforeLateResult = (await stubState()).persistedCalls;
  290 |   await page.evaluate(async () => {
  291 |     (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.();
  292 |     await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  293 |   });
  294 |   expect((await stubState()).persistedCalls).toBe(readsBeforeLateResult);
  295 |   await expect(reopenedDiagnostics.locator('.project-diagnostics-result')).toHaveCount(0);
  296 |   await expect(reopenedDiagnostics).not.toContainText(dictionary('es').projectPersistenceGranted);
  297 |   expect(await readStoredState(page)).toEqual(originalStoredState);
  298 | });
  299 | 
```