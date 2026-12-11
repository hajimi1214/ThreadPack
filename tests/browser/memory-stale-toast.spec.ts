import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('project memory does not notify success after its project is switched away', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  if (!await dialog.locator('.project-list-item').count()) {
    await dialog.getByLabel('Project name', { exact: true }).first().fill('Toast source project');
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  }

  const source = dialog.locator('.project-list-item[aria-pressed="true"]');
  const sourceId = await source.getAttribute('data-project-id');
  expect(sourceId).toBeTruthy();
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  let form = dialog.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('constraint');
  await form.locator('input').nth(0).fill('Project switch');
  await form.locator('textarea').nth(0).fill('Do not show a success notice in another project.');
  await form.locator('select').nth(1).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.locator('.memory-fact.needs-review').filter({ hasText: 'Do not show a success notice in another project.' })).toBeVisible();

  await dialog.locator('.project-create-row').getByLabel('Project name', { exact: true }).fill('Toast destination project');
  await dialog.locator('.project-create-row').getByRole('button', { name: 'Create project', exact: true }).click();
  const destination = dialog.locator('.project-list-item').filter({ hasText: 'Toast destination project' });
  const destinationId = await destination.getAttribute('data-project-id');
  expect(destinationId).toBeTruthy();
  await expect(destination).toHaveAttribute('aria-pressed', 'true');
  await dialog.locator(`.project-list-item[data-project-id="${sourceId}"]`).click();

  const fact = dialog.locator('.memory-fact.needs-review').filter({ hasText: 'Do not show a success notice in another project.' });
  await expect(fact).toBeVisible();
  await fact.locator('.memory-fact-actions').getByRole('button', { name: 'Reject', exact: true }).click();
  const confirmation = fact.locator('.memory-fact-reject-confirmation');

  await page.evaluate(() => {
    type TestWindow = Window & { __heldProjectReads?: number; __releaseProjectReadGate?: () => void };
    const testWindow = window as TestWindow;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    testWindow.__heldProjectReads = 0;
    testWindow.__releaseProjectReadGate = release;
    const prototype = IDBObjectStore.prototype;
    const originalGetAll = prototype.getAll;
    prototype.getAll = function (...args: Parameters<typeof originalGetAll>) {
      const request = Reflect.apply(originalGetAll, this, args) as IDBRequest<unknown[]>;
      if (this.name !== 'projects' || (testWindow.__heldProjectReads ?? 0) >= 1) return request;
      testWindow.__heldProjectReads = (testWindow.__heldProjectReads ?? 0) + 1;
      prototype.getAll = originalGetAll;
      return new Proxy(request, {
        get(target, property) {
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, property, value) {
          if (property === 'onsuccess' && typeof value === 'function') {
            target.addEventListener('success', event => { void gate.then(() => value.call(target, event)); }, { once: true });
            return true;
          }
          return Reflect.set(target, property, value, target);
        },
      });
    };
  });

  await confirmation.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  try {
    await page.waitForFunction(() => (window as Window & { __heldProjectReads?: number }).__heldProjectReads === 1);
    await dialog.locator(`.project-list-item[data-project-id="${destinationId}"]`).click();
    await expect(dialog.locator(`.project-list-item[data-project-id="${destinationId}"]`)).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await page.evaluate(() => (window as Window & { __releaseProjectReadGate?: () => void }).__releaseProjectReadGate?.());
  }

  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 1_000 });
});
