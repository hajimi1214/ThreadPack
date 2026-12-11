import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';

test.use({ locale: 'en-US', serviceWorkers: 'block' });

type CommandGuideWindow = Window & {
  __commandGuideClipboardWrites: string[];
  __commandGuidePickerCalls: string[];
};

async function readProjectDatabase(page: Page): Promise<Record<string, unknown[]>> {
  return page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction([...database.objectStoreNames], 'readonly');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const rows = await Promise.all([...database.objectStoreNames].map(async name => {
        const records = await new Promise<unknown[]>((resolve, reject) => {
          const operation = transaction.objectStore(name).getAll();
          operation.onsuccess = () => resolve(operation.result);
          operation.onerror = () => reject(operation.error);
        });
        return [name, records] as const;
      }));
      await completed;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  });
}

async function createProject(dialog: Locator, name: string): Promise<string> {
  await dialog.getByLabel('Project name', { exact: true }).first().fill(name);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText(name);
  const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  return projectId!;
}

test('client credential command guide is scoped, localized, non-executing and isolated across projects', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const state = window as unknown as CommandGuideWindow;
    state.__commandGuideClipboardWrites = [];
    state.__commandGuidePickerCalls = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => { state.__commandGuideClipboardWrites.push(text); },
    } });
    for (const picker of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
      Object.defineProperty(window, picker, { configurable: true, value: async () => {
        state.__commandGuidePickerCalls.push(picker);
        throw new Error('SYNTHETIC_UNEXPECTED_COMMAND_GUIDE_PICKER');
      } });
    }
  });
  const requests: string[] = [];
  let fileChooserCount = 0;
  page.on('request', request => requests.push(request.url()));
  page.on('filechooser', () => ++fileChooserCount);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const projectA = await createProject(dialog, 'Credential command project A');
  const projectB = await createProject(dialog, 'Credential command project B');
  await dialog.locator(`.project-list-item[data-project-id="${projectA}"]`).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Credential command project A');

  const copy = dictionary('en');
  const setup = dialog.locator('.mcp-setup-guide');
  const setupSummary = setup.locator(':scope > summary');
  await expect(setup).not.toHaveJSProperty('open', true);
  await setupSummary.focus();
  await page.keyboard.press('Enter');
  await expect(setup).toHaveJSProperty('open', true);
  await expect(setup.getByLabel(copy.mcpSetupUseIdentity, { exact: true })).not.toBeChecked();
  await expect(setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true })).not.toBeChecked();
  await expect(setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true })).not.toBeChecked();

  const commandGuide = setup.locator('.mcp-client-command-guide');
  const commandContent = commandGuide.locator('.mcp-client-command-content');
  const commandSummary = commandGuide.locator(':scope > summary');
  await expect(commandGuide).not.toHaveJSProperty('open', true);
  await commandSummary.focus();
  await page.keyboard.press('Enter');
  await expect(commandGuide).toHaveJSProperty('open', true);
  await expect(commandContent.getByLabel(copy.mcpClientCommandPreview, { exact: true })).toHaveValue('');
  await expect(commandContent.getByLabel(copy.mcpClientCommandArguments, { exact: true })).toHaveValue('');
  await commandSummary.focus();
  await page.keyboard.press('Enter');

  const executable = 'C:\\Synthetic Tools\\threadpack.cmd';
  const registryPath = 'C:\\Synthetic Credentials\\客户 registry.json';
  const clientId = 'synthetic-client-a';
  await setup.getByLabel(copy.mcpSetupCommand, { exact: true }).fill(executable);
  await setup.getByLabel(copy.mcpSetupBackup, { exact: true }).fill('C:\\Synthetic Credentials\\project-a.jsonl');
  await setup.getByLabel(copy.mcpSetupUseIdentity, { exact: true }).check();
  await setup.getByLabel(copy.mcpSetupClientId, { exact: true }).fill(clientId);
  await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill(registryPath);
  const databaseBeforeCommands = await readProjectDatabase(page);
  const requestCountBeforeCommands = requests.length;
  const expectedBase = ['mcp-client', 'list', `--registry=${registryPath}`, '--project-id', projectA];
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });

  await test.step('five languages keep the disclosure keyboard accessible and the argument preview read-only', async () => {
    for (const language of SUPPORTED_LANGUAGES) {
      await languagePicker.selectOption(language.code);
      const text = dictionary(language.code);
      await expect(commandSummary).toHaveText(text.mcpClientCommandTitle);
      await expect(commandGuide).not.toHaveJSProperty('open', true);
      await commandSummary.focus();
      await page.keyboard.press('Enter');
      await expect(commandGuide).toHaveJSProperty('open', true);
      await expect(commandContent.getByRole('combobox', { name: text.mcpClientCommandOperation, exact: true })).toHaveValue('list');
      await expect(commandContent.getByRole('combobox', { name: text.mcpClientCommandShell, exact: true })).toHaveValue('powershell');
      const argumentsPreview = commandContent.getByLabel(text.mcpClientCommandArguments, { exact: true });
      const shellPreview = commandContent.getByLabel(text.mcpClientCommandPreview, { exact: true });
      await expect(argumentsPreview).toHaveAttribute('readonly', '');
      await expect(shellPreview).toHaveAttribute('readonly', '');
      expect(JSON.parse(await argumentsPreview.inputValue())).toEqual({ executable, args: expectedBase });
      expect(await shellPreview.inputValue()).toContain(`& '${executable}'`);
      expect(await shellPreview.inputValue()).toContain(`'--registry=${registryPath}'`);
      await expect(commandContent.locator('button')).toHaveCount(2);
      await expect(commandContent.getByRole('button', { name: `${text.copy}: ${text.mcpClientCommandPreview}`, exact: true })).toBeVisible();
      await expect(commandContent.getByRole('button', { name: `${text.copy}: ${text.mcpClientCommandArguments}`, exact: true })).toBeVisible();
      await expect(commandContent.locator('input')).toHaveCount(0);
      for (const key of ['mcpClientCommandIntro', 'mcpClientCommandFields', 'mcpClientCommandVersion',
        'mcpClientCommandProject', 'mcpClientCommandArgvNote', 'mcpClientCommandGuard',
        'mcpClientCommandTokenWarning', 'mcpClientCommandLifecycle', 'mcpClientCommandRevokeLimit'] as const) {
        await expect(commandContent).toContainText(text[key]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await argumentsPreview.focus();
      await page.keyboard.press('ControlOrMeta+A');
      expect(await argumentsPreview.evaluate(element => {
        const textarea = element as HTMLTextAreaElement;
        return textarea.selectionStart === 0 && textarea.selectionEnd === textarea.value.length;
      })).toBe(true);
      await commandSummary.focus();
      await page.keyboard.press('Enter');
      await expect(commandGuide).not.toHaveJSProperty('open', true);
    }
    await languagePicker.selectOption('en');
    await commandSummary.focus();
    await page.keyboard.press('Enter');
  });

  const operation = commandContent.getByRole('combobox', { name: copy.mcpClientCommandOperation, exact: true });
  const shell = commandContent.getByRole('combobox', { name: copy.mcpClientCommandShell, exact: true });
  const argumentsPreview = commandContent.getByLabel(copy.mcpClientCommandArguments, { exact: true });
  const shellPreview = commandContent.getByLabel(copy.mcpClientCommandPreview, { exact: true });
  const expected = (action: string, flags: string[] = []) => ({ executable, args: [
    'mcp-client', action, `--registry=${registryPath}`, '--project-id', projectA,
    ...(action === 'list' ? [] : ['--id', clientId]), ...flags,
  ] });

  await test.step('issue grants are opt-in and never leak into list, rotate or revoke', async () => {
    await operation.selectOption('issue');
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue'));
    await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).check();
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue', ['--allow-candidate-updates']));
    await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).uncheck();
    await setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true }).check();
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue', ['--allow-task-coordination']));
    await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).check();
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('issue', [
      '--allow-candidate-updates', '--allow-task-coordination',
    ]));
    for (const action of ['rotate', 'revoke', 'list']) {
      await operation.selectOption(action);
      expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected(action));
    }
    await setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true }).uncheck();
    await setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true }).uncheck();
  });

  await test.step('PowerShell falls back to argv, POSIX quotes a literal apostrophe and control input yields no command', async () => {
    const quotedPath = "C:\\Synthetic Credentials\\O'Brien\\registry.json";
    await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill(quotedPath);
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual({ executable, args: [
      'mcp-client', 'list', `--registry=${quotedPath}`, '--project-id', projectA,
    ] });
    await expect(shellPreview).toHaveValue('');
    await expect(commandContent).toContainText(copy.mcpClientCommandFallback);
    await shell.selectOption('posix');
    expect(await shellPreview.inputValue()).toContain("'--registry=C:\\Synthetic Credentials\\O'\"'\"'Brien\\registry.json'");
    expect(await shellPreview.inputValue()).not.toContain('& ');
    await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill('C:\\Synthetic\tCredentials\\registry.json');
    await expect(argumentsPreview).toHaveValue('');
    await expect(shellPreview).toHaveValue('');
    await expect(commandContent).toContainText(copy.mcpClientCommandUnsupportedInput);
    await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill(registryPath);
    await shell.selectOption('powershell');
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected('list'));
  });

  await test.step('the command guide excludes a configuration token and has no execution side effects', async () => {
    const syntheticToken = 'Q'.repeat(43);
    await expect(setup.getByLabel(copy.mcpSetupEmbedToken, { exact: true })).toHaveCount(0);
    await expect(setup.getByLabel(copy.mcpSetupToken, { exact: true })).toHaveCount(0);
    const configuration = await setup.getByLabel(copy.mcpSetupSnippet, { exact: true }).inputValue();
    expect(configuration).toContain('THREADPACK_CLIENT_TOKEN');
    expect(configuration).not.toContain(syntheticToken);
    for (const action of ['issue', 'list', 'rotate', 'revoke']) {
      await operation.selectOption(action);
      expect(JSON.parse(await argumentsPreview.inputValue())).toEqual(expected(action));
      expect(await argumentsPreview.inputValue()).not.toContain(syntheticToken);
      expect(await shellPreview.inputValue()).not.toContain(syntheticToken);
      expect(await commandContent.innerText()).not.toContain(syntheticToken);
    }
    expect(await readProjectDatabase(page)).toEqual(databaseBeforeCommands);
    expect(requests).toHaveLength(requestCountBeforeCommands);
    expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuideClipboardWrites)).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuidePickerCalls)).toEqual([]);
    expect(fileChooserCount).toBe(0);

    const parentCopy = setup.locator(':scope > .mcp-setup-content > button');
    await parentCopy.click();
    await expect(parentCopy).toHaveAttribute('data-state', 'success');
    expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuideClipboardWrites)).toEqual([configuration]);
    expect(await readProjectDatabase(page)).toEqual(databaseBeforeCommands);

    await operation.selectOption('list');
    await shell.selectOption('powershell');
    const shellCopy = commandContent.getByRole('button', { name: `${copy.copy}: ${copy.mcpClientCommandPreview}`, exact: true });
    const argumentsCopy = commandContent.getByRole('button', { name: `${copy.copy}: ${copy.mcpClientCommandArguments}`, exact: true });
    await shellCopy.click();
    await expect(shellCopy).toHaveAttribute('data-state', 'success');
    expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuideClipboardWrites)).toEqual([
      configuration, await shellPreview.inputValue(),
    ]);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async () => { throw new Error('SYNTHETIC_CLIPBOARD_FAILURE'); },
      } });
    });
    await argumentsCopy.click();
    await expect(argumentsCopy).toHaveAttribute('data-state', 'error');
    await expect(argumentsPreview).toBeFocused();
    expect(await argumentsPreview.evaluate(element => {
      const textarea = element as HTMLTextAreaElement;
      return textarea.selectionStart === 0 && textarea.selectionEnd === textarea.value.length;
    })).toBe(true);
  });

  await test.step('project switching resets command selections and all inherited credential fields', async () => {
    await operation.selectOption('revoke');
    await shell.selectOption('posix');
    await dialog.locator(`.project-list-item[data-project-id="${projectB}"]`).click();
    await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Credential command project B');
    await expect(setup).not.toHaveJSProperty('open', true);
    await setupSummary.click();
    await expect(setup.getByLabel(copy.mcpSetupCommand, { exact: true })).toHaveValue('threadpack');
    await expect(setup.getByLabel(copy.mcpSetupUseIdentity, { exact: true })).not.toBeChecked();
    await expect(setup.getByLabel(copy.mcpSetupCandidatePermission, { exact: true })).not.toBeChecked();
    await expect(setup.getByLabel(copy.mcpSetupTaskPermission, { exact: true })).not.toBeChecked();
    await expect(commandGuide).not.toHaveJSProperty('open', true);
    await commandSummary.click();
    await expect(operation).toHaveValue('list');
    await expect(shell).toHaveValue('powershell');
    await expect(argumentsPreview).toHaveValue('');
    await setup.getByLabel(copy.mcpSetupUseIdentity, { exact: true }).check();
    await expect(setup.getByLabel(copy.mcpSetupRegistry, { exact: true })).toHaveValue('');
    await expect(setup.getByLabel(copy.mcpSetupClientId, { exact: true })).toHaveValue('');
    await expect(setup.getByLabel(copy.mcpSetupEmbedToken, { exact: true })).toHaveCount(0);
    await setup.getByLabel(copy.mcpSetupRegistry, { exact: true }).fill('C:\\Synthetic Credentials\\registry-b.json');
    expect(JSON.parse(await argumentsPreview.inputValue())).toEqual({ executable: 'threadpack', args: [
      'mcp-client', 'list', '--registry=C:\\Synthetic Credentials\\registry-b.json', '--project-id', projectB,
    ] });
    expect(await argumentsPreview.inputValue()).not.toContain(projectA);
    expect(await readProjectDatabase(page)).toEqual(databaseBeforeCommands);
    expect(requests).toHaveLength(requestCountBeforeCommands);
    expect(await page.evaluate(() => (window as unknown as CommandGuideWindow).__commandGuidePickerCalls)).toEqual([]);
    expect(fileChooserCount).toBe(0);
  });
});
