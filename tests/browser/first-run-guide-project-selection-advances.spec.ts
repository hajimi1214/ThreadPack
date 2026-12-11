import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function openFirstRunAtProjectStep(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toContainText('Step 1 of 3');
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Step 2 of 3');
  return guide;
}

async function openProjects(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

test('first-run guide advances to AI client setup after a project is created', async ({ page }) => {
  const guide = await openFirstRunAtProjectStep(page);
  await guide.getByRole('button', { name: 'Open project library', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-first-setup')).toBeVisible();
  await dialog.getByLabel('Project name', { exact: true }).fill('First-run created project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const created = dialog.locator('.project-list-item').filter({ hasText: 'First-run created project' });
  await expect(created).toHaveAttribute('aria-pressed', 'true');

  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(guide).toContainText('Step 3 of 3');
  await expect(guide).toContainText('Configure an AI client');
});

test('selecting an existing project advances an open first-run guide', async ({ page }) => {
  const guide = await openFirstRunAtProjectStep(page);
  await guide.getByRole('button', { name: 'Dismiss setup guide', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);

  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Existing project one');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByLabel('Project name', { exact: true }).fill('Existing project two');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const firstProject = dialog.locator('.project-list-item').filter({ hasText: 'Existing project one' });
  await expect(firstProject).toHaveAttribute('aria-pressed', 'false');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Reopen setup guide', exact: true }).click();
  const reopenedGuide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(reopenedGuide).toContainText('Step 2 of 3');
  await reopenedGuide.getByRole('button', { name: 'Open project library', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');

  const existingProject = dialog.locator('.project-list-item').filter({ hasText: 'Existing project one' });
  await existingProject.click();
  await expect(existingProject).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(reopenedGuide).toContainText('Step 3 of 3');
  await expect(reopenedGuide).toContainText('Configure an AI client');
});

test('project selection in the normal library does not advance a dismissed guide', async ({ page }) => {
  const guide = await openFirstRunAtProjectStep(page);
  await guide.getByRole('button', { name: 'Dismiss setup guide', exact: true }).click();

  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Normal library project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const createdProject = dialog.locator('.project-list-item').filter({ hasText: 'Normal library project' });
  await expect(createdProject).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Reopen setup guide', exact: true }).click();
  const reopenedGuide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(reopenedGuide).toBeVisible();
  await expect(reopenedGuide).toContainText('Step 2 of 3');
  await expect(reopenedGuide).not.toContainText('Configure an AI client');
});
