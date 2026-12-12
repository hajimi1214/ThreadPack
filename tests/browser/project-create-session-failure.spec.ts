import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('failed initial session save keeps the new project and allows retry', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'initial-project-session.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      id: 'initial-project-session',
      title: 'Initial project conversation',
      messages: [{ id: 'initial-user-message', role: 'user', content: 'Preserve the project if its first session save fails.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');

  const wizard = page.locator('.first-run-wizard');
  await expect(wizard).toContainText('Step 2 of 3');
  await wizard.getByRole('button', { name: 'Create a project from this conversation', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const projectName = 'Retryable first session project';
  const firstSetup = dialog.locator('.project-first-setup');
  await firstSetup.getByLabel('Project name', { exact: true }).fill(projectName);

  await page.evaluate(() => {
    type TestWindow = Window & { __initialSessionSaveFault?: string };
    const testWindow = window as TestWindow;
    const originalPut = IDBObjectStore.prototype.put;
    let injected = false;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (!injected && this.name === 'sessions') {
        injected = true;
        IDBObjectStore.prototype.put = originalPut;
        testWindow.__initialSessionSaveFault = 'synthetic initial session save failure';
        throw new Error(testWindow.__initialSessionSaveFault);
      }
      return Reflect.apply(originalPut, this, key === undefined ? [value] : [value, key]);
    };
  });

  await firstSetup.getByRole('button', { name: 'Create project with current conversation', exact: true }).click();
  const failure = dialog.locator('.project-error[role="alert"]');
  await expect(failure).toContainText('The project was created, but the current conversation could not be saved.');
  await expect(failure).toContainText('The new project is selected; use Save current conversation to retry.');
  await expect(wizard).toContainText('Step 2 of 3');
  expect(await page.evaluate(() => (window as Window & { __initialSessionSaveFault?: string }).__initialSessionSaveFault))
    .toBe('synthetic initial session save failure');

  const createdProject = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(createdProject).toHaveCount(1);
  await expect(createdProject).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.project-session-item')).toHaveCount(0);

  const retrySave = dialog.getByRole('button', { name: /Save current conversation/ });
  await expect(retrySave).toBeEnabled();
  await retrySave.click();
  await expect(dialog.locator('.project-session-item')).toHaveCount(1);
  await expect(dialog.locator('.project-session-item')).toContainText('Initial project conversation');
  await expect(dialog.locator('.project-error[role="alert"]')).toHaveCount(0);
  await expect(wizard).toContainText('Step 3 of 3');
});
