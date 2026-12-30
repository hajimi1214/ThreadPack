import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

test('project user releases an active claim into the shared backup for MCP continuation', async ({ page }, testInfo) => {
  const sharedFileName = 'threadpack-task-release-' + randomUUID() + '.jsonl';
  await page.addInitScript(fileName => {
    const testWindow = window as Window & {
      showSaveFilePicker?: () => Promise<FileSystemFileHandle>;
      readTaskReleaseFile?: () => Promise<string>;
    };
    const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> };
    if (typeof storage.getDirectory !== 'function') return;
    testWindow.showSaveFilePicker = async () => (await storage.getDirectory!()).getFileHandle(fileName, { create: true });
    testWindow.readTaskReleaseFile = async () => {
      const handle = await (await storage.getDirectory!()).getFileHandle(fileName);
      return (await handle.getFile()).text();
    };
  }, sharedFileName);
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
      const blockedTaskId = 'user-releasable-blocked-task';
      const transaction = database.transaction(['memory', 'claims'], 'readwrite');
      transaction.objectStore('memory').put({
        key: id + '\0' + taskId, id: taskId, projectId: id, category: 'task', topic: 'Continue delivery',
        statement: 'Continue the next product milestone.', origin: 'user', status: 'confirmed', taskState: 'in-progress',
        statusHistory: [{ status: 'confirmed', changedAt: now }], evidence: [], conflictsWith: [],
        createdAt: now, updatedAt: now, revision: 1,
      });
      transaction.objectStore('memory').put({
        key: id + '\0' + blockedTaskId, id: blockedTaskId, projectId: id, category: 'task', topic: 'Blocked task recovery',
        statement: 'This task is blocked and its old lease should be releasable.', origin: 'user', status: 'confirmed', taskState: 'blocked',
        statusHistory: [{ status: 'confirmed', changedAt: now }], evidence: [], conflictsWith: [],
        createdAt: now, updatedAt: now, revision: 1,
      });
      transaction.objectStore('claims').put({
        key: id + '\0claim-event-user-release', id: 'claim-event-user-release', projectId: id,
        claimId: 'claim-user-release', taskId, client: 'offline-client', idempotencyKey: 'synthetic-lease',
        action: 'claimed', createdAt: now, leaseSeconds: 300, expiresAt: now + 300_000,
      });
      transaction.objectStore('claims').put({
        key: id + '\0claim-event-blocked-user-release', id: 'claim-event-blocked-user-release', projectId: id,
        claimId: 'claim-blocked-user-release', taskId: blockedTaskId, client: 'stale-client', idempotencyKey: 'synthetic-blocked-lease',
        action: 'claimed', createdAt: now + 1, leaseSeconds: 300, expiresAt: now + 300_001,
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
  await refreshedDialog.getByRole('button', { name: 'Connect live local state', exact: true }).click();
  await expect(refreshedDialog.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  const initialSharedBackup = await page.evaluate(async () => await (window as unknown as { readTaskReleaseFile: () => Promise<string> }).readTaskReleaseFile());
  expect(initialSharedBackup).toContain('claim-event-user-release');
  const blockedClaim = coordination.locator('.project-update-item').filter({ hasText: 'Blocked task recovery' });
  await expect(blockedClaim).toContainText('Task is not currently claimable; lease remains until release or expiry');
  await blockedClaim.getByRole('button', { name: 'Release claim', exact: true }).click();
  await expect(coordination.locator('.project-update-item').filter({ hasText: 'Blocked task recovery' })
    .filter({ hasText: 'Claim released' })).toContainText('Released by a ThreadPack user');
  const activeClaim = coordination.locator('.project-update-item').filter({ hasText: 'Continue delivery' }).filter({ hasText: 'Claim active' });
  await expect(activeClaim).toBeVisible();
  await activeClaim.getByRole('button', { name: 'Release claim', exact: true }).click();
  await expect(coordination.locator('.project-update-item').filter({ hasText: 'Continue delivery' })
    .filter({ hasText: 'Claim released' })).toContainText('Released by a ThreadPack user');
  await expect(coordination.getByRole('button', { name: 'Release claim', exact: true })).toHaveCount(0);
  await expect.poll(async () => {
    const text = await page.evaluate(async () => await (window as unknown as { readTaskReleaseFile: () => Promise<string> }).readTaskReleaseFile());
    return text.split('"releaseSource":"project-user"').length - 1;
  }, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  const sharedBackup = await page.evaluate(async () => await (window as unknown as { readTaskReleaseFile: () => Promise<string> }).readTaskReleaseFile());
  const backupPath = testInfo.outputPath('task-release-shared.jsonl');
  await writeFile(backupPath, sharedBackup, 'utf8');
  const entry = JSON.stringify(new URL('../../cli/mcp-server.ts', import.meta.url).href);
  const script = 'import { runMcpServer } from ' + entry + '; await runMcpServer(process.argv.slice(1), "test");';
  const calls = [
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'threadpack_project_tasks', arguments: {} } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'threadpack_project_task_context', arguments: { taskId: 'user-releasable-task' } } },
  ].map(request => JSON.stringify(request)).join('\n') + '\n';
  const mcp = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script,
    '--', '--backup', backupPath, '--read-only'], { cwd: resolve('.'), encoding: 'utf8', input: calls });
  expect(mcp.status, mcp.stderr + mcp.stdout).toBe(0);
  const responses = mcp.stdout.trim().split('\n').map(line => JSON.parse(line) as {
    error?: { message: string };
    result?: { structuredContent?: {
      tasks?: { id: string; activeClaim: unknown }[];
      continuation?: { claimable: boolean };
    } };
  });
  expect(responses.map(response => response.error)).toEqual([undefined, undefined]);
  expect(responses[0]?.result?.structuredContent?.tasks?.find(task => task.id === 'user-releasable-task')?.activeClaim).toBeNull();
  expect(responses[1]?.result?.structuredContent?.continuation?.claimable).toBe(true);
});
