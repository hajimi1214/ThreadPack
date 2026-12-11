import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('first-run setup guide resumes its current step after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');

  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Step 1 of 3');

  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Step 2 of 3');

  await page.reload();

  const resumedGuide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(resumedGuide).toBeVisible();
  await expect(resumedGuide).toContainText('Step 2 of 3');
  await expect(resumedGuide).toContainText('Create a project');
});

test('reopened setup guide persists step changes after initial setup was dismissed', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');

  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Step 2 of 3');
  await guide.getByRole('button', { name: 'Dismiss setup guide', exact: true }).click();
  await expect(guide).toHaveCount(0);

  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const help = page.getByRole('dialog', { name: 'Help', exact: true });
  await help.getByRole('button', { name: 'Reopen setup guide', exact: true }).click();
  await expect(guide).toContainText('Step 2 of 3');

  await guide.locator('.first-run-wizard-steps').getByRole('button').first().click();
  await expect(guide).toContainText('Step 1 of 3');
  await page.reload();

  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const reopenedHelp = page.getByRole('dialog', { name: 'Help', exact: true });
  await reopenedHelp.getByRole('button', { name: 'Reopen setup guide', exact: true }).click();
  const reopenedGuide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(reopenedGuide).toContainText('Step 1 of 3');
  await expect(reopenedGuide).toContainText('Import a conversation');
});
