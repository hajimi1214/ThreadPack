import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setupLocalProjectTrust } from './helpers/project-trust';

test.use({ serviceWorkers: 'block' });

test('the recorded WorkBuddy candidate is reviewed and accepted after its v8 backup is restored', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const testWindow = window as Window & {
      showSaveFilePicker?: () => Promise<FileSystemFileHandle>;
      readSharedAuditFile?: () => Promise<string>;
    };
    const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> };
    if (typeof storage.getDirectory !== 'function') return;
    testWindow.showSaveFilePicker = async () => {
      const root = await storage.getDirectory!();
      return root.getFileHandle('workbuddy-shared-project.jsonl', { create: true });
    };
    testWindow.readSharedAuditFile = async () => {
      const root = await storage.getDirectory!();
      const handle = await root.getFileHandle('workbuddy-shared-project.jsonl');
      return (await handle.getFile()).text();
    };
  });
  const backup = await readFile(resolve('docs/release/evidence/ultimate-stage6/workbuddy-stage6-synthetic-project-v8.jsonl'));
  const inbox = await readFile(resolve('docs/release/evidence/ultimate-stage6/workbuddy-stage6-write-inbox.jsonl'));
  const sourceHeader = JSON.parse(backup.toString('utf8').split(/\r?\n/, 1)[0]!) as { projectId?: string };
  const recorded = JSON.parse(inbox.toString('utf8').trim()) as {
    type: string;
    proposal: { projectId: string; statement: string; evidenceQuote: string; sessionId: string };
  };

  expect(sourceHeader.projectId).toBe('synthetic-project-stage6-workbuddy');
  expect(recorded.type).toBe('threadpack_update');
  expect(recorded.proposal.projectId).toBe(sourceHeader.projectId);

  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(library.locator('.project-list')).toHaveAttribute('aria-busy', 'false');

  const restoreChooser = page.waitForEvent('filechooser');
  await library.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await restoreChooser).setFiles({ name: 'workbuddy-stage6-synthetic-project-v8.jsonl',
    mimeType: 'application/x-ndjson', buffer: backup });
  const review = library.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(review).toContainText('Synthetic ThreadPack WorkBuddy Test');
  await expect(review.locator('.project-backup-preflight')).toContainText('Version 8');
  await review.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect(library.getByRole('status').filter({ hasText: 'The backup was restored and validated as a separate project.' })).toBeVisible();

  const restoredProjectId = await library.locator('.project-list-item[aria-pressed=\"true\"]').getAttribute('data-project-id');
  expect(restoredProjectId).toBeTruthy();
  expect(restoredProjectId).not.toBe(sourceHeader.projectId);

  const fileSharingSupported = await page.evaluate(() => {
    const handlePrototype = typeof FileSystemFileHandle === 'undefined' ? undefined
      : FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    return window.isSecureContext
    && typeof (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'
    && typeof (navigator.storage as StorageManager & { getDirectory?: unknown }).getDirectory === 'function'
    && typeof handlePrototype?.getFile === 'function'
    && typeof handlePrototype?.createWritable === 'function'
    && typeof handlePrototype?.queryPermission === 'function'
    && typeof handlePrototype?.requestPermission === 'function';
  });
  if (fileSharingSupported) {
    await library.getByRole('button', { name: 'Connect live local state', exact: true }).click();
    await expect(library.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  }

  const inboxChooser = page.waitForEvent('filechooser');
  await library.locator('.project-update-inbox button.button').filter({ hasText: 'Import inbox file' }).click();
  await (await inboxChooser).setFiles({ name: 'workbuddy-stage6-write-inbox.jsonl',
    mimeType: 'application/x-ndjson', buffer: inbox });

  const candidate = library.locator('.project-update-item').filter({ hasText: recorded.proposal.statement });
  await expect(candidate).toBeVisible();
  await expect(candidate).toContainText('workbuddy-stage6');
  const reviewList = library.locator('.project-update-list').filter({ hasText: recorded.proposal.statement });
  await expect(reviewList.getByRole('heading', { name: 'Candidate updates', exact: true })).toBeVisible();
  await expect(candidate).toContainText(recorded.proposal.evidenceQuote);
  await expect(candidate).toContainText(recorded.proposal.sessionId);
  await expect(candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true })).toBeVisible();
  await expect(candidate.getByRole('button', { name: 'Reject', exact: true })).toBeVisible();
  await expect(reviewList.locator('.project-update-item')).toHaveCount(1);
  await setupLocalProjectTrust(page, library);

  await candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  const auditHistory = library.locator('.project-update-list[aria-label="Update audit history"]')
    .filter({ hasText: recorded.proposal.statement });
  const viewFact = auditHistory.getByRole('button', { name: 'View linked fact', exact: true });
  await expect(viewFact).toBeVisible();
  await expect(auditHistory).toContainText('accepted');

  const acceptedFact = await page.evaluate(async ({ statement, projectId }) => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['updates', 'memory'], 'readonly');
      const records = await new Promise<{ statement: string; status: string; acceptedFactId?: string }[]>((resolve, reject) => {
        const read = transaction.objectStore('updates').getAll();
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      const proposal = records.find(record => record.statement === statement && record.status === 'accepted');
      if (!proposal?.acceptedFactId) return undefined;
      const fact = await new Promise<{ projectId: string; evidence: { sourceProjectId?: string; bindingStatus?: string }[] } | undefined>((resolve, reject) => {
        const read = transaction.objectStore('memory').get(projectId + String.fromCharCode(0) + proposal.acceptedFactId);
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      return fact ? { id: proposal.acceptedFactId, projectId: fact.projectId, evidence: fact.evidence } : undefined;
    } finally { db.close(); }
  }, { statement: recorded.proposal.statement, projectId: restoredProjectId! });
  expect(acceptedFact).toBeTruthy();
  expect(acceptedFact!.projectId).toBe(restoredProjectId);
  expect(acceptedFact!.evidence).toHaveLength(1);
  expect(acceptedFact!.evidence[0]!.sourceProjectId).toBe(sourceHeader.projectId);
  expect(acceptedFact!.evidence[0]!.bindingStatus).toBe('source_matched');
  const confirmedFact = library.locator('.memory-fact[data-fact-id="' + acceptedFact!.id + '"]');
  await expect(confirmedFact).toBeVisible();
  await expect(confirmedFact).toContainText('Confirmed');
  await expect(confirmedFact).toContainText(recorded.proposal.statement);
  if (!fileSharingSupported) return;
  await expect(library.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  const sharedBackup = await page.evaluate(async () => await (window as unknown as Window & { readSharedAuditFile: () => Promise<string> }).readSharedAuditFile());
  const sharedRecords = sharedBackup.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
    type: string;
    data?: { id?: string; status?: string; acceptedFactId?: string };
  });
  const sharedUpdate = sharedRecords.find(record => record.type === 'update' && record.data?.acceptedFactId === acceptedFact!.id)?.data;
  const sharedMemory = sharedRecords.find(record => record.type === 'memory' && record.data?.id === acceptedFact!.id)?.data;
  expect(sharedUpdate?.status).toBe('accepted');
  expect(sharedUpdate?.acceptedFactId).toBe(acceptedFact!.id);
  expect(sharedMemory?.status).toBe('confirmed');
  const backupPath = testInfo.outputPath('workbuddy-shared-project.jsonl');
  await writeFile(backupPath, sharedBackup, 'utf8');
  const script = `import { runMcpServer } from ${JSON.stringify(new URL('../../cli/mcp-server.ts', import.meta.url).href)}; await runMcpServer(process.argv.slice(1), 'test');`;
  const request = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
    name: 'threadpack_project_context', arguments: { query: recorded.proposal.statement, budget: 4000 },
  } }) + '\n';
  const mcp = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, '--', '--backup', backupPath], {
    cwd: resolve('.'), encoding: 'utf8', input: request, timeout: 30_000,
  });
  expect(mcp.status, mcp.stderr).toBe(0);
  const context = JSON.parse(mcp.stdout.trim()) as { result?: { structuredContent?: { facts?: { id: string; statement: string; status: string; evidence: { sourceProjectId?: string; bindingStatus?: string }[] }[] } } };
  const sharedFact = context.result?.structuredContent?.facts?.find(fact => fact.id === acceptedFact!.id);
  expect(sharedFact?.statement).toBe(recorded.proposal.statement);
  expect(sharedFact?.status).toBe('confirmed');
  expect(sharedFact?.evidence[0]?.sourceProjectId).toBe(sourceHeader.projectId);
  expect(sharedFact?.evidence[0]?.bindingStatus).toBe('source_matched');
});
