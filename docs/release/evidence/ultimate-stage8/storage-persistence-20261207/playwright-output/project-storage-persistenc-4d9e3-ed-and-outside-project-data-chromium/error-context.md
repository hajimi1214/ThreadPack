# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: project-storage-persistence.spec.ts >> persistent storage requests stay explicit, origin-wide, truthful, localized and outside project data
- Location: tests\browser\project-storage-persistence.spec.ts:52:1

# Error details

```
Test timeout of 120000ms exceeded.
```

```
Error: locator.click: Test timeout of 120000ms exceeded.
Call log:
  - waiting for locator('.project-dialog').locator('.project-diagnostics').getByRole('button', { name: 'Request persistent storage', exact: true })

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - link "Skip to main content" [ref=e4] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e5]:
    - link "ThreadPack" [ref=e6] [cursor=pointer]:
      - /url: "#"
      - generic [ref=e8]:
        - text: ThreadPack
        - generic [ref=e9]: v1.7.1
    - navigation "Workbench" [ref=e10]:
      - button "Workbench" [ref=e11] [cursor=pointer]
      - button "Handoff builder" [disabled] [ref=e12]
      - button "Projects" [ref=e13] [cursor=pointer]
    - generic [ref=e16]:
      - button "Quick actions" [ref=e17] [cursor=pointer]:
        - generic [ref=e20]: Ctrl K
      - button "How it works" [ref=e21] [cursor=pointer]
      - combobox "Language / 语言" [ref=e33] [cursor=pointer]:
        - option "English" [selected]
        - option "简体中文"
        - option "日本語"
        - option "Français"
        - option "Español"
  - main [ref=e34]:
    - generic [ref=e35]:
      - generic [ref=e36]:
        - generic [ref=e37]: Local conversation tools
        - heading [level=1] [ref=e39]:
          - generic [ref=e40]: Clean conversations.
          - text: Export what you need.
        - paragraph [ref=e41]: Open a conversation file, remove bulky content, and export a cleaned copy or handoff.
      - generic [aria-hidden]:
        - generic:
          - generic: conversation.jsonl
          - generic:
            - generic: "{ \"role\": \"user\","
            - generic: "\"content\": \"…\" }"
            - generic: "{ \"role\": \"assistant\","
            - generic: "\"content\": \"…\" }"
          - generic: .md
        - generic: THREADPACK
        - generic:
          - generic:
            - strong: Local processing
            - generic: All processing stays on this device
        - generic:
          - strong: "05"
          - generic: EN · 中文 · 日本語FR · ES
    - generic [ref=e42]:
      - generic [ref=e43]:
        - strong [ref=e45]: Workbench
        - generic [ref=e46]: Local processing
      - generic [ref=e47]:
        - strong [ref=e53]: All processing stays on this device
        - generic [ref=e54]: Codex · Claude Code · ChatGPT · Claude · JSON · Markdown
      - generic [ref=e55]:
        - button "Import file" [ref=e56]
        - 'button "Drop a conversation here or choose a file · up to 100 MiB · ZIP: 256 entries / 100 MiB expanded" [ref=e57] [cursor=pointer]':
          - generic [ref=e62]:
            - strong [ref=e63]: Drop a conversation here
            - generic [ref=e64]: "or choose a file · up to 100 MiB · ZIP: 256 entries / 100 MiB expanded"
        - generic [ref=e65]:
          - button "Try the demo" [ref=e66] [cursor=pointer]
          - button "Paste text" [ref=e69] [cursor=pointer]
      - region "Preview cleanup." [ref=e73]:
        - generic [ref=e74]:
          - generic [ref=e75]: SAMPLE DATA
          - heading "Preview cleanup." [level=2] [ref=e77]
          - paragraph [ref=e78]: Compare original and cleaned text using a sample conversation.
          - generic [ref=e79]:
            - generic [ref=e80]: Local processing
            - generic [ref=e84]: Review changes
            - generic [ref=e88]: Handoff builder
          - generic [ref=e91]:
            - button "Explore the sample" [ref=e92] [cursor=pointer]
            - link "GitHub" [ref=e95] [cursor=pointer]:
              - /url: https://github.com/hajimi1214/ThreadPack
            - button "Share ThreadPack" [ref=e101] [cursor=pointer]
        - generic [ref=e105]:
          - generic [ref=e106]:
            - generic [ref=e107]:
              - strong [ref=e112]: Original
              - generic [ref=e113]: conversation.jsonl
              - generic [ref=e114]: All processing stays on this device
            - generic [ref=e116]:
              - generic [ref=e117]:
                - generic [ref=e118]: "01"
                - text: API_KEY="demo_value_for_documentation_only_12345678"
              - generic [ref=e119]:
                - generic [ref=e120]: "02"
                - text: CONTACT=developer@example.test
          - generic [ref=e121]:
            - generic [ref=e122]:
              - strong [ref=e126]: Packed
              - generic [ref=e127]: threadpack-transcript.md
            - generic [ref=e128]:
              - generic [ref=e129]:
                - generic [ref=e130]: "01"
                - text: API_KEY="[SECRET_1]"
              - generic [ref=e131]:
                - generic [ref=e132]: "02"
                - text: CONTACT=developer@example.test
          - paragraph [ref=e133]: Keep the context you need for the next conversation.
      - region "Start with your export" [ref=e136]:
        - generic [ref=e137]:
          - heading "Start with your export" [level=2] [ref=e138]
          - paragraph [ref=e139]: "Codex / Claude Code: open a JSONL session file."
          - paragraph [ref=e140]: "ChatGPT / Claude: open the downloaded JSON export."
          - paragraph [ref=e141]: No export file? Paste text or Markdown.
        - link "Import guide" [ref=e142] [cursor=pointer]:
          - /url: https://hajimi1214.github.io/ThreadPack/import-guide.html
      - generic [ref=e146]:
        - generic [ref=e147]: Codex & Claude Code
        - generic [ref=e150]: ChatGPT & Claude
        - generic [ref=e156]: Markdown & text
  - contentinfo [ref=e160]:
    - generic [ref=e161]:
      - text: ThreadPack
      - generic [ref=e166]: ·
      - text: Conversation tools
    - generic [ref=e167]:
      - text: Local processing
      - generic [ref=e169]: /
      - link "Open-source licenses" [ref=e170] [cursor=pointer]:
        - /url: ./third-party-licenses.txt
      - generic [ref=e171]: /
      - text: MIT
  - dialog "Local project library" [ref=e173]:
    - button "Close" [ref=e174] [cursor=pointer]
    - generic [ref=e178]:
      - generic [ref=e179]: Projects
      - generic [ref=e183]:
        - generic [ref=e184]:
          - heading "Local project library" [level=2] [ref=e185]
          - paragraph [ref=e186]: Save conversations and project notes on this device. Saving is always explicit.
        - button "Restore backup" [ref=e187] [cursor=pointer]
      - button "Restore backup" [ref=e191]
      - region "System diagnostics" [ref=e192]:
        - generic [ref=e193]:
          - generic [ref=e194]:
            - heading "System diagnostics" [level=3] [ref=e195]
            - paragraph [ref=e200]: Check local project storage and browser capabilities, then download a report to share with support.
          - button "Run diagnostics" [ref=e201] [cursor=pointer]
        - generic [ref=e202]:
          - paragraph [ref=e203]: 2 active projects · 0 archived projects
          - list [ref=e204]:
            - listitem [ref=e205]:
              - generic [ref=e206]: Local project database
              - strong [ref=e207]: Available
            - listitem [ref=e208]:
              - generic [ref=e209]: Web Crypto
              - strong [ref=e210]: Available
            - listitem [ref=e211]:
              - generic [ref=e212]: Secure browser context
              - strong [ref=e213]: Available
            - listitem [ref=e214]:
              - generic [ref=e215]: Shared project file access
              - strong [ref=e216]: Available
            - listitem [ref=e217]:
              - generic [ref=e218]: Update inbox file access
              - strong [ref=e219]: Available
            - listitem [ref=e220]:
              - generic [ref=e221]: Browser storage estimate
              - strong [ref=e222]: Available
          - paragraph [ref=e223]: Approximate browser-origin storage usage 0 bytes / 1,000,000 bytes
          - paragraph [ref=e224]: Persistent browser storage Available
          - paragraph [ref=e225]: This request applies to all ThreadPack projects stored by this site in this browser. Persistent storage does not restore cleared site data or a lost browser profile. Keep a separate backup.
          - paragraph [ref=e226]: Report generated Dec 7, 2026, 5:05 PM
          - paragraph [ref=e227]: The report excludes project names, conversation content, local file paths, credentials and stack traces.
          - region "Recent application events" [ref=e228]:
            - heading "Recent application events" [level=4] [ref=e229]
            - paragraph [ref=e230]: This tab keeps up to 100 recent event times and fixed event codes. Error text, project data and stack traces are not recorded.
            - paragraph [ref=e231]: No application events have been recorded in this tab.
          - paragraph [ref=e232]: Enter a short description and reproduction steps to enable the report download.
          - generic [ref=e233]:
            - generic [ref=e234]: Issue summary
            - textbox "Issue summary" [ref=e235]
          - generic [ref=e236]:
            - generic [ref=e237]: Steps to reproduce
            - textbox "Steps to reproduce" [ref=e238]
          - paragraph [ref=e239]: The downloaded report includes the text you enter here, ThreadPack version, browser details, diagnostic results and up to 100 fixed event codes with timestamps from this tab. It excludes raw error messages, project content and stack traces. Review it before sharing.
          - button "Download support report" [disabled] [ref=e240]
      - generic [ref=e243]:
        - generic [ref=e244]:
          - generic [ref=e245]: Project name
          - textbox "Project name" [ref=e246]
        - button "Create project" [disabled] [ref=e247]
      - generic [ref=e250]:
        - region "Projects" [ref=e251]:
          - button "Persistence origin project B Dec 7, 2026, 5:05 PM" [pressed] [ref=e252] [cursor=pointer]:
            - strong [ref=e253]: Persistence origin project B
            - generic [ref=e254]: Dec 7, 2026, 5:05 PM
          - button "Persistence origin project A Dec 7, 2026, 5:05 PM" [ref=e255] [cursor=pointer]:
            - strong [ref=e256]: Persistence origin project A
            - generic [ref=e257]: Dec 7, 2026, 5:05 PM
        - generic [ref=e258]:
          - generic [ref=e259]:
            - generic [ref=e260]:
              - heading "Persistence origin project B" [level=3] [ref=e261]
              - generic [ref=e262]: Updated · Dec 7, 2026, 5:05 PM
            - button "Download backup" [ref=e263] [cursor=pointer]
            - button "Archive project" [ref=e266] [cursor=pointer]
            - button "Delete project" [ref=e270] [cursor=pointer]
          - generic "Connect live local state" [ref=e274]:
            - generic [ref=e275]:
              - strong [ref=e276]: Connect live local state
              - generic [ref=e280]: Choose a new empty file in a location you control. It contains unredacted history and updates automatically after project changes.
            - button "Connect live local state" [ref=e281] [cursor=pointer]
          - generic "AI update inbox" [ref=e285]:
            - generic [ref=e286]:
              - strong [ref=e287]: AI update inbox
              - generic [ref=e291]: Connect a local inbox for candidate updates. Nothing changes until you review it.
            - button "Connect inbox" [disabled] [ref=e292]
          - group [ref=e296]:
            - generic "MCP client setup guide" [ref=e297] [cursor=pointer]
            - option "Codex · config.toml" [selected]
            - option "Claude Code · .mcp.json"
            - option "WorkBuddy · mcp.json"
            - option "Generic · mcpServers JSON"
          - generic [ref=e298]:
            - generic [ref=e299]:
              - generic [ref=e300]: Project name
              - textbox "Project name" [ref=e301]: Persistence origin project B
            - generic [ref=e302]:
              - generic [ref=e303]: Current status
              - textbox "Current status" [ref=e304]
            - generic [ref=e305]:
              - generic [ref=e306]: Important records
              - textbox "Important records" [ref=e307]
            - button "Save project details" [ref=e308] [cursor=pointer]
          - region "Project memory 0" [ref=e309]:
            - generic [ref=e310]:
              - generic [ref=e311]:
                - heading "Project memory 0" [level=3] [ref=e312]:
                  - text: Project memory
                  - generic [ref=e315]: "0"
                - paragraph [ref=e316]: Source-linked facts, review states, conflicts, and task progress.
              - button "Add fact" [ref=e317] [cursor=pointer]
            - region "Verifiable project confirmations" [ref=e319]:
              - strong [ref=e324]: Verifiable project confirmations
              - paragraph [ref=e325]: Confirmations are signed by a local key. The encrypted recovery kit is needed to restore or re-trust this project identity on another device.
              - generic [ref=e326]:
                - generic [ref=e327]: Recovery-kit passphrase (12+ characters)
                - textbox "Recovery-kit passphrase (12+ characters)" [ref=e328]
              - generic [ref=e329]:
                - generic [ref=e330]: Confirm recovery-kit passphrase
                - textbox "Confirm recovery-kit passphrase" [ref=e331]
              - button "Create local trust identity" [disabled] [ref=e332]
            - paragraph [ref=e336]: No project facts have been recorded.
            - group [ref=e337]:
              - generic "Project memory timeline" [ref=e338] [cursor=pointer]
            - group [ref=e339]:
              - generic "Optional AI extraction +" [ref=e340] [cursor=pointer]
            - region "Generate project context" [ref=e343]:
              - heading "Generate project context" [level=3] [ref=e345]
              - generic [ref=e346]:
                - textbox "What does the next task need to know?" [ref=e351]
                - generic [ref=e352]:
                  - generic [ref=e353]: Character budget
                  - combobox "Character budget" [ref=e354]:
                    - option "4,000"
                    - option "8,000"
                    - option "12,000" [selected]
                    - option "24,000"
                    - option "48,000"
                    - option "100,000"
                - button "Build context" [ref=e355] [cursor=pointer]
              - generic [ref=e356]:
                - generic [ref=e357]:
                  - generic [ref=e358]: Category
                  - combobox "Category" [ref=e359]:
                    - option "All" [selected]
                    - option "Goal"
                    - option "Decisions & completed work"
                    - option "User preference"
                    - option "Constraints"
                    - option "Next steps"
                    - option "Risk"
                    - option "Open question"
                - generic [ref=e360]:
                  - generic [ref=e361]: Lifecycle
                  - combobox "Lifecycle" [ref=e362]:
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
                - generic [ref=e363]:
                  - generic [ref=e364]: Trust
                  - combobox "Trust" [ref=e365]:
                    - option "All" [selected]
                    - option "Authenticated"
                    - option "Unverified"
                    - option "AI proposal"
                - generic [ref=e366]:
                  - generic [ref=e367]: Fact ID
                  - textbox "Fact ID" [ref=e368]
                - generic [ref=e369]:
                  - generic [ref=e370]: Source session
                  - combobox "Source session" [ref=e371]:
                    - option "All" [selected]
                - generic [ref=e372]:
                  - generic [ref=e373]: Evidence kind
                  - combobox "Evidence kind" [ref=e374]:
                    - option "All" [selected]
                    - option "Saved conversation message"
                    - option "Repository observation"
                    - option "Test result"
                    - option "User entry without a source"
                - generic [ref=e375]:
                  - generic [ref=e376]: Evidence reference
                  - textbox "Evidence reference" [ref=e377]
                - generic [ref=e378]:
                  - generic [ref=e379]: Updated after
                  - textbox "Updated after" [ref=e380]
              - button "Import baseline for changes" [ref=e381]
              - generic [ref=e382]:
                - button "Download state baseline" [ref=e383] [cursor=pointer]
                - button "Import baseline for changes" [ref=e384] [cursor=pointer]
          - generic [ref=e385]:
            - heading "Conversations 0" [level=3] [ref=e386]
            - searchbox "Search project history…" [ref=e391]
          - generic [ref=e392]:
            - paragraph [ref=e393]: No conversations saved in this project.
            - paragraph [ref=e394]: To add project history, return to the workbench, import a conversation, then save it here.
            - button "Return to workbench" [ref=e395] [cursor=pointer]
      - paragraph [ref=e397]: Projects stay in this browser profile by default. Optional live sharing writes the selected project to a private file for local MCP clients.
      - paragraph [ref=e403]: Backups contain unredacted conversations and project notes. Keep backup files private.
```

# Test source

```ts
  87  |         if (state.persistedErrorOnCall === state.persistedCalls) throw new Error('SYNTHETIC_STATUS_FAILURE');
  88  |         return state.persisted;
  89  |       },
  90  |       get persist() { return state.persistSupported ? persist : undefined; },
  91  |     } });
  92  |   });
  93  | 
  94  |   await page.goto('/');
  95  |   const openProjects = async () => page.getByRole('button', { name: dictionary('en').projects, exact: true }).click();
  96  |   await openProjects();
  97  |   const dialog = page.locator('.project-dialog');
  98  |   await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  99  |   await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Persistence origin project A');
  100 |   await dialog.getByRole('button', { name: dictionary('en').projectCreate, exact: true }).click();
  101 |   await expect(dialog.locator('.project-list-item').filter({ hasText: 'Persistence origin project A' })).toBeVisible();
  102 |   await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Persistence origin project B');
  103 |   await dialog.getByRole('button', { name: dictionary('en').projectCreate, exact: true }).click();
  104 |   const firstProject = dialog.locator('.project-list-item').filter({ hasText: 'Persistence origin project A' });
  105 |   const secondProject = dialog.locator('.project-list-item').filter({ hasText: 'Persistence origin project B' });
  106 |   await firstProject.click();
  107 | 
  108 |   const diagnostics = dialog.locator('.project-diagnostics');
  109 |   const run = diagnostics.locator('.project-diagnostics-heading').getByRole('button');
  110 |   const stubState = () => page.evaluate(() => {
  111 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  112 |     return { persistCalls: state.persistCalls, persistedCalls: state.persistedCalls };
  113 |   });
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
  186 |   await page.evaluate(() => { (window as StoragePersistenceStub).__threadpackStoragePersistence!.persisted = true; });
> 187 |   await checkBeforeRequest.click();
      |                            ^ Error: locator.click: Test timeout of 120000ms exceeded.
  188 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceGranted);
  189 |   expect((await stubState()).persistCalls).toBe(4);
  190 | 
  191 |   await page.evaluate(() => {
  192 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  193 |     state.persisted = false;
  194 |     state.persistedErrorOnCall = state.persistedCalls + 3;
  195 |   });
  196 |   await run.click();
  197 |   await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  198 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  199 |   expect((await stubState()).persistCalls).toBe(5);
  200 | 
  201 |   // A true request return does not prove persistence when the final status is still false.
  202 |   await page.evaluate(() => {
  203 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  204 |     state.persisted = false;
  205 |     state.deferredPersist = true;
  206 |     state.deferredResult = true;
  207 |     state.deferredStatus = false;
  208 |   });
  209 |   await run.click();
  210 |   const unverifiableRequest = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  211 |   await unverifiableRequest.click();
  212 |   await expect(unverifiableRequest).toBeDisabled();
  213 |   await page.evaluate(() => (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.());
  214 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  215 |   await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
  216 |     .toContainText(dictionary('en').projectDiagnosticUnavailable);
  217 |   await expect(diagnostics).not.toContainText(dictionary('en').projectPersistenceGranted);
  218 |   expect((await stubState()).persistCalls).toBe(6);
  219 | 
  220 |   // If the API already reports true, diagnostics preserve that fact and skip a new request.
  221 |   await page.evaluate(() => {
  222 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  223 |     state.persisted = true;
  224 |     state.deferredPersist = false;
  225 |     state.persistedErrorOnCall = 0;
  226 |   });
  227 |   await run.click();
  228 |   await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
  229 |     .toContainText(dictionary('en').projectDiagnosticAvailable);
  230 |   expect((await stubState()).persistCalls).toBe(6);
  231 | 
  232 |   // Unsupported implementations stay read-only and explain why no action is available.
  233 |   await page.evaluate(() => {
  234 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  235 |     state.persisted = false;
  236 |     state.persistSupported = false;
  237 |   });
  238 |   await run.click();
  239 |   await expect(diagnostics).toContainText(dictionary('en').projectPersistenceUnsupported);
  240 |   expect((await stubState()).persistCalls).toBe(6);
  241 | 
  242 |   await page.evaluate(() => {
  243 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  244 |     state.persistSupported = true;
  245 |     state.persistResult = false;
  246 |   });
  247 |   for (const locale of SUPPORTED_LANGUAGES) {
  248 |     const t = dictionary(locale.code);
  249 |     await page.setViewportSize({ width: 1440, height: 1000 });
  250 |     await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
  251 |     await expect(dialog.locator('.project-list-item.active')).toContainText('Persistence origin project B');
  252 |     await run.click();
  253 |     const localizedRequest = diagnostics.getByRole('button', { name: t.projectPersistenceRequest, exact: true });
  254 |     await localizedRequest.focus();
  255 |     await page.keyboard.press('Enter');
  256 |     await expect(diagnostics.getByRole('status')).toHaveText(t.projectPersistenceDenied);
  257 |     await expect(diagnostics.locator('p').filter({ hasText: t.projectDiagnosticPersistence.split('{status}')[0] })).toBeVisible();
  258 |     await expect(diagnostics).toContainText(t.projectPersistenceScope);
  259 |     await expect(diagnostics).toContainText(t.projectPersistenceBackupHint);
  260 |     await page.setViewportSize({ width: 390, height: 844 });
  261 |     const dimensions = await page.evaluate(() => ({
  262 |       viewport: document.documentElement.clientWidth,
  263 |       document: document.documentElement.scrollWidth,
  264 |       dialog: document.querySelector<HTMLElement>('.project-dialog')!.scrollWidth,
  265 |     }));
  266 |     expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  267 |     expect(dimensions.dialog).toBeLessThanOrEqual(dimensions.viewport);
  268 |   }
  269 |   expect(await readStoredState(page)).toEqual(originalStoredState);
  270 | 
  271 |   // A deferred request invalidated by unmount cannot update a newly opened panel.
  272 |   await page.evaluate(() => {
  273 |     const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
  274 |     state.persisted = false;
  275 |     state.deferredPersist = true;
  276 |   });
  277 |   await run.click();
  278 |   const lastRequest = diagnostics.locator('.project-persistence-request');
  279 |   await lastRequest.click();
  280 |   await expect(lastRequest).toBeDisabled();
  281 |   await page.getByRole('button', { name: dictionary('es').close, exact: true }).click();
  282 |   await expect(dialog).toHaveCount(0);
  283 |   await page.setViewportSize({ width: 1440, height: 1000 });
  284 |   await page.getByRole('button', { name: dictionary('es').projects, exact: true }).click();
  285 |   const reopenedDiagnostics = page.locator('.project-dialog').locator('.project-diagnostics');
  286 |   await expect(reopenedDiagnostics.locator('.project-diagnostics-heading').getByRole('button')).toBeVisible();
  287 |   const readsBeforeLateResult = (await stubState()).persistedCalls;
```