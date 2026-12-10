import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

async function openProjects(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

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
  await expect(recovery).toContainText('Validated records saved so far: 3.');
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
  await confirmDiscard.click();
  await expect(recovery).toHaveCount(0);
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
