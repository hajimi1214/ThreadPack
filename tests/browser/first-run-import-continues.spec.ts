import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('first-run conversation import keeps setup open at project creation', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言').selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key && localStorage.getItem(key) === 'started') return 'started';
    }
    return null;
  })).toBe('started');

  const chooser = page.waitForEvent('filechooser');
  await guide.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await (await chooser).setFiles({
    name: 'first-run-conversation.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      id: 'first-run-session',
      title: 'First-run setup conversation',
      messages: [{ id: 'first-run-user', role: 'user', content: 'Continue setup by creating a project.' }],
    })),
  });

  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Step 2 of 3');
  await expect(guide).toContainText('Create a project');
  await expect.poll(() => page.evaluate(() => {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key && localStorage.getItem(key) === 'started') return 'started';
    }
    return null;
  })).toBe('started');

  await guide.getByRole('button', { name: 'Create a project from this conversation', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const projectName = 'First-run imported conversation';
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).fill(projectName);
  await dialog.getByRole('button', { name: 'Create project with current conversation', exact: true }).click();

  const createdProject = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(createdProject).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText(projectName);
  const savedSession = dialog.locator('.project-session-item');
  await expect(savedSession).toHaveCount(1);
  await expect(savedSession).toContainText('First-run setup conversation');
  await expect(guide).toContainText('Step 3 of 3');
});
