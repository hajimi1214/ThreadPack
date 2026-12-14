import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

async function openProjects(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

test('an open recovery list refreshes when another tab releases its restore lease', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = Date.now();
    const transaction = db.transaction('projects', 'readwrite');
    transaction.objectStore('projects').put({
      id: 'active-restore-refresh', name: 'Restore waiting in another tab', summary: '', importantNotes: '',
      createdAt: now - 10_000, updatedAt: now - 1_000, restoringSince: now - 5_000,
      restoreLeaseToken: 'synthetic-active-lease', restoreLeaseUntil: now + 60_000,
      restoreSourceChainHash: 'a'.repeat(64), restoreCheckpointRecordCount: 1,
      restoreCheckpointChainHash: 'b'.repeat(64),
      restoreCheckpointRecordCounts: { session: 0, revision: 0, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 },
      restoreResumeUntil: now + 60 * 60_000,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  });

  const dialog = await openProjects(page);
  const recovery = dialog.getByRole('region', { name: 'Interrupted backup restores', exact: true });
  await expect(recovery).toHaveCount(0);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('projects', 'readwrite');
    const projects = transaction.objectStore('projects');
    const request = projects.get('active-restore-refresh');
    request.onsuccess = () => {
      const project = request.result as { restoreLeaseUntil: number } | undefined;
      if (!project) { transaction.abort(); return; }
      project.restoreLeaseUntil = Date.now() - 1;
      projects.put(project);
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic lease update was aborted.'));
    });
    db.close();
  });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  const visibleRecovery = dialog.getByRole('region', { name: 'Interrupted backup restores', exact: true });
  const checkpoint = visibleRecovery.locator('li').filter({ hasText: 'Restore waiting in another tab' });
  await expect(checkpoint).toBeVisible();
  await expect(checkpoint.getByRole('button', { name: 'Select original backup to continue', exact: true })).toBeVisible();
});

test('discard only a stale inactive restore checkpoint after explicit confirmation', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Unrelated project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const unrelatedProjectId = await dialog.locator('.project-list-item').filter({ hasText: 'Unrelated project' }).getAttribute('data-project-id');
  expect(unrelatedProjectId).toBeTruthy();

  await page.evaluate(async unrelatedProjectId => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = Date.now();
    const transaction = db.transaction(['projects', 'sessions'], 'readwrite');
    transaction.objectStore('projects').put({
      id: 'inactive-restore', name: 'Interrupted import', summary: '', importantNotes: '',
      createdAt: now - 10_000, updatedAt: now - 1_000, restoringSince: now - 5_000,
      restoreLeaseToken: 'synthetic-lease', restoreLeaseUntil: now - 1_000,
      restoreSourceChainHash: 'a'.repeat(64), restoreCheckpointRecordCount: 3,
      restoreCheckpointChainHash: 'b'.repeat(64),
      restoreCheckpointRecordCounts: { session: 2, revision: 1, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 },
      restoreResumeUntil: now + 60_000,
    });
    transaction.objectStore('projects').put({
      id: 'active-restore', name: 'Active restore', summary: '', importantNotes: '',
      createdAt: now - 10_000, updatedAt: now - 1_000, restoringSince: now - 5_000,
      restoreLeaseToken: 'active-synthetic-lease', restoreLeaseUntil: now + 60_000,
      restoreSourceChainHash: 'c'.repeat(64), restoreCheckpointRecordCount: 1,
      restoreCheckpointChainHash: 'd'.repeat(64),
      restoreCheckpointRecordCounts: { session: 0, revision: 0, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 },
      restoreResumeUntil: now + 60_000,
    });
    transaction.objectStore('sessions').put({ key: 'inactive-restore\0session', projectId: 'inactive-restore' });
    transaction.objectStore('sessions').put({ key: 'active-restore\0session', projectId: 'active-restore' });
    transaction.objectStore('sessions').put({ key: `${unrelatedProjectId}\0session`, projectId: unrelatedProjectId });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  }, unrelatedProjectId);

  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  dialog = await openProjects(page);
  const recovery = dialog.getByRole('region', { name: 'Interrupted backup restores' });
  await expect(recovery.getByText('Interrupted import')).toBeVisible();
  await expect(recovery).toContainText('Validated records saved so far: 2.');
  await expect(recovery.getByText('Active restore')).toHaveCount(0);

  const discard = recovery.getByRole('button', { name: 'Discard partial import', exact: true });
  await discard.click();
  const confirmation = recovery.getByRole('group', { name: 'Confirm partial import removal' });
  await expect(confirmation).toContainText('permanently removes only');
  const confirmDiscard = recovery.getByRole('button', { name: 'Remove partial import', exact: true });
  await expect(confirmDiscard).toBeFocused();
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(discard).toBeFocused();

  await discard.click();
  await expect(confirmation).toBeVisible();
  await expect(confirmDiscard).toBeFocused();
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction('projects', 'readwrite');
      const projects = transaction.objectStore('projects');
      const request = projects.get('inactive-restore');
      request.onsuccess = () => {
        const project = request.result as { updatedAt: number } | undefined;
        if (!project) { transaction.abort(); return; }
        project.updatedAt = Date.now();
        projects.put(project);
      };
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic checkpoint update was aborted.'));
      });
    } finally {
      database.close();
    }
  });
  await page.evaluate(() => {
    const originalGetAll = IDBObjectStore.prototype.getAll;
    let failNextProjectRead = true;
    IDBObjectStore.prototype.getAll = function (...args: Parameters<typeof originalGetAll>) {
      const request = Reflect.apply(originalGetAll, this, args);
      if (failNextProjectRead && this.name === 'projects' && this.transaction.mode === 'readonly') {
        failNextProjectRead = false;
        IDBObjectStore.prototype.getAll = originalGetAll;
        const transaction = this.transaction;
        request.addEventListener('success', () => transaction.abort(), { once: true });
      }
      return request;
    };
  });
  await confirmDiscard.click();
  const checkpointReadError = dialog.getByRole('alert').filter({ hasText: 'Could not check for interrupted backup restores.' });
  await expect(checkpointReadError).toBeVisible();
  await expect(checkpointReadError).not.toContainText('Could not safely remove this interrupted restore.');
  const retryCheckpointRead = checkpointReadError.getByRole('button', { name: 'Retry loading', exact: true });
  await expect(retryCheckpointRead).toBeVisible();
  await expect(recovery).toHaveCount(0);
  await retryCheckpointRead.click();
  const recoveredRecovery = dialog.getByRole('region', { name: 'Interrupted backup restores' });
  await expect(recoveredRecovery.getByText('Interrupted import')).toBeVisible();
  await expect(recoveredRecovery).toContainText('Validated records saved so far: 3.');
  const recoveredDiscard = recoveredRecovery.getByRole('button', { name: 'Discard partial import', exact: true });
  await recoveredDiscard.click();
  const recoveredConfirmation = recoveredRecovery.getByRole('group', { name: 'Confirm partial import removal' });
  const recoveredConfirmDiscard = recoveredConfirmation.getByRole('button', { name: 'Remove partial import', exact: true });
  await recoveredConfirmDiscard.click();
  await expect(recoveredRecovery).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Restore backup', exact: true })).toBeFocused();

  const remaining = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction(['projects', 'sessions'], 'readonly');
    const projects = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = transaction.objectStore('projects').getAll();
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      request.onerror = () => reject(request.error);
    });
    const sessions = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = transaction.objectStore('sessions').getAll();
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return { projectIds: projects.map(project => project.id), sessionKeys: sessions.map(session => session.key) };
  });
  expect(remaining.projectIds).toContain('active-restore');
  expect(remaining.projectIds).not.toContain('inactive-restore');
  expect(remaining.projectIds).toContain(unrelatedProjectId);
  expect(remaining.sessionKeys).toContain('active-restore\0session');
  expect(remaining.sessionKeys).not.toContain('inactive-restore\0session');
  expect(remaining.sessionKeys).toContain(`${unrelatedProjectId}\0session`);
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Unrelated project' })).toBeVisible();
});
