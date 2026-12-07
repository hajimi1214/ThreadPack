# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mcp-client-command-guide.spec.ts >> client credential command guide is scoped, localized, non-executing and isolated across projects
- Location: tests\browser\mcp-client-command-guide.spec.ts:49:1

# Error details

```
Error: expect(locator).toHaveValue(expected) failed

Locator: locator('.project-dialog').locator('.mcp-setup-guide').locator('.mcp-client-command-guide').locator('.mcp-client-command-content').getByLabel('Credential operation', { exact: true })
Expected: "list"
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toHaveValue" locator('.project-dialog').locator('.mcp-setup-guide').locator('.mcp-client-command-guide').locator('.mcp-client-command-content').getByLabel('Credential operation', { exact: true }) with timeout 5000ms
  - waiting for locator('.project-dialog').locator('.mcp-setup-guide').locator('.mcp-client-command-guide').locator('.mcp-client-command-content').getByLabel('Credential operation', { exact: true })

```

```yaml
- link "Skip to main content":
  - /url: "#main-content"
- banner:
  - link "ThreadPack":
    - /url: "#"
  - navigation "Workbench":
    - button "Workbench"
    - button "Handoff builder" [disabled]
    - button "Projects":
      - img
      - text: Projects
  - button "Quick actions":
    - img
  - button "How it works":
    - img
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
    - text: conversation.jsonl 01 API_KEY="demo_value_for_documentation_only_12345678" 02 CONTACT=developer@example.test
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
    - button "Run diagnostics"
  - text: Project name
  - textbox "Project name"
  - button "Create project" [disabled]:
    - img
    - text: Create project
  - region "Projects":
    - button "Credential command project B Dec 7, 2026, 6:41 PM":
      - strong: Credential command project B
      - text: Dec 7, 2026, 6:41 PM
    - button "Credential command project A Dec 7, 2026, 6:41 PM" [pressed]:
      - strong: Credential command project A
      - text: Dec 7, 2026, 6:41 PM
  - heading "Credential command project A" [level=3]
  - text: Updated · Dec 7, 2026, 6:41 PM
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
  - group:
    - text: MCP client setup guide
    - paragraph: Create a local stdio configuration snippet for this project. ThreadPack will not read or change client settings.
    - region "Apply and check this configuration":
      - heading "Apply and check this configuration" [level=3]
      - list:
        - listitem: Install the ThreadPack CLI where the MCP client will run, then verify that the threadpack command is available there.
        - listitem: Choose a local backup path. Add an inbox only when you need candidate updates, and a connection log only when you need metadata diagnostics.
        - listitem: Copy the snippet into the selected client’s MCP configuration, save it, and restart that client. Protect the configuration and any token.
        - listitem: Run threadpack mcp --check with the same options. This checks the local setup but does not prove the client connected or called a tool.
    - text: Client format
    - combobox "Client format":
      - option "Codex · config.toml" [selected]
      - option "Claude Code · .mcp.json"
      - option "WorkBuddy · mcp.json"
      - option "Generic · mcpServers JSON"
    - text: ThreadPack CLI command
    - textbox "ThreadPack CLI command": C:\Synthetic Tools\threadpack.cmd
    - text: Full shared backup path
    - textbox "Full shared backup path":
      - /placeholder: For example, C:\Users\you\threadpack-project.jsonl
      - text: C:\Synthetic Credentials\project-a.jsonl
    - text: Optional update inbox path
    - textbox "Optional update inbox path":
      - /placeholder: Leave blank to use the default next to the backup
    - text: Optional metadata-only connection log
    - textbox "Optional metadata-only connection log":
      - /placeholder: Leave blank to disable. No call content is saved. 4 MiB cap.
    - paragraph:
      - text: The browser does not reveal local file paths. This configuration is scoped to project ID
      - code: a47c8964-c155-4ecc-8172-b441e00beb33
    - group "Local client identity":
      - text: Local client identity
      - checkbox "Authenticate this local MCP client" [checked]
      - text: Authenticate this local MCP client
    - text: Registered client ID
    - textbox "Registered client ID":
      - /placeholder: codex
      - text: synthetic-client-a
    - text: Client registry path
    - textbox "Client registry path":
      - /placeholder: For example, C:\Users\you\threadpack-mcp-clients.json
      - text: C:\Synthetic Credentials\客户 registry.json
    - text: Token environment variable
    - textbox "Token environment variable": THREADPACK_CLIENT_TOKEN
    - checkbox "Embed the token in the generated client configuration"
    - text: Embed the token in the generated client configuration
    - paragraph: By default the snippet contains only the variable name. Make its value available to the client process through a protected local wrapper or secret manager, then restart the client. Embedding is optional and stores the token in the client configuration and clipboard.
    - group "Optional MCP permissions":
      - text: Optional MCP permissions
      - checkbox "Allow candidate updates"
      - text: Allow candidate updates
      - checkbox "Allow task coordination"
      - text: Allow task coordination
    - text: Configuration snippet
    - textbox "Configuration snippet": "[mcp_servers.threadpack] command = \"C:\\\\Synthetic Tools\\\\threadpack.cmd\" args = [\"mcp\", \"--backup\", \"C:\\\\Synthetic Credentials\\\\project-a.jsonl\", \"--project-id\", \"a47c8964-c155-4ecc-8172-b441e00beb33\", \"--client-id\", \"synthetic-client-a\", \"--client-registry\", \"C:\\\\Synthetic Credentials\\\\客户 registry.json\", \"--client-token-env\", \"THREADPACK_CLIENT_TOKEN\"]"
    - button "Copy snippet":
      - img
      - text: Copy snippet
    - paragraph:
      - img
      - text: Example only. Confirm this format against your client version, then run threadpack mcp --check with the same settings. This does not connect or test the client.
    - group:
      - text: Local client credential command guide
      - paragraph: Generate a command to run manually in your local terminal. This panel does not execute commands, read the registry, issue tokens or check execution results.
      - paragraph: Enable the local client identity above to edit its registered ID and registry path. The CLI command is one executable file or command name, without additional arguments or shell expressions. Inputs are used literally; environment variables and ~ are not expanded.
      - paragraph: Use the matching ThreadPack CLI version and check mcp-client --help first. Older versions may not support project checks for every operation.
      - paragraph:
        - text: "Project checked by the generated command:"
        - code: a47c8964-c155-4ecc-8172-b441e00beb33
      - text: Credential operation
      - combobox "Credential operation":
        - option "List this project’s clients" [selected]
        - option "Issue a new client credential"
        - option "Rotate a client token"
        - option "Revoke a client credential"
      - text: Terminal shell
      - combobox "Terminal shell":
        - option "PowerShell" [selected]
        - option "POSIX sh"
      - text: Command to run manually
      - textbox "Command to run manually": "& 'C:\\Synthetic Tools\\threadpack.cmd' 'mcp-client' 'list' '--registry=C:\\Synthetic Credentials\\客户 registry.json' '--project-id' 'a47c8964-c155-4ecc-8172-b441e00beb33'"
      - text: Executable and arguments JSON
      - textbox "Executable and arguments JSON": "{ \"executable\": \"C:\\\\Synthetic Tools\\\\threadpack.cmd\", \"args\": [ \"mcp-client\", \"list\", \"--registry=C:\\\\Synthetic Credentials\\\\客户 registry.json\", \"--project-id\", \"a47c8964-c155-4ecc-8172-b441e00beb33\" ] }"
      - paragraph: The JSON is an argument list, not a terminal command. Select the correct shell before using the command text. Custom launch wrappers may process arguments differently.
      - paragraph: The project ID helps prevent operations on the wrong project; it is not additional identity authentication. Listing is filtered to this project. Issuance is read-only unless you explicitly select write permissions above.
      - paragraph: Issue and rotate deliver a token once in the CLI output. Keep it in a protected local secret store; do not paste tokens into project memory, logs or reports. This guide never receives the token.
      - paragraph: Rotation does not change permissions. To change permissions, issue a new client ID and then revoke the old one. A revoked ID remains reserved and cannot be issued again.
      - paragraph: Revocation does not reclaim existing backup copies or restrict a client’s other tools. Generated text does not verify local paths, file permissions or client settings.
    - group: Read project memory after connecting
    - region "Observed MCP activity":
      - heading "Observed MCP activity" [level=3]
      - paragraph: Choose a local metadata log. This reads event type and time in this tab. A past event does not show a current connection.
      - text: Select a metadata log file
      - button "Select a metadata log file"
  - text: Project name
  - textbox "Project name": Credential command project A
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
  24  |         transaction.onerror = () => reject(transaction.error);
  25  |       });
  26  |       const rows = await Promise.all([...database.objectStoreNames].map(async name => {
  27  |         const records = await new Promise<unknown[]>((resolve, reject) => {
  28  |           const operation = transaction.objectStore(name).getAll();
  29  |           operation.onsuccess = () => resolve(operation.result);
  30  |           operation.onerror = () => reject(operation.error);
  31  |         });
  32  |         return [name, records] as const;
  33  |       }));
  34  |       await completed;
  35  |       return Object.fromEntries(rows);
  36  |     } finally { database.close(); }
  37  |   });
  38  | }
  39  | 
  40  | async function createProject(dialog: Locator, name: string): Promise<string> {
  41  |   await dialog.getByLabel('Project name', { exact: true }).first().fill(name);
  42  |   await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  43  |   await expect(dialog.locator('.project-detail-heading h3')).toHaveText(name);
  44  |   const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  45  |   expect(projectId).toBeTruthy();
  46  |   return projectId!;
  47  | }
  48  | 
  49  | test('client credential command guide is scoped, localized, non-executing and isolated across projects', async ({ page }) => {
  50  |   test.setTimeout(90_000);
  51  |   await page.setViewportSize({ width: 390, height: 844 });
  52  |   await page.addInitScript(() => {
  53  |     const state = window as unknown as CommandGuideWindow;
  54  |     state.__commandGuideClipboardWrites = [];
  55  |     state.__commandGuidePickerCalls = [];
  56  |     Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
  57  |       writeText: async (text: string) => { state.__commandGuideClipboardWrites.push(text); },
  58  |     } });
  59  |     for (const picker of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
  60  |       Object.defineProperty(window, picker, { configurable: true, value: async () => {
  61  |         state.__commandGuidePickerCalls.push(picker);
  62  |         throw new Error('SYNTHETIC_UNEXPECTED_COMMAND_GUIDE_PICKER');
  63  |       } });
  64  |     }
  65  |   });
  66  |   const requests: string[] = [];
  67  |   let fileChooserCount = 0;
  68  |   page.on('request', request => requests.push(request.url()));
  69  |   page.on('filechooser', () => ++fileChooserCount);
  70  |   await page.goto('/');
  71  |   await page.getByRole('button', { name: 'Projects', exact: true }).click();
  72  |   const dialog = page.locator('.project-dialog');
  73  |   await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  74  |   const projectA = await createProject(dialog, 'Credential command project A');
  75  |   const projectB = await createProject(dialog, 'Credential command project B');
  76  |   await dialog.locator(`.project-list-item[data-project-id="${projectA}"]`).click();
  77  |   await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Credential command project A');
  78  | 
  79  |   const copy = dictionary('en');
  80  |   const setup = dialog.locator('.mcp-setup-guide');
  81  |   const setupSummary = setup.locator(':scope > summary');
  82  |   await expect(setup).not.toHaveJSProperty('open', true);
  83  |   await setupSummary.focus();
  84  |   await page.keyboard.press('Enter');
  85  |   await expect(setup).toHaveJSProperty('open', true);
  86  |   await expect(setup.getByLabel(copy.mcpSetupUseIdentity, { exact: true })).not.toBeChecked();
  87  |   await expect(setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true })).not.toBeChecked();
  88  |   await expect(setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true })).not.toBeChecked();
  89  | 
  90  |   const commandGuide = setup.locator('.mcp-client-command-guide');
  91  |   const commandContent = commandGuide.locator('.mcp-client-command-content');
  92  |   const commandSummary = commandGuide.locator(':scope > summary');
  93  |   await expect(commandGuide).not.toHaveJSProperty('open', true);
  94  |   await commandSummary.focus();
  95  |   await page.keyboard.press('Enter');
  96  |   await expect(commandGuide).toHaveJSProperty('open', true);
  97  |   await expect(commandContent.getByLabel(copy.mcpClientCommandPreview, { exact: true })).toHaveValue('');
  98  |   await expect(commandContent.getByLabel(copy.mcpClientCommandArguments, { exact: true })).toHaveValue('');
  99  |   await commandSummary.focus();
  100 |   await page.keyboard.press('Enter');
  101 | 
  102 |   const executable = 'C:\\Synthetic Tools\\threadpack.cmd';
  103 |   const registryPath = 'C:\\Synthetic Credentials\\客户 registry.json';
  104 |   const clientId = 'synthetic-client-a';
  105 |   await setup.getByLabel(copy.mcpSetupCommand, { exact: true }).fill(executable);
  106 |   await setup.getByLabel(copy.mcpSetupBackup, { exact: true }).fill('C:\\Synthetic Credentials\\project-a.jsonl');
  107 |   await setup.getByLabel(copy.mcpSetupUseIdentity, { exact: true }).check();
  108 |   await setup.getByLabel(copy.mcpSetupClientId, { exact: true }).fill(clientId);
  109 |   await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill(registryPath);
  110 |   const databaseBeforeCommands = await readProjectDatabase(page);
  111 |   const requestCountBeforeCommands = requests.length;
  112 |   const expectedBase = ['mcp-client', 'list', `--registry=${registryPath}`, '--project-id', projectA];
  113 |   const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  114 | 
  115 |   await test.step('five languages keep the disclosure keyboard accessible and the argument preview read-only', async () => {
  116 |     for (const language of SUPPORTED_LANGUAGES) {
  117 |       await languagePicker.selectOption(language.code);
  118 |       const text = dictionary(language.code);
  119 |       await expect(commandSummary).toHaveText(text.mcpClientCommandTitle);
  120 |       await expect(commandGuide).not.toHaveJSProperty('open', true);
  121 |       await commandSummary.focus();
  122 |       await page.keyboard.press('Enter');
  123 |       await expect(commandGuide).toHaveJSProperty('open', true);
> 124 |       await expect(commandContent.getByLabel(text.mcpClientCommandOperation, { exact: true })).toHaveValue('list');
      |                                                                                                ^ Error: expect(locator).toHaveValue(expected) failed
  125 |       await expect(commandContent.getByLabel(text.mcpClientCommandShell, { exact: true })).toHaveValue('powershell');
  126 |       const argumentsPreview = commandContent.getByLabel(text.mcpClientCommandArguments, { exact: true });
  127 |       const shellPreview = commandContent.getByLabel(text.mcpClientCommandPreview, { exact: true });
  128 |       await expect(argumentsPreview).toHaveAttribute('readonly', '');
  129 |       await expect(shellPreview).toHaveAttribute('readonly', '');
  130 |       expect(JSON.parse(await argumentsPreview.inputValue())).toEqual({ executable, args: expectedBase });
  131 |       expect(await shellPreview.inputValue()).toContain(`& '${executable}'`);
  132 |       expect(await shellPreview.inputValue()).toContain(`'--registry=${registryPath}'`);
  133 |       await expect(commandContent.locator('button')).toHaveCount(0);
  134 |       await expect(commandContent.locator('input')).toHaveCount(0);
  135 |       for (const key of ['mcpClientCommandIntro', 'mcpClientCommandFields', 'mcpClientCommandVersion',
  136 |         'mcpClientCommandProject', 'mcpClientCommandArgvNote', 'mcpClientCommandGuard',
  137 |         'mcpClientCommandTokenWarning', 'mcpClientCommandLifecycle', 'mcpClientCommandRevokeLimit'] as const) {
  138 |         await expect(commandContent).toContainText(text[key]);
  139 |       }
  140 |       expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  141 |       await argumentsPreview.focus();
  142 |       await page.keyboard.press('ControlOrMeta+A');
  143 |       expect(await argumentsPreview.evaluate(element => {
  144 |         const textarea = element as HTMLTextAreaElement;
  145 |         return textarea.selectionStart === 0 && textarea.selectionEnd === textarea.value.length;
  146 |       })).toBe(true);
  147 |       await commandSummary.focus();
  148 |       await page.keyboard.press('Enter');
  149 |       await expect(commandGuide).not.toHaveJSProperty('open', true);
  150 |     }
  151 |     await languagePicker.selectOption('en');
  152 |     await commandSummary.focus();
  153 |     await page.keyboard.press('Enter');
  154 |   });
  155 | 
  156 |   const operation = commandContent.getByLabel(copy.mcpClientCommandOperation, { exact: true });
  157 |   const shell = commandContent.getByLabel(copy.mcpClientCommandShell, { exact: true });
  158 |   const argumentsPreview = commandContent.getByLabel(copy.mcpClientCommandArguments, { exact: true });
  159 |   const shellPreview = commandContent.getByLabel(copy.mcpClientCommandPreview, { exact: true });
  160 |   const expected = (action: string, flags: string[] = []) => ({ executable, args: [
  161 |     'mcp-client', action, `--registry=${registryPath}`, '--project-id', projectA,
  162 |     ...(action === 'list' ? [] : ['--id', clientId]), ...flags,
  163 |   ] });
  164 | 
  165 |   await test.step('issue grants are opt-in and never leak into list, rotate or revoke', async () => {
  166 |     await operation.selectOption('issue');
  167 |     expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue'));
  168 |     await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).check();
  169 |     expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue', ['--allow-candidate-updates']));
  170 |     await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).uncheck();
  171 |     await setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true }).check();
  172 |     expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue', ['--allow-task-coordination']));
  173 |     await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).check();
  174 |     expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue', [
  175 |       '--allow-candidate-updates', '--allow-task-coordination',
  176 |     ]));
  177 |     for (const action of ['rotate', 'revoke', 'list']) {
  178 |       await operation.selectOption(action);
  179 |       expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected(action));
  180 |     }
  181 |     await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).uncheck();
  182 |     await setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true }).uncheck();
  183 |   });
  184 | 
  185 |   await test.step('PowerShell falls back to argv, POSIX quotes a literal apostrophe and control input yields no command', async () => {
  186 |     const quotedPath = "C:\\Synthetic Credentials\\O'Brien\\registry.json";
  187 |     await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill(quotedPath);
  188 |     expect(JSON.parse(await argumentsPreview.inputValue())).toEqual({ executable, args: [
  189 |       'mcp-client', 'list', `--registry=${quotedPath}`, '--project-id', projectA,
  190 |     ] });
  191 |     await expect(shellPreview).toHaveValue('');
  192 |     await expect(commandContent).toContainText(copy.mcpClientCommandFallback);
  193 |     await shell.selectOption('posix');
  194 |     expect(await shellPreview.inputValue()).toContain("'--registry=C:\\Synthetic Credentials\\O'\"'\"'Brien\\registry.json'");
  195 |     expect(await shellPreview.inputValue()).not.toContain('& ');
  196 |     await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill('C:\\Synthetic\tCredentials\\registry.json');
  197 |     await expect(argumentsPreview).toHaveValue('');
  198 |     await expect(shellPreview).toHaveValue('');
  199 |     await expect(commandContent).toContainText(copy.mcpClientCommandUnsupportedInput);
  200 |     await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill(registryPath);
  201 |     await shell.selectOption('powershell');
  202 |     expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('list'));
  203 |   });
  204 | 
  205 |   await test.step('the command guide excludes a configuration token and has no execution side effects', async () => {
  206 |     const syntheticToken = 'Q'.repeat(43);
  207 |     await setup.getByLabel(copy.mcpSetupEmbedToken, { exact: true }).check();
  208 |     await setup.getByLabel(copy.mcpSetupToken, { exact: true }).fill(syntheticToken);
  209 |     expect(await setup.getByLabel(copy.mcpSetupSnippet, { exact: true }).inputValue()).toContain(syntheticToken);
  210 |     for (const action of ['issue', 'list', 'rotate', 'revoke']) {
  211 |       await operation.selectOption(action);
  212 |       expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected(action));
  213 |       expect(await argumentsPreview.inputValue()).not.toContain(syntheticToken);
  214 |       expect(await shellPreview.inputValue()).not.toContain(syntheticToken);
  215 |       expect(await commandContent.innerText()).not.toContain(syntheticToken);
  216 |     }
  217 |     expect(await readProjectDatabase(page)).toEqual(databaseBeforeCommands);
  218 |     expect(requests).toHaveLength(requestCountBeforeCommands);
  219 |     expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuideClipboardWrites)).toEqual([]);
  220 |     expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuidePickerCalls)).toEqual([]);
  221 |     expect(fileChooserCount).toBe(0);
  222 | 
  223 |     await setup.getByLabel(copy.mcpSetupEmbedToken, { exact: true }).uncheck();
  224 |     const configuration = await setup.getByLabel(copy.mcpSetupSnippet, { exact: true }).inputValue();
```