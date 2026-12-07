import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';

test.use({ locale: 'en-US', serviceWorkers: 'block' });

interface ReadingGuideWindow extends Window {
  __readingGuideClipboardWrites: string[];
  __readingGuidePickerCalls: string[];
}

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
        const result = await new Promise<unknown[]>((resolve, reject) => {
          const operation = transaction.objectStore(name).getAll();
          operation.onsuccess = () => resolve(operation.result);
          operation.onerror = () => reject(operation.error);
        });
        return [name, result] as const;
      }));
      await completed;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  });
}

test('MCP post-connect reading guide is localized, read-only and preserves setup behavior', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const state = window as unknown as ReadingGuideWindow;
    state.__readingGuideClipboardWrites = [];
    state.__readingGuidePickerCalls = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => { state.__readingGuideClipboardWrites.push(text); },
    } });
    for (const picker of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
      Object.defineProperty(window, picker, { configurable: true, value: async () => {
        state.__readingGuidePickerCalls.push(picker);
        throw new Error('SYNTHETIC_UNEXPECTED_READING_GUIDE_PICKER');
      } });
    }
  });
  const observedRequests: string[] = [];
  let fileChooserCount = 0;
  page.on('request', request => observedRequests.push(request.url()));
  page.on('filechooser', () => ++fileChooserCount);
  await page.goto('/');
  const openProjects = async () => page.getByRole('button', { name: dictionary('en').projects, exact: true }).click();
  await openProjects();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByLabel('Project name', { exact: true }).first().fill('MCP reading guide project');
  await dialog.getByRole('button', { name: dictionary('en').projectCreate, exact: true }).click();
  const selectedProject = dialog.locator('.project-list-item[aria-pressed="true"]');
  const projectId = await selectedProject.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  const setupGuide = dialog.locator('.mcp-setup-guide');
  const setupSummary = setupGuide.locator(':scope > summary');
  await expect(setupSummary).toHaveText(dictionary('en').mcpSetupTitle);
  await expect(setupGuide).not.toHaveJSProperty('open', true);
  await setupSummary.focus();
  await page.keyboard.press('Enter');
  await expect(setupGuide).toHaveJSProperty('open', true);

  await dialog.getByLabel('ThreadPack CLI command', { exact: true }).fill('threadpack');
  await dialog.getByLabel('Full shared backup path', { exact: true }).fill('C:\\Synthetic MCP\\guide-backup.jsonl');
  const configuration = dialog.getByLabel(dictionary('en').mcpSetupSnippet, { exact: true });
  const initialConfiguration = await configuration.inputValue();
  expect(initialConfiguration).toContain('"--project-id"');
  expect(initialConfiguration).toContain(projectId!);
  expect(initialConfiguration).toContain('"--read-only"');
  await expect(setupGuide.locator(':scope > .mcp-setup-content > button')).toBeEnabled();

  const readingGuide = setupGuide.locator('.mcp-reading-guide');
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  const contextRequest = {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'threadpack_project_context_bounded', arguments: { maxBytes: 24576 } },
  };
  const indexRequest = {
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'threadpack_project_index_page', arguments: { maxBytes: 24576, offset: 0, limit: 100 } },
  };
  const requestsBeforeExamples = observedRequests.length;
  const databaseBeforeExamples = await readProjectDatabase(page);

  for (const language of SUPPORTED_LANGUAGES) {
    await languagePicker.selectOption(language.code);
    const currentDialog = page.locator('.project-dialog');
    const currentGuide = currentDialog.locator('.mcp-setup-guide');
    const currentSetupSummary = currentGuide.locator(':scope > summary');
    const currentReadingGuide = currentGuide.locator('.mcp-reading-guide');
    const currentReadingSummary = currentReadingGuide.locator(':scope > summary');
    const copy = dictionary(language.code);

    await expect(currentSetupSummary).toHaveText(copy.mcpSetupTitle);
    await expect(currentReadingSummary).toHaveText(copy.mcpReadingTitle);
    await expect(currentGuide).toHaveJSProperty('open', true);
    await expect(currentReadingGuide).not.toHaveJSProperty('open', true);
    await currentReadingSummary.focus();
    await page.keyboard.press('Enter');
    await expect(currentReadingGuide).toHaveJSProperty('open', true);
    const content = currentReadingGuide.locator('.mcp-reading-content');
    await expect(content.locator('textarea')).toHaveCount(2);
    await expect(content.locator('button')).toHaveCount(0);
    const contextExample = content.getByLabel(copy.mcpReadingContextExample, { exact: true });
    const indexExample = content.getByLabel(copy.mcpReadingIndexExample, { exact: true });
    await expect(contextExample).toHaveAttribute('readonly', '');
    await expect(indexExample).toHaveAttribute('readonly', '');
    await expect(contextExample).toHaveAttribute('wrap', 'soft');
    await expect(indexExample).toHaveAttribute('wrap', 'soft');
    expect(JSON.parse(await contextExample.inputValue())).toEqual(contextRequest);
    expect(JSON.parse(await indexExample.inputValue())).toEqual(indexRequest);

    for (const key of ['mcpReadingIntro', 'mcpReadingBudget', 'mcpReadingCoverage', 'mcpReadingIndexIndependent',
      'mcpReadingSnapshot', 'mcpReadingNextPage', 'mcpReadingComplete', 'mcpReadingRestart', 'mcpReadingRetry', 'mcpReadingTrust'] as const) {
      await expect(content).toContainText(copy[key]);
    }
    const budgetText = copy.mcpReadingBudget;
    expect(budgetText).toContain('UTF-8');
    expect(budgetText).toContain('LF');
    expect(budgetText).toMatch(/token|トークン/iu);
    const numericBudget = budgetText.replace(/[,\s.]/g, '');
    expect(numericBudget).toContain('24576');
    expect(numericBudget).toContain('4096');
    expect(numericBudget).toContain('262144');
    expect(copy.mcpReadingCoverage).toMatch(/coverage/i);
    expect(copy.mcpReadingSnapshot).toContain('snapshot');
    expect(copy.mcpReadingSnapshot).toContain('arguments.snapshot');
    expect(copy.mcpReadingNextPage).toContain('nextOffset');
    expect(copy.mcpReadingNextPage).toContain('INVALID_ARGUMENT');
    expect(copy.mcpReadingComplete).toContain('totalCount');
    expect(copy.mcpReadingComplete).toContain('complete:true');
    expect(copy.mcpReadingRestart).toContain('SNAPSHOT_CHANGED');
    expect(copy.mcpReadingRetry).toContain('BUDGET_TOO_SMALL');
    expect(copy.mcpReadingRetry).toContain('INDEX_ROW_TOO_LARGE');

    const displayed = await content.innerText();
    expect(displayed).not.toContain(projectId!);
    expect(displayed).not.toContain('C:\\Synthetic MCP\\guide-backup.jsonl');
    expect(displayed).not.toContain('THREADPACK_CLIENT_TOKEN');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await contextExample.focus();
    await page.keyboard.press('ControlOrMeta+A');
    expect(await contextExample.evaluate(element => {
      const textarea = element as HTMLTextAreaElement;
      return textarea.selectionStart === 0 && textarea.selectionEnd === textarea.value.length;
    })).toBe(true);
    await currentReadingSummary.focus();
    await page.keyboard.press('Enter');
    await expect(currentReadingGuide).not.toHaveJSProperty('open', true);
  }

  expect(observedRequests).toHaveLength(requestsBeforeExamples);
  expect(await page.evaluate(() => (window as unknown as ReadingGuideWindow).__readingGuideClipboardWrites)).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as ReadingGuideWindow).__readingGuidePickerCalls)).toEqual([]);
  expect(fileChooserCount).toBe(0);
  expect(await readProjectDatabase(page)).toEqual(databaseBeforeExamples);
  expect(await selectedProject.getAttribute('data-project-id')).toBe(projectId);
  await languagePicker.selectOption('en');
  await expect(setupSummary).toHaveText(dictionary('en').mcpSetupTitle);
  const databaseBeforeCopy = await readProjectDatabase(page);
  expect(await configuration.inputValue()).toBe(initialConfiguration);
  expect(await dialog.getByLabel('Authenticate this local MCP client', { exact: true }).isChecked()).toBe(false);
  expect(await dialog.getByLabel('Allow candidate updates', { exact: true }).isChecked()).toBe(false);
  expect(await dialog.getByLabel('Allow task coordination', { exact: true }).isChecked()).toBe(false);
  await expect(readingGuide).not.toHaveJSProperty('open', true);

  await setupGuide.locator(':scope > .mcp-setup-content > button').click();
  await expect(setupGuide.locator(':scope > .mcp-setup-content > button')).toHaveAttribute('data-state', 'success');
  expect(await page.evaluate(() => (window as unknown as ReadingGuideWindow).__readingGuideClipboardWrites)).toEqual([initialConfiguration]);
  expect(await readProjectDatabase(page)).toEqual(databaseBeforeCopy);
  expect(await configuration.inputValue()).toBe(initialConfiguration);
  expect(await selectedProject.getAttribute('data-project-id')).toBe(projectId);
});
