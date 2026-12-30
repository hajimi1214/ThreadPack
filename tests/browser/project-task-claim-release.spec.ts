import { test, expect } from '@playwright/test';

test('project user releases an active client task claim', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await dialog.getByLabel('Project name', { exact: true }).fill('Task lease recovery');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toContainText('Task lease recovery');
  const projectId = await page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction('projects', 'readonly');
      const projects = await new Promise<{ id: string; name: string }[]>((resolve, reject) => {
        const read = transaction.objectStore('projects').getAll();
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      return projects.find(project => project.name === 'Task lease recovery')?.id ?? '';
    } finally { database.close(); }
  });
  expect(projectId).not.toBe('');
  await page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const now = Date.now();
      const taskId = 'user-releasable-task';
      const transaction = database.transaction(['memory', 'claims'], 'readwrite');
      transaction.objectStore('memory').put({
        key: id + '\0' + taskId, id: taskId, projectId: id, category: 'task', topic: 'Continue delivery',
        statement: 'Continue the next product milestone.', origin: 'user', status: 'confirmed', taskState: 'in-progress',
        statusHistory: [{ status: 'confirmed', changedAt: now }], evidence: [], conflictsWith: [],
        createdAt: now, updatedAt: now, revision: 1,
      });
      transaction.objectStore('claims').put({
        key: id + '\0claim-event-user-release', id: 'claim-event-user-release', projectId: id,
        claimId: 'claim-user-release', taskId, client: 'offline-client', idempotencyKey: 'synthetic-lease',
        action: 'claimed', createdAt: now, leaseSeconds: 300, expiresAt: now + 300_000,
      });
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally { database.close(); }
  }, projectId);
  await page.reload();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const refreshedDialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  const coordination = refreshedDialog.getByRole('region', { name: 'AI task coordination' });
  await expect(coordination).toContainText('Claim active');
  await coordination.getByRole('button', { name: 'Release claim', exact: true }).click();
  await expect(coordination).toContainText('Claim released');
  await expect(coordination).toContainText('Released by a ThreadPack user');
  await expect(coordination.getByRole('button', { name: 'Release claim', exact: true })).toHaveCount(0);
});
