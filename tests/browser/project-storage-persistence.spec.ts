import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';

test.use({ serviceWorkers: 'block' });

interface StoragePersistenceStub extends Window {
  __threadpackStoragePersistence?: {
    persisted: boolean;
    persistSupported: boolean;
    persistResult: unknown;
    persistError: boolean;
    persistedErrorOnCall: number;
    persistedCalls: number;
    persistCalls: number;
    deferredPersist: boolean;
    deferredResult: unknown;
    deferredStatus: boolean;
    resolvePersist?: () => void;
  };
}

async function readStoredState(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const names = [...database.objectStoreNames];
      const transaction = database.transaction(names, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const rows = await Promise.all(names.map(async name => {
        const operation = transaction.objectStore(name).getAll();
        const result = await new Promise<unknown[]>((resolve, reject) => {
          operation.onsuccess = () => resolve(operation.result);
          operation.onerror = () => reject(operation.error);
        });
        return [name, result] as const;
      }));
      await done;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  });
}

test('persistent storage requests stay explicit, origin-wide, truthful, localized and outside project data', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const state = {
      persisted: false,
      persistSupported: true,
      persistResult: false as unknown,
      persistError: false,
      persistedErrorOnCall: 0,
      persistedCalls: 0,
      persistCalls: 0,
      deferredPersist: false,
      deferredResult: true as unknown,
      deferredStatus: true,
      resolvePersist: undefined as (() => void) | undefined,
    };
    (window as StoragePersistenceStub).__threadpackStoragePersistence = state;
    const persist = async () => {
      ++state.persistCalls;
      if (state.persistError) throw new Error('SYNTHETIC_REQUEST_FAILURE');
      if (!state.deferredPersist) {
        state.persisted = state.persistResult === true;
        return state.persistResult;
      }
      return new Promise<unknown>(resolve => {
        state.resolvePersist = () => {
          state.persisted = state.deferredStatus;
          resolve(state.deferredResult);
        };
      });
    };
    Object.defineProperty(navigator, 'storage', { configurable: true, value: {
      estimate: async () => ({ usage: 0, quota: 1_000_000 }),
      persisted: async () => {
        ++state.persistedCalls;
        if (state.persistedErrorOnCall === state.persistedCalls) throw new Error('SYNTHETIC_STATUS_FAILURE');
        return state.persisted;
      },
      get persist() { return state.persistSupported ? persist : undefined; },
    } });
  });

  await page.goto('/');
  const openProjects = async () => page.getByRole('button', { name: dictionary('en').projects, exact: true }).click();
  await openProjects();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Persistence origin project A');
  await dialog.getByRole('button', { name: dictionary('en').projectCreate, exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Persistence origin project A' })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Persistence origin project B');
  await dialog.getByRole('button', { name: dictionary('en').projectCreate, exact: true }).click();
  const firstProject = dialog.locator('.project-list-item').filter({ hasText: 'Persistence origin project A' });
  const secondProject = dialog.locator('.project-list-item').filter({ hasText: 'Persistence origin project B' });
  await firstProject.click();

  const diagnostics = dialog.locator('.project-diagnostics');
  const run = diagnostics.locator('.project-diagnostics-heading').getByRole('button');
  const stubState = () => page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    return { persistCalls: state.persistCalls, persistedCalls: state.persistedCalls };
  });
  expect((await stubState()).persistCalls).toBe(0);
  await run.click();
  await expect(diagnostics).toContainText('Persistent browser storage');
  await expect(diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true })).toBeVisible();
  expect((await stubState()).persistCalls).toBe(0);

  const originalStoredState = await readStoredState(page);
  const timestamp = await diagnostics.locator('p').filter({ hasText: /Report generated/ }).textContent();
  const checks = await diagnostics.locator('li').allTextContents();
  const request = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  await request.click();
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceDenied);
  expect((await stubState()).persistCalls).toBe(1);
  expect(await diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }).textContent())
    .toContain(dictionary('en').projectDiagnosticUnavailable);

  // The permission belongs to this origin and remains in flight across project selection.
  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.deferredPersist = true;
    state.deferredStatus = true;
    state.deferredResult = true;
  });
  const retry = diagnostics.locator('.project-persistence-request');
  await retry.evaluate(button => {
    // Dispatch twice synchronously so the ref guard is exercised before a state-driven render.
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(retry).toBeDisabled();
  await expect(run).toBeDisabled();
  await expect.poll(async () => (await stubState()).persistCalls).toBe(2);
  await secondProject.click();
  await expect(secondProject).toHaveClass(/active/);
  expect((await stubState()).persistCalls).toBe(2);
  await page.evaluate(() => (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.());
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceGranted);
  await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
    .toContainText(dictionary('en').projectDiagnosticAvailable);
  await expect(diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true })).toHaveCount(0);
  expect(await diagnostics.locator('p').filter({ hasText: /Report generated/ }).textContent()).toBe(timestamp);
  expect(await diagnostics.locator('li').allTextContents()).toEqual(checks);
  expect(await readStoredState(page)).toEqual(originalStoredState);

  // API rejections and unverifiable responses retain the last readable state and expose fixed feedback.
  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.deferredPersist = false;
    state.persisted = false;
    state.persistError = true;
  });
  await run.click();
  await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
    .toContainText(dictionary('en').projectDiagnosticUnavailable);
  expect((await stubState()).persistCalls).toBe(3);

  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persistError = false;
    state.persistResult = undefined;
  });
  await run.click();
  await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  expect((await stubState()).persistCalls).toBe(4);

  // The report can be stale while the origin state changes; re-query it before calling persist().
  await page.evaluate(() => { (window as StoragePersistenceStub).__threadpackStoragePersistence!.persisted = false; });
  await run.click();
  const checkBeforeRequest = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  await expect(diagnostics).toHaveAttribute('aria-busy', 'false');
  await expect(checkBeforeRequest).toBeVisible();
  await page.evaluate(() => { (window as StoragePersistenceStub).__threadpackStoragePersistence!.persisted = true; });
  await checkBeforeRequest.click();
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceGranted);
  expect((await stubState()).persistCalls).toBe(4);

  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persisted = false;
    state.persistedErrorOnCall = state.persistedCalls + 3;
  });
  await run.click();
  await diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true }).click();
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  expect((await stubState()).persistCalls).toBe(5);

  // A true request return does not prove persistence when the final status is still false.
  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persisted = false;
    state.deferredPersist = true;
    state.deferredResult = true;
    state.deferredStatus = false;
  });
  await run.click();
  const unverifiableRequest = diagnostics.getByRole('button', { name: dictionary('en').projectPersistenceRequest, exact: true });
  await unverifiableRequest.click();
  await expect(diagnostics.locator('.project-persistence-request')).toBeDisabled();
  await page.evaluate(() => (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.());
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceFailed);
  await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
    .toContainText(dictionary('en').projectDiagnosticUnavailable);
  await expect(diagnostics).not.toContainText(dictionary('en').projectPersistenceGranted);
  expect((await stubState()).persistCalls).toBe(6);

  // If the API already reports true, diagnostics preserve that fact and skip a new request.
  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persisted = true;
    state.deferredPersist = false;
    state.persistedErrorOnCall = 0;
  });
  await run.click();
  await expect(diagnostics.locator('p').filter({ hasText: /Persistent browser storage/ }))
    .toContainText(dictionary('en').projectDiagnosticAvailable);
  expect((await stubState()).persistCalls).toBe(6);

  // Unsupported implementations stay read-only and explain why no action is available.
  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persisted = false;
    state.persistSupported = false;
  });
  await run.click();
  await expect(diagnostics).toContainText(dictionary('en').projectPersistenceUnsupported);
  expect((await stubState()).persistCalls).toBe(6);

  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persistSupported = true;
    state.persistResult = false;
  });
  for (const locale of SUPPORTED_LANGUAGES) {
    const t = dictionary(locale.code);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
    await expect(dialog.locator('.project-list-item.active')).toContainText('Persistence origin project B');
    await run.click();
    const localizedRequest = diagnostics.getByRole('button', { name: t.projectPersistenceRequest, exact: true });
    await localizedRequest.focus();
    await page.keyboard.press('Enter');
    await expect(diagnostics.getByRole('status')).toHaveText(t.projectPersistenceDenied);
    await expect(diagnostics.locator('p').filter({ hasText: t.projectDiagnosticPersistence.split('{status}')[0] })).toBeVisible();
    await expect(diagnostics).toContainText(t.projectPersistenceScope);
    await expect(diagnostics).toContainText(t.projectPersistenceBackupHint);
    await page.setViewportSize({ width: 390, height: 844 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      dialog: document.querySelector<HTMLElement>('.project-dialog')!.scrollWidth,
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.dialog).toBeLessThanOrEqual(dimensions.viewport);
  }
  expect(await readStoredState(page)).toEqual(originalStoredState);

  // A deferred request invalidated by unmount cannot update a newly opened panel.
  await page.evaluate(() => {
    const state = (window as StoragePersistenceStub).__threadpackStoragePersistence!;
    state.persisted = false;
    state.deferredPersist = true;
  });
  await run.click();
  const lastRequest = diagnostics.locator('.project-persistence-request');
  await lastRequest.click();
  await expect(lastRequest).toBeDisabled();
  await page.getByRole('button', { name: dictionary('es').close, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: dictionary('es').projects, exact: true }).click();
  const reopenedDiagnostics = page.locator('.project-dialog').locator('.project-diagnostics');
  await expect(reopenedDiagnostics.locator('.project-diagnostics-heading').getByRole('button')).toBeVisible();
  const readsBeforeLateResult = (await stubState()).persistedCalls;
  await page.evaluate(async () => {
    (window as StoragePersistenceStub).__threadpackStoragePersistence!.resolvePersist?.();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  });
  expect((await stubState()).persistedCalls).toBe(readsBeforeLateResult);
  await expect(reopenedDiagnostics.locator('.project-diagnostics-result')).toHaveCount(0);
  await expect(reopenedDiagnostics).not.toContainText(dictionary('es').projectPersistenceGranted);
  expect(await readStoredState(page)).toEqual(originalStoredState);
});
