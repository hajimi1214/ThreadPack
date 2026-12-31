import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { issueMcpClient } from '../../cli/mcp-client-registry';
import {
  PROJECT_BACKUP_CHAIN_SEED, digestProjectBackupRecord, emptyBackupRecordCounts,
  extendProjectBackupRecordChain, incrementBackupRecordCount,
} from '../../src/projects/backup-format';
import { createTestMcpRegistryPath } from './helpers/mcp-client-registry';
import { setupLocalProjectTrust } from './helpers/project-trust';
import { acceptProjectUpdate, rejectProjectUpdate } from './helpers/project-update-review';

test.use({ serviceWorkers: 'block' });

async function openProjectMemory(page: Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

async function confirmBackupRestore(dialog: Locator) {
  const preview = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  const restoreButton = preview.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restoreButton).toBeEnabled();
  await restoreButton.click();
}

async function readRestoreStage(page: import('@playwright/test').Page, sourceChainHash: string) {
  const project = await page.evaluate(async hash => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['projects'], 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      const request = transaction.objectStore('projects').getAll();
      const projects = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await done;
      return projects.find(candidate => candidate.restoreSourceChainHash === hash && typeof candidate.restoringSince === 'number');
    } finally { db.close(); }
  }, sourceChainHash);
  if (!project) return undefined;
  const counts = await page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const storeNames = ['sessions', 'revisions', 'memory', 'updates', 'claims', 'projectTrust', 'trustEvents'];
      const transaction = db.transaction(storeNames, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      const requests = storeNames.map(name => name === 'projectTrust'
        ? transaction.objectStore(name).getAllKeys(IDBKeyRange.only(id))
        : transaction.objectStore(name).index('projectId').getAllKeys(IDBKeyRange.only(id)));
      const values = await Promise.all(requests.map(item => new Promise<IDBValidKey[]>((resolve, reject) => {
        item.onsuccess = () => resolve(item.result);
        item.onerror = () => reject(item.error);
      })));
      await done;
      return Object.fromEntries(storeNames.map((name, index) => [name, values[index]!.length]));
    } finally { db.close(); }
  }, project.id);
  return { project, counts };
}

async function readProjectRowCounts(page: Page, projectId: string) {
  return page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const names = ['projects', 'sessions', 'revisions', 'memory', 'updates', 'claims', 'projectTrust', 'trustEvents'];
      const transaction = db.transaction(names, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      const requests = names.map(name => name === 'projects' || name === 'projectTrust'
        ? transaction.objectStore(name).getAll(IDBKeyRange.only(id))
        : transaction.objectStore(name).index('projectId').getAll(IDBKeyRange.only(id)));
      const values = await Promise.all(requests.map(item => new Promise<unknown[]>((resolve, reject) => {
        item.onsuccess = () => resolve(item.result);
        item.onerror = () => reject(item.error);
      })));
      await done;
      const project = values[0]![0] as { migrationHistory?: unknown[] } | undefined;
      return { ...Object.fromEntries(names.map((name, index) => [name, values[index]!.length])),
        migrations: project?.migrationHistory?.length ?? 0 };
    } finally { db.close(); }
  }, projectId);
}

async function readUpdateStatus(page: Page, projectId: string, proposalId: string): Promise<string | undefined> {
  return page.evaluate(async ({ projectId, proposalId }) => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(['updates'], 'readonly');
      const update = await new Promise<{ status?: string } | undefined>((resolve, reject) => {
        const get = transaction.objectStore('updates').get(`${projectId}\0${proposalId}`);
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => reject(get.error);
      });
      return update?.status;
    } finally {
      database.close();
    }
  }, { projectId, proposalId });
}

test('MCP task claims and results flow through shared project review', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    const testWindow = window as Window & {
      showSaveFilePicker?: () => Promise<FileSystemFileHandle>;
      showOpenFilePicker?: () => Promise<FileSystemFileHandle[]>;
      readProjectFile?: () => Promise<string>;
      setInboxFile?: (text: string) => Promise<void>;
    };
    const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> };
    const handlePrototype = typeof FileSystemFileHandle === 'undefined' ? undefined : FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    if (typeof testWindow.showSaveFilePicker !== 'function' || typeof storage.getDirectory !== 'function'
      || typeof handlePrototype?.getFile !== 'function' || typeof handlePrototype.createWritable !== 'function'
      || typeof handlePrototype.queryPermission !== 'function' || typeof handlePrototype.requestPermission !== 'function') return;
    testWindow.showSaveFilePicker = async () => (await storage.getDirectory!()).getFileHandle('coordination-project.jsonl', { create: true });
    testWindow.showOpenFilePicker = async () => [await (await storage.getDirectory!()).getFileHandle('coordination-inbox.jsonl', { create: true })];
    testWindow.readProjectFile = async () => (await (await storage.getDirectory!()).getFileHandle('coordination-project.jsonl')).getFile().then(file => file.text());
    testWindow.setInboxFile = async text => {
      const handle = await (await storage.getDirectory!()).getFileHandle('coordination-inbox.jsonl', { create: true });
      const writer = await handle.createWritable();
      await writer.write(text);
      await writer.close();
    };
  });

  await page.goto('/');
  const supported = await page.evaluate(() => {
    const handlePrototype = typeof FileSystemFileHandle === 'undefined' ? undefined : FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    return window.isSecureContext && typeof (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'
      && typeof (navigator.storage as StorageManager & { getDirectory?: unknown }).getDirectory === 'function'
      && typeof handlePrototype?.getFile === 'function' && typeof handlePrototype.createWritable === 'function'
      && typeof handlePrototype.queryPermission === 'function' && typeof handlePrototype.requestPermission === 'function';
  });
  if (!supported) test.skip(true, 'This environment does not expose secure local file sharing.');

  const source = JSON.stringify({ id: 'coordination-session', title: 'Backup recovery work', messages: [
    { id: 'task-instruction', role: 'user', content: 'Verify project backup restoration.' },
    { id: 'task-result-message', role: 'assistant', content: 'Restore fixture verification completed successfully.' },
  ] });
  await page.getByLabel('Import file', { exact: true }).setInputFiles({ name: 'coordination.json', mimeType: 'application/json', buffer: Buffer.from(source) });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Coordination project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('Backup recovery work');
  await setupLocalProjectTrust(page, library);
  await library.getByRole('button', { name: 'Connect live local state', exact: true }).click();
  await expect(library.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  await library.getByRole('button', { name: 'Connect inbox', exact: true }).click();
  await expect(library.getByLabel('AI update inbox')).toContainText('coordination-inbox.jsonl');

  await library.getByRole('button', { name: 'Add fact', exact: true }).click();
  const memoryForm = library.locator('.memory-form');
  await memoryForm.locator('select').nth(0).selectOption('task');
  await memoryForm.locator('select').nth(1).selectOption('in-progress');
  await memoryForm.locator('input').nth(0).fill('Backup recovery');
  await memoryForm.locator('textarea').nth(0).fill('Verify project backup restoration.');
  await memoryForm.getByRole('button', { name: 'Confirm and save', exact: true }).click();
  await expect(library.locator('.memory-fact').filter({ hasText: 'Verify project backup restoration.' })).toContainText('Signed by this project’s local trusted key');
  await expect.poll(async () => page.evaluate(async statement => {
    const contents = await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile();
    return contents.split(/\r?\n/).filter(Boolean).some(line => {
      const record = JSON.parse(line) as { type: string; data?: { statement?: string; status?: string } };
      return record.type === 'memory' && record.data?.statement === statement && record.data.status === 'confirmed';
    });
  }, 'Verify project backup restoration.'),
  { timeout: 30_000 }).toBe(true);

  const statePath = testInfo.outputPath('coordination-project.jsonl');
  const inboxPath = testInfo.outputPath('coordination-inbox.jsonl');
  const registryPath = await createTestMcpRegistryPath(testInfo, 'coordination-client-registry.json');
  await writeFile(inboxPath, '', 'utf8');
  const initialState = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
  await writeFile(statePath, initialState, 'utf8');
  const projectRecord = initialState.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { type: string; projectId?: string })
    .find(record => record.type === 'threadpack_project');
  expect(projectRecord?.projectId).toBeTruthy();
  const registration = await issueMcpClient({
    registryPath,
    id: 'codex-local',
    projectId: projectRecord!.projectId!,
    allowCandidateUpdates: true,
    allowTaskCoordination: true,
  });
  const script = `import { runMcpServer } from ${JSON.stringify(new URL('../../cli/mcp-server.ts', import.meta.url).href)}; await runMcpServer(process.argv.slice(1), 'test');`;
  async function callTool(name: string, args: Record<string, unknown> = {}, syncInbox = true) {
    const state = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
    await writeFile(statePath, state, 'utf8');
    const input = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) + '\n';
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, '--',
      '--backup', statePath, '--inbox', inboxPath, '--client-id', 'codex-local', '--project-id', projectRecord!.projectId!,
      '--client-registry', registryPath, '--client-token-env', 'THREADPACK_COORDINATION_TEST_TOKEN',
      '--allow-candidate-updates', '--allow-task-coordination'], {
      cwd: resolve('.'), encoding: 'utf8', input,
      env: { ...process.env, THREADPACK_COORDINATION_TEST_TOKEN: registration.token },
    });
    expect(result.status, result.stderr).toBe(0);
    const response = JSON.parse(result.stdout.trim()) as { error?: { message: string }; result?: { structuredContent?: Record<string, unknown> } };
    expect(response.error, result.stderr).toBeUndefined();
    if (syncInbox) {
      await page.evaluate(async text => await (window as unknown as { setInboxFile: (value: string) => Promise<void> }).setInboxFile(text), await readFile(inboxPath, 'utf8'));
    }
    return response.result?.structuredContent ?? {};
  }

  const available = await callTool('threadpack_project_tasks');
  const tasks = available.tasks as { id: string; activeClaim: unknown }[];
  expect(tasks).toHaveLength(1);
  expect(tasks[0]!.activeClaim).toBeNull();
  const taskId = tasks[0]!.id;
  await page.clock.install();
  const lease = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-claim-backup', action: 'claim', taskId, leaseSeconds: 60,
  });
  await page.clock.fastForward(2_000);
  expect(lease.status).toBe('recorded');
  expect(lease.clientIdentityVerified).toBe(false);
  const coordination = library.getByLabel('AI task coordination');
  await expect(coordination).toContainText('codex-local', { timeout: 30_000 });
  await expect(coordination).toContainText('Claim active');
  await expect(coordination).toContainText('Waiting for a task result from this client');
  await page.clock.fastForward(65_000);
  await expect(coordination).toContainText('Claim expired', { timeout: 10_000 });
  const expiredRelease = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-release-expired-backup', action: 'release', claimId: lease.claimId,
  });
  await page.clock.fastForward(2_000);
  expect(expiredRelease.status).toBe('recorded');
  const reclaimed = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-reclaim-backup', action: 'claim', taskId, leaseSeconds: 300,
  });
  await page.clock.fastForward(2_000);
  expect(reclaimed.status).toBe('recorded');
  expect(reclaimed.claimId).not.toBe(lease.claimId);
  await expect(coordination).toContainText('Claim active', { timeout: 30_000 });
  const activeLease = reclaimed;
  await page.clock.resume();
  const renewal = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-renew-backup', action: 'renew', claimId: activeLease.claimId,
  });
  expect(renewal.status).toBe('recorded');
  await expect(coordination).toContainText('Earlier claim event superseded');
  await expect(coordination).toContainText('Claim active');
  await expect(coordination).not.toContainText('Claim expired');

  const records = (await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile()))
    .split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { type: string; data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string } });
  const session = records.find(record => record.type === 'session')!.data!;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session.id && record.data?.version === session.currentVersion)!.data!;
  const resultMessage = revision.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes('Restore fixture verification completed successfully.'))!;
  await callTool('threadpack_project_submit_update', {
    idempotencyKey: 'codex-backup-result', sessionId: session.id, sessionVersion: session.currentVersion,
    messageId: resultMessage.id, evidenceQuote: 'Restore fixture verification completed successfully.', category: 'task',
    taskId, claimId: activeLease.claimId, taskState: 'done', topic: 'Backup recovery',
    statement: 'The backup restore completed successfully.',
  }, false);
  const originalInbox = await readFile(inboxPath, 'utf8');
  const submitted = originalInbox.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
    type: string; proposal?: Record<string, unknown>;
  }).find(record => record.type === 'threadpack_update')?.proposal;
  expect(submitted?.taskRevision).toEqual(expect.any(Number));
  const staleIdempotencyKey = 'codex-backup-stale-result';
  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const staleProposal = { ...submitted!, idempotencyKey: staleIdempotencyKey,
    id: 'mcp-' + digest(JSON.stringify([submitted!.projectId, submitted!.client, staleIdempotencyKey])).slice(0, 40),
    taskRevision: (submitted!.taskRevision as number) - 1, taskState: 'in-progress',
    statement: 'A result submitted for an older task revision.', createdAt: Date.now() };
  const rejectedIdempotencyKey = 'codex-backup-rejected-result';
  const rejectedProposal = { ...submitted!, idempotencyKey: rejectedIdempotencyKey,
    id: 'mcp-' + digest(JSON.stringify([submitted!.projectId, submitted!.client, rejectedIdempotencyKey])).slice(0, 40),
    taskState: 'done', statement: 'A result explicitly rejected by the reviewer.', createdAt: Date.now() };
  expect(staleProposal.taskRevision).toBeGreaterThan(0);
  expect(staleProposal.taskRevision).not.toBe(submitted!.taskRevision);
  const staleLine = JSON.stringify({ type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(staleProposal)), proposal: staleProposal });
  const rejectedLine = JSON.stringify({ type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(rejectedProposal)), proposal: rejectedProposal });
  await writeFile(inboxPath, `${originalInbox.trimEnd()}\n${staleLine}\n${rejectedLine}\n`, 'utf8');
  await page.evaluate(async text => await (window as unknown as { setInboxFile: (value: string) => Promise<void> }).setInboxFile(text), await readFile(inboxPath, 'utf8'));
  const candidate = library.locator('.project-update-item').filter({ hasText: 'The backup restore completed successfully.' });
  await expect(candidate).toContainText('The backup restore completed successfully.', { timeout: 30_000 });
  await expect(candidate).toContainText('Current linked task: In progress · submitted update: Done');
  const staleCandidate = library.locator('.project-update-item').filter({ hasText: 'A result submitted for an older task revision.' });
  await expect(staleCandidate).toBeVisible({ timeout: 30_000 });
  await expect(coordination).toContainText('Task changed after this update was submitted');
  const rejectedCandidate = library.locator('.project-update-item').filter({ hasText: 'A result explicitly rejected by the reviewer.' });
  await expect(rejectedCandidate).toBeVisible({ timeout: 30_000 });
  await staleCandidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  const staleConfirmation = staleCandidate.locator('.project-update-accept-confirmation');
  await staleConfirmation.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  const staleProposalId = staleProposal.id;
  const rejectedProposalId = rejectedProposal.id;
  const projectId = submitted!.projectId as string;
  await expect.poll(() => readUpdateStatus(page, projectId, staleProposalId)).toBe('pending');
  await rejectProjectUpdate(rejectedCandidate);
  await expect.poll(() => readUpdateStatus(page, projectId, rejectedProposalId)).toBe('rejected');
  const taskBeforeAcceptanceSnapshot = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
  const taskBeforeAcceptance = taskBeforeAcceptanceSnapshot.split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: Record<string, unknown> })
    .find(record => record.type === 'memory' && record.data?.id === taskId)?.data;
  expect(taskBeforeAcceptance?.taskState).toBe('in-progress');
  await candidate.getByRole('button', { name: 'Edit candidate', exact: true }).click();
  const candidateEdit = candidate.locator('.project-update-edit');
  const evidenceReference = candidateEdit.getByRole('textbox', { name: 'File path or result reference', exact: true });
  const evidenceQuote = candidateEdit.getByRole('textbox', { name: 'Exact excerpt', exact: true });
  await expect(evidenceReference).toHaveCount(1);
  await expect(evidenceQuote).toHaveCount(1);
  await candidateEdit.getByRole('button', { name: 'Save edit', exact: true }).click();
  await acceptProjectUpdate(candidate);
  const originalFact = library.locator('.memory-fact:has(> p:text-is("Verify project backup restoration."))');
  await expect(originalFact).toContainText('Signed by this project’s local trusted key');
  const acceptedSnapshotText = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
  const acceptedSnapshot = acceptedSnapshotText.split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: Record<string, unknown> });
  const acceptedTask = acceptedSnapshot.find(record => record.type === 'memory' && record.data?.id === taskId)?.data;
  expect(acceptedTask?.id).toBe(taskId);
  expect(acceptedTask?.topic).toBe(taskBeforeAcceptance?.topic);
  expect(acceptedTask?.statement).toBe(taskBeforeAcceptance?.statement);
  expect(acceptedTask?.taskState).toBe('done');
  expect(acceptedTask?.revision).toBe((taskBeforeAcceptance?.revision as number) + 1);
  expect((acceptedTask?.evidence as Record<string, unknown>[]).length).toBe((taskBeforeAcceptance?.evidence as unknown[]).length + 1);
  expect((acceptedTask?.evidence as Record<string, unknown>[]).some(item => item.proposalId === submitted?.id)).toBe(true);
  const acceptedUpdate = acceptedSnapshot.find(record => record.type === 'update' && record.data?.id === submitted?.id)?.data;
  expect(acceptedUpdate?.status).toBe('accepted');
  expect(acceptedUpdate?.acceptedFactId).toBe(taskId);
  expect(acceptedSnapshot.filter(record => record.type === 'memory' && record.data?.category === 'task'
    && record.data?.topic === taskBeforeAcceptance?.topic)).toHaveLength(1);
  expect(acceptedSnapshot.find(record => record.type === 'update' && record.data?.id === submitted?.id)?.data?.acceptedFactId).toBe(taskId);
  expect(acceptedSnapshot.some(record => record.type === 'memory' && record.data?.statement === submitted?.statement)).toBe(false);
  const acceptedTaskEvent = acceptedSnapshot.find(record => record.type === 'trust_event'
    && (record.data?.event as { details?: Record<string, unknown> } | undefined)?.details?.taskResultProposalId === submitted?.id)?.data?.event as {
      subjectId?: string; subjectVersion?: number; details?: Record<string, unknown>;
    } | undefined;
  expect(acceptedTaskEvent?.subjectId).toBe(taskId);
  expect(acceptedTaskEvent?.subjectVersion).toBe(acceptedTask?.revision);
  expect(acceptedTaskEvent?.details?.taskState).toBe('done');
  expect(acceptedTaskEvent?.details?.submittedTaskRevision).toBe(taskBeforeAcceptance?.revision);
  await expect(coordination).toContainText('Task is not currently claimable; lease remains until release or expiry');
  await expect(coordination).not.toContainText('Claim expired');
  const released = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-release-backup', action: 'release', claimId: activeLease.claimId,
  }, false);
  expect(released.status).toBe('recorded');
  await page.evaluate(async text => await (window as unknown as { setInboxFile: (value: string) => Promise<void> }).setInboxFile(text), await readFile(inboxPath, 'utf8'));
  await library.getByRole('button', { name: 'Check inbox', exact: true }).click();
  await expect(coordination).toContainText('Claim released');
  await expect.poll(async () => {
    const snapshot = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
    return snapshot.split(/\r?\n/).filter(Boolean).some(line => {
      const record = JSON.parse(line) as { type: string; data?: { action?: string; claimId?: string } };
      return record.type === 'claim' && record.data?.action === 'released' && record.data.claimId === activeLease.claimId;
    });
  }, { timeout: 30_000 }).toBe(true);
  await expect(library.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  const shared = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
  const sharedRecords = shared.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { type: string; data?: { action?: string; taskId?: string; claimId?: string; status?: string; statement?: string } });
  expect(sharedRecords.some(record => record.type === 'claim' && record.data?.action === 'claimed' && record.data.taskId === taskId)).toBe(true);
  expect(sharedRecords.some(record => record.type === 'claim' && record.data?.action === 'released' && record.data.claimId === activeLease.claimId),
    JSON.stringify(sharedRecords.filter(record => record.type === 'claim').map(record => record.data))).toBe(true);
  expect(sharedRecords.some(record => record.type === 'update' && record.data?.status === 'accepted' && record.data.statement === 'The backup restore completed successfully.')).toBe(true);
  await expect(coordination).toContainText('Claim released');
  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  const backupRecords = (await readFile(backupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { action?: string; claimId?: string } });
  expect(backupRecords.filter(record => record.type === 'claim').map(record => record.data?.action))
    .toEqual(['claimed', 'released', 'claimed', 'renewed', 'released']);
  const restoreChooser = page.waitForEvent('filechooser');
  await library.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await restoreChooser).setFiles(backupPath!);
  const restorePreview = library.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await restorePreview.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect(library.locator('.project-list-item')).toHaveCount(2);
  await library.locator('.project-list-item').last().click();
  await expect(library.getByLabel('AI task coordination')).toContainText('Claim released');
  await expect(library.getByLabel('AI task coordination')).toContainText('Earlier claim event superseded');
  await expect(library.getByLabel('AI task coordination')).not.toContainText('Claim expired');

  const fullBackupRecords = (await readFile(backupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as Record<string, unknown>);
  const backupHeader = fullBackupRecords[0] as { project: { summary: string } };
  backupHeader.project.summary = 'A distinct interrupted restore candidate.';
  const resumeManifest = fullBackupRecords.at(-1)! as Record<string, unknown>;
  let sourceChainHash = PROJECT_BACKUP_CHAIN_SEED;
  const resumeRecordCounts = emptyBackupRecordCounts();
  for (const record of fullBackupRecords.slice(0, -1)) {
    sourceChainHash = await extendProjectBackupRecordChain(sourceChainHash, await digestProjectBackupRecord(record));
    if (record.type !== 'threadpack_project') incrementBackupRecordCount(resumeRecordCounts, String(record.type));
  }
  resumeManifest.recordCount = fullBackupRecords.length - 1;
  resumeManifest.recordChainHash = sourceChainHash;
  resumeManifest.recordCounts = resumeRecordCounts;
  const resumableBackupContents = `${fullBackupRecords.map(record => JSON.stringify(record)).join('\n')}\n`;
  const lastTrustEventIndex = fullBackupRecords.reduce((last, record, index) => record.type === 'trust_event' ? index : last, -1);
  expect(lastTrustEventIndex).toBeGreaterThan(0);
  const pauseBeforeRecord = lastTrustEventIndex + 1;
  const expectedCounts = {
    sessions: resumeRecordCounts.session, revisions: resumeRecordCounts.revision, memory: resumeRecordCounts.memory,
    updates: resumeRecordCounts.update, claims: resumeRecordCounts.claim, projectTrust: resumeRecordCounts.trust_state,
    trustEvents: resumeRecordCounts.trust_event,
  };
  const publishedIds = (await library.locator('.project-list-item').evaluateAll(items => items
    .map(item => item.getAttribute('data-project-id')).filter((id): id is string => !!id))).sort();
  const interruptedPage = await page.context().newPage();
  const backupFileName = backupPath!.split(/[\\/]/).at(-1)!;
  await interruptedPage.addInitScript(({ expectedFileName, pauseBefore }: { expectedFileName: string; pauseBefore: number }) => {
    const testWindow = window as Window & { __restoreV9Pause?: boolean };
    const originalStream = Blob.prototype.stream;
    let selectedStreamCount = 0;
    Blob.prototype.stream = function () {
      if (!(this instanceof File) || this.name !== expectedFileName) return originalStream.call(this);
      selectedStreamCount++;
      if (selectedStreamCount !== 2) return originalStream.call(this);
      const source = this;
      let lines: string[] = [];
      let index = 0;
      const loaded = source.text().then(text => { lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []; });
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          await loaded;
          if (index === pauseBefore) {
            testWindow.__restoreV9Pause = true;
            await new Promise<void>(() => {});
          }
          if (index >= lines.length) { controller.close(); return; }
          controller.enqueue(new TextEncoder().encode(lines[index++]!));
        },
      });
    };
  }, { expectedFileName: backupFileName, pauseBefore: pauseBeforeRecord });
  await interruptedPage.goto('/');
  const interruptedLibrary = await openProjectMemory(interruptedPage);
  const interruptedChooser = interruptedPage.waitForEvent('filechooser');
  await interruptedLibrary.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await interruptedChooser).setFiles({ name: backupFileName, mimeType: 'application/x-ndjson', buffer: Buffer.from(resumableBackupContents) });
  const interruptedPreview = interruptedLibrary.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await interruptedPreview.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect.poll(() => interruptedPage.evaluate(() =>
    (window as Window & { __restoreV9Pause?: boolean }).__restoreV9Pause === true), { timeout: 30_000 }).toBe(true);
  const stagedV9 = await readRestoreStage(interruptedPage, sourceChainHash);
  expect(stagedV9).toBeTruthy();
  expect(stagedV9?.project.restoreCheckpointRecordCount).toBe(pauseBeforeRecord);
  expect(stagedV9?.counts).toMatchObject(expectedCounts);
  await interruptedPage.close();

  const interruptedAt = await page.evaluate(() => Date.now());
  const retryPage = await page.context().newPage();
  await retryPage.addInitScript((now: number) => { Date.now = () => now; }, interruptedAt + 3 * 60 * 1000);
  await retryPage.goto('/');
  const retryLibrary = await openProjectMemory(retryPage);
  const retryChooser = retryPage.waitForEvent('filechooser');
  await retryLibrary.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await retryChooser).setFiles({ name: backupFileName, mimeType: 'application/x-ndjson', buffer: Buffer.from(resumableBackupContents) });
  await confirmBackupRestore(retryLibrary);
  await expect(retryLibrary.locator('.project-list-item')).toHaveCount(3);
  const resumedProjectId = stagedV9!.project.id as string;
  await expect(retryLibrary.locator(`.project-list-item[data-project-id="${resumedProjectId}"]`)).toBeVisible();
  const publishedIdsAfterResume = (await retryLibrary.locator('.project-list-item').evaluateAll(items => items
    .map(item => item.getAttribute('data-project-id')).filter((id): id is string => !!id))).sort();
  expect(publishedIdsAfterResume).toEqual([...publishedIds, resumedProjectId].sort());
  await expect(retryPage.locator('.toast')).toContainText('Interrupted restore resumed and completed.');
  expect(await readProjectRowCounts(retryPage, resumedProjectId)).toMatchObject({
    sessions: resumeRecordCounts.session, revisions: resumeRecordCounts.revision, memory: resumeRecordCounts.memory,
    updates: resumeRecordCounts.update, claims: resumeRecordCounts.claim, projectTrust: 1,
    trustEvents: resumeRecordCounts.trust_event, migrations: 1,
  });
  expect(await readRestoreStage(retryPage, sourceChainHash)).toBeUndefined();
  await retryPage.close();
});
