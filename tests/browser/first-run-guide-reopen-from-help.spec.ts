import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('a dismissed post-import setup guide can be reopened from Help at the same step', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await guide.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await (await chooser).setFiles({
    name: 'setup-resume-conversation.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      id: 'setup-resume-session',
      title: 'Setup resume conversation',
      messages: [{ id: 'setup-resume-user', role: 'user', content: 'Continue setup by creating a project.' }],
    })),
  });

  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await expect(guide).toContainText('Step 2 of 3');
  await expect(guide).toContainText('Create a project');
  await guide.getByRole('button', { name: 'Dismiss setup guide', exact: true }).click();
  await expect(guide).toHaveCount(0);

  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const help = page.getByRole('dialog', { name: 'Help', exact: true });
  await help.getByRole('button', { name: 'Reopen setup guide', exact: true }).click();

  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Step 2 of 3');
  await expect(guide).toContainText('Create a project');
  await expect(guide.locator('.first-run-wizard-steps [aria-current="step"]')).toBeFocused();
});
