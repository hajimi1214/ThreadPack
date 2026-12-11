import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('project library restores the last selected active project after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');

  const openProjects = async () => {
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
    await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
    return dialog;
  };

  let dialog = await openProjects();
  await dialog.getByLabel('Project name', { exact: true }).fill('Project Alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const alpha = dialog.locator('.project-list-item').filter({ hasText: 'Project Alpha' });
  const alphaId = await alpha.getAttribute('data-project-id');
  expect(alphaId).toBeTruthy();

  await dialog.getByLabel('Project name', { exact: true }).fill('Project Beta');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Project Beta' })).toBeVisible();
  await alpha.click();
  await expect(alpha).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.reload();
  dialog = await openProjects();
  const restoredAlpha = dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`);
  await expect(restoredAlpha).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Project Alpha');
});
