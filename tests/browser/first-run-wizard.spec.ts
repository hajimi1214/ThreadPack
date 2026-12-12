import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('first-run guide walks through setup and stays dismissed after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言').selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Step 1 of 3');
  await guide.getByRole('button', { name: 'Install app', exact: true }).click();
  const installHelp = page.getByRole('dialog', { name: 'Help', exact: true });
  await expect(installHelp).toContainText('Install ThreadPack');
  await installHelp.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Create a project');
  await guide.getByRole('button', { name: 'Open project library', exact: true }).click();
  const projects = page.getByRole('dialog', { name: 'Local project library' });
  await expect(projects.locator('.project-first-setup')).toBeVisible();
  await projects.getByLabel('Project name', { exact: true }).fill('First-run project');
  await projects.getByRole('button', { name: 'Create project', exact: true }).click();
  const clientGuide = projects.locator('details.mcp-setup-guide');
  await expect(clientGuide).toHaveJSProperty('open', true);
  await expect(clientGuide).toContainText('MCP client setup guide');
  await projects.getByRole('button', { name: 'Close', exact: true }).click();
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('Configure an AI client');
  await expect(guide).toContainText('In the project library, open the MCP guide');
  await guide.getByRole('button', { name: 'Open MCP setup guide', exact: true }).click();
  await expect(projects.locator('details.mcp-setup-guide')).toHaveJSProperty('open', true);
  await projects.getByRole('button', { name: 'Close', exact: true }).click();
  await guide.getByRole('button', { name: 'Finish guide', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
  await expect(page.locator('#main-content')).toBeFocused();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
  const storageBeforeReopen = await page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)!;
      return [key, localStorage.getItem(key)];
    }),
  ));
  await page.getByRole('button', { name: 'Reopen setup guide', exact: true }).click();
  const reopenedGuide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(reopenedGuide).toBeVisible();
  const storageAfterReopen = await page.evaluate(() => Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)!;
      return [key, localStorage.getItem(key)];
    }),
  ));
  expect(storageAfterReopen).toEqual(storageBeforeReopen);
  await reopenedGuide.getByRole('button', { name: 'Dismiss setup guide', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
});

test('existing language preference suppresses the new-user guide', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('threadpack-language', 'en'));
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Get started with ThreadPack' })).toHaveCount(0);
});

test('failed native install prompt opens manual installation help', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language / 语言').selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Install app', exact: true })).toBeVisible();
  const handled = await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.defineProperties(event, {
      prompt: { value: async () => { throw new Error('Synthetic installation prompt failure'); } },
      userChoice: { value: Promise.resolve({ outcome: 'dismissed' }) },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(handled).toBe(true);
  await guide.getByRole('button', { name: 'Install app', exact: true }).click();
  const help = page.getByRole('dialog', { name: 'Help', exact: true });
  await expect(help).toContainText('Install ThreadPack');
  await expect(help).toContainText('Add to Home Screen');
});

test('manual installation help remains available without a native install entry', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false }));
  await page.goto('/');
  await page.getByLabel('Language / 语言').selectOption('en');
  const guide = page.getByRole('region', { name: 'Get started with ThreadPack' });
  await expect(guide).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Install app', exact: true })).toHaveCount(0);
  const localImportGuideUrl = new URL('./import-guide.html', page.url()).href;
  await expect(page.locator('.import-guide-card').getByRole('link', { name: 'Import guide', exact: true }))
    .toHaveJSProperty('href', localImportGuideUrl);
  await guide.getByRole('button', { name: 'Installation help', exact: true }).click();
  const help = page.getByRole('dialog', { name: 'Help', exact: true });
  await expect(help).toContainText('Install ThreadPack');
  await expect(help).toContainText('Add to Home Screen');
  await expect(help.getByRole('link', { name: 'Import guide', exact: true }))
    .toHaveJSProperty('href', localImportGuideUrl);
});
