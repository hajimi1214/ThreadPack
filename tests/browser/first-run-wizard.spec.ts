import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('first-run guide walks through setup and stays dismissed after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言').selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Step 1 of 3');
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Create a project');
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Configure an AI client');
  await expect(guide).toContainText('does not edit client settings');
  await guide.getByRole('button', { name: 'Finish guide', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
});

test('existing language preference suppresses the new-user guide', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('threadpack-language', 'en'));
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
});
