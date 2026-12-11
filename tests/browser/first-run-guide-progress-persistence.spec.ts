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
