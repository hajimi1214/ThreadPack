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

test('an open project library refreshes a task claim when its lease expires without inbox polling', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'lease-expiry.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'lease-expiry-session', title: 'Lease expiry',
      messages: [{ id: 'lease-expiry-message', role: 'user', content: 'Track the backup verification task.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  const library = await openProjectMemory(page);
  await library.getByLabel('Project name', { exact: true }).fill('Lease expiry project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('Lease expiry');
  await setupLocalProjectTrust(page, library);

  await library.getByRole('button', { name: 'Add fact', exact: true }).click();
  const memoryForm = library.locator('.memory-form');
  await memoryForm.locator('select').nth(0).selectOption('task');
  await memoryForm.locator('select').nth(1).selectOption('in-progress');
  await memoryForm.locator('input').nth(0).fill('Backup verification');
  await memoryForm.locator('textarea').nth(0).fill('Track the backup verification task.');
  await memoryForm.getByRole('button', { name: 'Confirm and save', exact: true }).click();
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: 'Track the backup verification task.' }))
    .toContainText('Signed by this project’s local trusted key');

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const originalBackupPath = await (await backupDownload).path();
  expect(originalBackupPath).toBeTruthy();
  const originalBackup = await readFile(originalBackupPath!, 'utf8');
  const originalRecords = originalBackup.trim().split(/\r?\n/).map(line => JSON.parse(line) as Record<string, unknown>);
  const header = originalRecords[0] as { projectId?: string; claimCount?: number };
  const projectId = header.projectId;
  const taskRecord = originalRecords.find(record => record.type === 'memory'
    && (record.data as { statement?: string } | undefined)?.statement === 'Track the backup verification task.');
  const taskId = (taskRecord?.data as { id?: string } | undefined)?.id;
  expect(projectId).toBeTruthy();
  expect(taskId).toBeTruthy();

  const backupPath = testInfo.outputPath('lease-expiry-mcp-backup.jsonl');
  const inboxPath = testInfo.outputPath('lease-expiry-mcp-inbox.jsonl');
  const registryPath = await createTestMcpRegistryPath(testInfo, 'lease-expiry-client-registry.json');
  await writeFile(backupPath, originalBackup, 'utf8');
  await writeFile(inboxPath, '', 'utf8');
  const registration = await issueMcpClient({
    registryPath, id: 'lease-expiry-client', projectId: projectId!,
    allowCandidateUpdates: false, allowTaskCoordination: true,
  });
  const script = `import { runMcpServer } from ${JSON.stringify(new URL('../../cli/mcp-server.ts', import.meta.url).href)}; await runMcpServer(process.argv.slice(1), 'test');`;
  const claimInput = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
    name: 'threadpack_project_claim_task', arguments: {
      idempotencyKey: 'lease-expiry-claim', action: 'claim', taskId, leaseSeconds: 300,
    },
  } }) + '\n';
  const claimResult = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, '--',
    '--backup', backupPath, '--inbox', inboxPath, '--client-id', 'lease-expiry-client',
    '--project-id', projectId!, '--client-registry', registryPath,
    '--client-token-env', 'THREADPACK_LEASE_EXPIRY_TOKEN', '--allow-task-coordination'], {
    cwd: resolve('.'), encoding: 'utf8', input: claimInput,
    env: { ...process.env, THREADPACK_LEASE_EXPIRY_TOKEN: registration.token },
  });
  expect(claimResult.status, claimResult.stderr).toBe(0);
  const claimResponse = JSON.parse(claimResult.stdout.trim()) as {
    result?: { structuredContent?: { status?: string } };
  };
  expect(claimResponse.result?.structuredContent?.status).toBe('recorded');
  const claimInboxRecord = JSON.parse((await readFile(inboxPath, 'utf8')).trim()) as {
    event: { id: string; projectId: string; claimId: string; taskId: string; client: string; idempotencyKey: string;
      action: string; createdAt: number; leaseSeconds: number; expiresAt: number };
  };
  const claimEvent = claimInboxRecord.event;
  expect(claimEvent.action).toBe('claimed');
  expect(claimEvent.expiresAt).toBeGreaterThan(claimEvent.createdAt);

  const claimRecordData = { ...claimEvent };
  const claimRecord = {
    type: 'claim', fingerprint: createHash('sha256').update(JSON.stringify(claimRecordData)).digest('hex'),
    data: claimRecordData,
  };
  header.claimCount = 1;
  const recordsBeforeManifest = originalRecords.slice(0, -1);
  recordsBeforeManifest.push(claimRecord);
  let recordChain = PROJECT_BACKUP_CHAIN_SEED;
  const recordCounts = emptyBackupRecordCounts();
  for (const record of recordsBeforeManifest) {
    recordChain = await extendProjectBackupRecordChain(recordChain, await digestProjectBackupRecord(record));
    if (record.type !== 'threadpack_project') incrementBackupRecordCount(recordCounts, String(record.type));
  }
  const manifest = originalRecords.at(-1) as { recordCount?: number; recordChainHash?: string; recordCounts?: typeof recordCounts };
  manifest.recordCount = recordsBeforeManifest.length;
  manifest.recordChainHash = recordChain;
  manifest.recordCounts = recordCounts;
  const backupWithClaim = `${[...recordsBeforeManifest, manifest].map(record => JSON.stringify(record)).join('\n')}\n`;

  const restoreChooser = page.waitForEvent('filechooser');
  await library.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await restoreChooser).setFiles({
    name: 'lease-expiry-mcp-backup.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backupWithClaim),
  });
  await confirmBackupRestore(library);
  await expect(library.locator('.project-list-item')).toHaveCount(2);
  const projectIds = await library.locator('.project-list-item').evaluateAll(items =>
    items.map(item => item.getAttribute('data-project-id')).filter((id): id is string => !!id));
  const restoredProjectId = projectIds.find(id => id !== projectId);
  expect(restoredProjectId).toBeTruthy();
  const coordination = page.locator('.project-library .project-update-list').first();
  await expect(coordination).toContainText('Claim active');
  const actionLocales = [
    { label: 'English', claimed: 'Claim created', renewed: 'Lease renewed', released: 'Release recorded' },
    { label: '简体中文', claimed: '已发起认领', renewed: '租约已续期', released: '已记录释放' },
    { label: '日本語', claimed: '担当を開始', renewed: 'リースを更新', released: '解除を記録' },
    { label: 'Français', claimed: 'Réclamation créée', renewed: 'Bail renouvelé', released: 'Libération enregistrée' },
    { label: 'Español', claimed: 'Reclamación creada', renewed: 'Arrendamiento renovado', released: 'Liberación registrada' },
  ];
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  for (const locale of actionLocales) {
    await languagePicker.selectOption({ label: locale.label });
    await expect(coordination).toContainText(locale.claimed);
  }
  await languagePicker.selectOption({ label: 'English' });

  await library.locator(`.project-list-item[data-project-id="${projectId}"]`).click();
  await page.clock.install({ time: new Date(claimEvent.expiresAt - 1000) });
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const restoredProjectButton = library.locator(`.project-list-item[data-project-id="${restoredProjectId}"]`);
  const restoredProjectName = await restoredProjectButton.locator('strong').innerText();
  await restoredProjectButton.focus();
  await restoredProjectButton.press('Enter');
  await expect(library.locator('.project-list [role="status"][aria-live="polite"][aria-atomic="true"]'))
    .toContainText(restoredProjectName);
  await expect(library.locator('.project-update-list').first()).toContainText('Claim active');
  await page.clock.fastForward(2_000);
  await expect(coordination).toContainText('Claim expired');
  await expect(coordination).not.toContainText('Claim active');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
});

test('an uncoordinated task opens its project shared-file setup and becomes claimable after connection', async ({ page }) => {
  await page.addInitScript(() => {
    const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> };
    if (typeof storage.getDirectory !== 'function') return;
    const getDirectory = storage.getDirectory.bind(storage);
    const testWindow = window as Window & {
      showSaveFilePicker?: () => Promise<FileSystemFileHandle>;
      readTaskClaimBackup?: () => Promise<string>;
      holdTaskClaimWrite?: boolean;
      taskClaimWriteStarted?: boolean;
      releaseTaskClaimWrite?: () => void;
    };
    const originalCreateWritable = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = async function (...args) {
      const writable = await originalCreateWritable.apply(this, args);
      return new Proxy(writable, {
        get(target, property, receiver) {
          if (property === 'close') return async (...closeArgs: Parameters<FileSystemWritableFileStream['close']>) => {
            if (testWindow.holdTaskClaimWrite) {
              testWindow.holdTaskClaimWrite = false;
              testWindow.taskClaimWriteStarted = true;
              await new Promise<void>(resolve => { testWindow.releaseTaskClaimWrite = resolve; });
            }
            return Reflect.apply(target.close, target, closeArgs);
          };
          const value = Reflect.get(target, property, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    testWindow.showSaveFilePicker = async () => {
      const handle = await (await getDirectory()).getFileHandle(`task-claim-shared-${crypto.randomUUID()}.jsonl`, { create: true });
      testWindow.readTaskClaimBackup = async () => await (await handle.getFile()).text();
      return handle;
    };
  });
  await page.goto('/');
  const supported = await page.evaluate(() => {
    const storage = navigator.storage as StorageManager & { getDirectory?: unknown };
    const handle = typeof FileSystemFileHandle === 'undefined' ? undefined : FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    return window.isSecureContext && typeof storage.getDirectory === 'function'
      && typeof (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'
      && typeof handle?.getFile === 'function' && typeof handle.createWritable === 'function'
      && typeof handle.queryPermission === 'function' && typeof handle.requestPermission === 'function';
  });
  if (!supported) test.skip(true, 'This environment does not expose secure local file sharing.');

  const library = await openProjectMemory(page);
  await library.getByLabel('Project name', { exact: true }).fill('Task setup shortcut project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await setupLocalProjectTrust(page, library);
  await library.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = library.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('task');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('input').nth(0).fill('Shared setup');
  await form.locator('textarea').nth(0).fill('Connect shared state before claiming this task.');
  await form.getByRole('button', { name: 'Confirm and save', exact: true }).click();

  const task = library.locator('.memory-fact.confirmed').filter({ hasText: 'Connect shared state before claiming this task.' });
  await expect(task.getByRole('status')).toContainText('Connect a writable shared project backup');
  const setup = task.getByRole('button', { name: 'Set up shared project file', exact: true });
  await setup.click();

  const sharedState = library.locator('.project-shared-state').first();
  await expect(sharedState).toBeFocused();
  await sharedState.getByRole('button', { name: 'Connect live local state', exact: true }).click();
  await expect(sharedState).toContainText('Shared file is current', { timeout: 30_000 });
  await library.getByRole('button', { name: 'Tasks', exact: true }).click();
  const duration = library.getByLabel('Task claim duration', { exact: true });
  await expect(duration).toHaveValue('300');
  await duration.selectOption('600');
  const claimButton = task.getByRole('button', { name: 'Claim locally (10 min)', exact: true });
  await expect(claimButton).toBeVisible();
  await page.evaluate(() => { (window as Window & { holdTaskClaimWrite?: boolean }).holdTaskClaimWrite = true; });
  await claimButton.click();
  try {
    await expect.poll(() => page.evaluate(() => (window as Window & { taskClaimWriteStarted?: boolean }).taskClaimWriteStarted))
      .toBe(true);
    await expect(library.getByTestId('project-task-claims-updating')).toBeVisible();
    await expect(library.getByRole('button', { name: 'Download loaded claim records', exact: true })).toBeDisabled();
    await expect(library.getByRole('button', { name: 'Download readable claim history as Markdown', exact: true })).toBeDisabled();
    await expect(library.getByRole('button', { name: 'Copy readable claim history as Markdown', exact: true })).toBeDisabled();
  } finally {
    await page.evaluate(() => (window as Window & { releaseTaskClaimWrite?: () => void }).releaseTaskClaimWrite?.());
  }
  await expect(task).toContainText('Claim active');
  async function readLocalClaim() {
    return page.evaluate(async () => {
      const testWindow = window as Window & { readTaskClaimBackup?: () => Promise<string> };
      const contents = await testWindow.readTaskClaimBackup?.();
      if (!contents) return undefined;
      return contents.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
        type: string; data?: { action?: string; client?: string; leaseSeconds?: number; createdAt?: number; expiresAt?: number };
      }).find(record => record.type === 'claim' && record.data?.action === 'claimed'
        && record.data.client === 'local-user')?.data;
    });
  }
  await expect.poll(readLocalClaim, { timeout: 30_000 }).toMatchObject({ leaseSeconds: 600 });
  const localClaim = await readLocalClaim();
  expect(localClaim).toMatchObject({ leaseSeconds: 600 });
  expect(localClaim?.expiresAt).toBe(localClaim?.createdAt! + 10 * 60 * 1000);
});

test('a task can be sent to the project context builder for handoff', async ({ page }) => {
  await page.goto('/');
  const library = await openProjectMemory(page);
  await library.getByLabel('Project name', { exact: true }).fill('Task handoff context project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await setupLocalProjectTrust(page, library);

  await library.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = library.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('task');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('input').nth(0).fill('Prepare task handoff');
  await form.locator('textarea').nth(0).fill('TASK_HANDOFF_CONTEXT_SENTINEL: verify the candidate package.');
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Confirm and save', exact: true }).click();

  const task = library.locator('.memory-fact.confirmed')
    .filter({ hasText: 'TASK_HANDOFF_CONTEXT_SENTINEL: verify the candidate package.' });
  await expect(task).toBeVisible();
  const taskId = await task.getAttribute('data-fact-id');
  expect(taskId).toBeTruthy();

  await library.getByRole('button', { name: 'Tasks', exact: true }).click();
  const workbench = library.locator('.project-task-workbench');
  await expect(workbench).toBeVisible();
  const contextCategory = library.locator('.memory-context-filters select').first();
  await contextCategory.selectOption('decision');
  await expect(contextCategory).toHaveValue('decision');

  await task.getByRole('button', { name: 'Use for handoff context', exact: true }).click();
  await expect(library.getByLabel('Fact ID', { exact: true })).toHaveValue(taskId!);
  await expect(contextCategory).toHaveValue('all');
  await library.getByRole('button', { name: 'Build context', exact: true }).click();
  await expect(library.locator('.memory-context-output'))
    .toContainText('TASK_HANDOFF_CONTEXT_SENTINEL: verify the candidate package.');
});

test('completing a task remains an explicit save from the existing edit form', async ({ page }) => {
  await page.goto('/');
  const library = await openProjectMemory(page);
  await library.getByLabel('Project name', { exact: true }).fill('Complete task confirmation project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await setupLocalProjectTrust(page, library);

  await library.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = library.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('task');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('input').nth(0).fill('Finish candidate verification');
  await form.locator('textarea').nth(0).fill('Verify the candidate package before sharing it.');
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Confirm and save', exact: true }).click();

  const originalTask = library.locator('.memory-fact.confirmed')
    .filter({ hasText: 'Verify the candidate package before sharing it.' });
  await expect(originalTask.locator('.memory-task-progress')).toContainText('In progress');
  await library.getByRole('button', { name: 'Tasks', exact: true }).click();
  await originalTask.getByRole('button', { name: 'Complete task…', exact: true }).click();

  const completionForm = library.locator('.memory-form');
  await expect(completionForm.locator('select').nth(1)).toHaveValue('done');
  await expect(originalTask.locator('.memory-status')).toHaveText('Confirmed');
  await expect(originalTask.locator('.memory-task-progress')).toContainText('In progress');
  await expect(originalTask.getByText('Done', { exact: true })).toHaveCount(0);

  await completionForm.getByRole('button', { name: 'Confirm and save', exact: true }).click();
  const workbench = library.locator('.project-task-workbench');
  await workbench.getByRole('button', { name: 'Task history', exact: true }).click();
  const taskHistory = library.locator('.memory-fact').filter({ hasText: 'Verify the candidate package before sharing it.' });
  await expect(taskHistory.locator('.memory-task-progress').filter({ hasText: 'Done' })).toHaveCount(1);
  await expect(taskHistory.locator('.memory-status').filter({ hasText: 'Superseded' })).toHaveCount(1);
});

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

  await library.getByRole('button', { name: 'Add fact', exact: true }).click();
  const rejectedMemoryForm = library.locator('.memory-form');
  await rejectedMemoryForm.locator('select').nth(0).selectOption('decision');
  await rejectedMemoryForm.locator('select').nth(1).selectOption('user');
  await rejectedMemoryForm.locator('input').nth(0).fill('Log retention');
  await rejectedMemoryForm.locator('textarea').nth(0).fill('Keep project logs for 30 days.');
  await rejectedMemoryForm.getByRole('button', { name: 'Save for review', exact: true }).click();
  const rejectedMemory = library.locator('.memory-fact.needs-review').filter({ hasText: 'Keep project logs for 30 days.' });
  await expect(rejectedMemory).toBeVisible();
  await rejectedMemory.getByRole('button', { name: 'Reject', exact: true }).click();
  await rejectedMemory.locator('.memory-fact-reject-confirmation')
    .getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  await expect(library.locator('.memory-fact.rejected').filter({ hasText: 'Keep project logs for 30 days.' })).toBeVisible();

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
  const taskClaimMode = library.getByRole('group', { name: 'Task claim history filter', exact: true });
  await taskClaimMode.getByRole('button', { name: 'Active only', exact: true }).click();
  await expect(library.locator('[data-testid="project-task-claims-no-active"]')).toBeVisible();
  await library.locator('[data-testid="project-task-claims-no-active"]').getByRole('button', { name: 'Full history', exact: true }).click();
  await expect(taskClaimMode.getByRole('button', { name: 'Active only', exact: true })).not.toHaveAttribute('aria-pressed', 'true');
  let lease = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-claim-backup', action: 'claim', taskId, leaseSeconds: 300,
  });
  expect(lease.status).toBe('recorded');
  expect(lease.clientIdentityVerified).toBe(false);
  const coordination = page.locator('.project-library .project-update-list').first();
  await expect(coordination).toContainText('codex-local', { timeout: 30_000 });
  await expect(coordination).toContainText('Claim active');
  await expect(coordination).toContainText('Claim created');
  await page.evaluate(() => {
    const testWindow = window as Window & {
      __taskClaimMarkdownMime?: string;
      __taskClaimMarkdownClipboard?: string;
      __taskClaimMarkdownHold?: boolean;
      __taskClaimMarkdownWriteStarted?: boolean;
      __taskClaimMarkdownResolve?: () => void;
      __taskClaimOriginalDateNow?: typeof Date.now;
    };
    testWindow.__taskClaimOriginalDateNow = Date.now;
    const exportedAt = Date.now();
    Date.now = () => exportedAt;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => {
        testWindow.__taskClaimMarkdownClipboard = value;
        if (!testWindow.__taskClaimMarkdownHold) return;
        testWindow.__taskClaimMarkdownWriteStarted = true;
        await new Promise<void>(resolve => { testWindow.__taskClaimMarkdownResolve = resolve; });
        testWindow.__taskClaimMarkdownWriteStarted = false;
        testWindow.__taskClaimMarkdownHold = false;
      } },
    });
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = ((object: Blob | MediaSource) => {
      if (object instanceof Blob) testWindow.__taskClaimMarkdownMime = object.type;
      return createObjectURL(object);
    }) as typeof URL.createObjectURL;
  });
  const claimHistoryDownload = library.getByRole('button', { name: 'Download readable claim history as Markdown', exact: true });
  const claimHistoryDownloadEvent = page.waitForEvent('download');
  await claimHistoryDownload.click();
  const claimHistoryDownloadResult = await claimHistoryDownloadEvent;
  expect(claimHistoryDownloadResult.suggestedFilename()).toMatch(/\.md$/i);
  expect(await page.evaluate(() => (window as Window & { __taskClaimMarkdownMime?: string }).__taskClaimMarkdownMime))
    .toBe('text/markdown;charset=utf-8');
  const claimHistoryPath = await claimHistoryDownloadResult.path();
  expect(claimHistoryPath).toBeTruthy();
  const claimHistoryMarkdown = await readFile(claimHistoryPath!, 'utf8');
  expect(claimHistoryMarkdown).toContain('# Task claim history');
  expect(claimHistoryMarkdown).toContain('Backup recovery');
  expect(claimHistoryMarkdown).toContain(taskId);
  expect(claimHistoryMarkdown).toContain(lease.claimId);
  expect(claimHistoryMarkdown).toContain('codex-local');
  expect(claimHistoryMarkdown).toContain('Client labels are unverified metadata; claims and leases do not verify client identity');
  await library.getByRole('button', { name: 'Copy readable claim history as Markdown', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __taskClaimMarkdownClipboard?: string })
    .__taskClaimMarkdownClipboard)).toBe(claimHistoryMarkdown);
  await expect(page.getByText('Readable claim history copied to the clipboard as Markdown.', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const testWindow = window as Window & { __taskClaimOriginalDateNow?: typeof Date.now };
    if (testWindow.__taskClaimOriginalDateNow) Date.now = testWindow.__taskClaimOriginalDateNow;
    delete testWindow.__taskClaimOriginalDateNow;
  });
  const taskFact = library.locator(`.memory-fact[data-fact-id="${taskId}"]`);
  await taskFact.getByRole('button', { name: 'View claim history', exact: true }).click();
  const focusedClaimHistory = library.locator('.project-task-claim-focus');
  await expect(focusedClaimHistory).toContainText(`Showing claim history for task ${taskId}.`);
  await expect(taskClaimMode.getByRole('button', { name: 'Full history', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(taskClaimMode.getByRole('button', { name: 'Active only', exact: true })).not.toHaveAttribute('aria-pressed', 'true');
  const claimRows = coordination.locator('.project-update-item');
  await expect(claimRows).toHaveCount(1);
  await expect(claimRows.first()).toContainText('Backup recovery');
  await expect(claimRows.first()).toContainText('codex-local');
  await claimRows.first().getByRole('button', { name: 'View task', exact: true }).click();
  await expect(taskFact).toBeFocused();
  await focusedClaimHistory.getByRole('button', { name: 'Clear task filter', exact: true }).click();
  await expect(focusedClaimHistory).toHaveCount(0);
  await expect(claimRows).toHaveCount(1);
  const copiedClaimHistoryNotice = page.getByText('Readable claim history copied to the clipboard as Markdown.', { exact: true });
  await expect(copiedClaimHistoryNotice).toHaveCount(0);
  await taskFact.getByRole('button', { name: 'View claim history', exact: true }).click();
  await page.evaluate(() => { (window as Window & { __taskClaimMarkdownHold?: boolean }).__taskClaimMarkdownHold = true; });
  await library.getByRole('button', { name: 'Copy readable claim history as Markdown', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __taskClaimMarkdownWriteStarted?: boolean })
    .__taskClaimMarkdownWriteStarted)).toBe(true);
  await library.locator('.project-task-claim-focus').getByRole('button', { name: 'Clear task filter', exact: true }).click();
  await page.evaluate(() => (window as Window & { __taskClaimMarkdownResolve?: () => void }).__taskClaimMarkdownResolve?.());
  await expect(copiedClaimHistoryNotice).toHaveCount(0);
  const claimSearch = library.getByRole('searchbox', { name: 'Search task claims', exact: true });
  await claimSearch.fill('no matching claim query');
  await expect(library.locator('[data-testid="project-task-claims-no-matches"]')).toBeVisible();
  await claimSearch.press('Escape');
  await expect(claimSearch).toHaveValue('');
  await expect(claimSearch).toBeFocused();
  await expect(library.locator('[data-testid="project-task-claims-no-matches"]')).toHaveCount(0);
  await library.getByLabel('Filter task claims by status', { exact: true }).selectOption('released');
  await expect(library.locator('[data-testid="project-task-claims-no-matches"]')).toBeVisible();
  await library.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(claimSearch).toBeFocused();
  await expect(library.getByLabel('Filter task claims by status', { exact: true })).toHaveValue('all');
  await claimSearch.fill('codex-local');
  const claimStatus = library.getByLabel('Filter task claims by status', { exact: true });
  await claimStatus.selectOption('active');
  const clearClaimFilters = library.getByRole('button', { name: 'Clear filters', exact: true });
  await expect(clearClaimFilters).toBeVisible();
  await expect(coordination.locator('.project-update-item').filter({ hasText: 'codex-local' })).toHaveCount(1);
  await clearClaimFilters.click();
  await expect(claimSearch).toHaveValue('');
  await expect(claimStatus).toHaveValue('all');
  await expect(claimSearch).toBeFocused();
  await expect(coordination.locator('.project-update-item').filter({ hasText: 'codex-local' })).toHaveCount(1);
  await library.getByRole('searchbox', { name: 'Search memories', exact: true }).fill('no matching task query');
  await expect(taskFact).toHaveCount(0);
  await library.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(library.getByRole('searchbox', { name: 'Search task claims', exact: true })).toHaveValue('');
  await library.getByRole('searchbox', { name: 'Search memories', exact: true }).fill('no matching task query');
  await coordination.locator('.project-update-item').filter({ hasText: 'Backup recovery' })
    .getByRole('button', { name: 'View task', exact: true }).click();
  await expect(taskFact).toBeVisible();
  await expect(taskFact).toBeFocused();
  await expect(library.getByRole('searchbox', { name: 'Search memories', exact: true })).toHaveValue('');
  const renewal = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-renew-backup', action: 'renew', claimId: lease.claimId,
  });
  expect(renewal.status).toBe('recorded');
  await expect(coordination).toContainText('Earlier claim event superseded');
  await expect(coordination).toContainText('Claim active');
  await expect(coordination).toContainText('Lease renewed');
  await expect(coordination).not.toContainText('Claim expired');

  await coordination.getByRole('button', { name: 'Release claim', exact: true }).click();
  const releaseConfirmation = coordination.getByRole('group', { name: 'Release claim', exact: true });
  await page.evaluate(() => {
    const originalAdd = IDBObjectStore.prototype.add;
    const originalGetAll = IDBIndex.prototype.getAll;
    let injected = false;
    let failClaimRefresh = false;
    IDBObjectStore.prototype.add = function (...args: Parameters<IDBObjectStore['add']>) {
      const request = Reflect.apply(originalAdd, this, args) as IDBRequest<IDBValidKey>;
      const value = args[0];
      if (!injected && this.name === 'claims' && typeof value === 'object' && value !== null
        && 'action' in value && value.action === 'released') {
        injected = true;
        this.transaction.addEventListener('complete', () => { failClaimRefresh = true; }, { once: true });
        IDBObjectStore.prototype.add = originalAdd;
      }
      return request;
    };
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      if (failClaimRefresh && this.objectStore.name === 'claims') {
        failClaimRefresh = false;
        IDBIndex.prototype.getAll = originalGetAll;
        throw new DOMException('synthetic post-release claim refresh failure', 'UnknownError');
      }
      return Reflect.apply(originalGetAll, this, args);
    };
  });
  await releaseConfirmation.getByRole('button', { name: 'Confirm release', exact: true }).click();
  await expect(coordination).toContainText('Released by the local project user', { timeout: 30_000 });
  await expect(library.locator('.project-error[role="alert"]')).toHaveCount(0);
  const reclaimedAfterRefreshFailure = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-reclaim-after-refresh-failure', action: 'claim', taskId, leaseSeconds: 300,
  });
  expect(reclaimedAfterRefreshFailure.status).toBe('recorded');
  lease = reclaimedAfterRefreshFailure;
  await expect(coordination).toContainText('Claim active');

  await coordination.getByRole('button', { name: 'Release claim', exact: true }).click();
  await expect(releaseConfirmation).toContainText('Release the active claim held by codex-local?');
  await page.evaluate(() => {
    const originalAdd = IDBObjectStore.prototype.add;
    const originalGetAll = IDBIndex.prototype.getAll;
    let injected = false;
    let failClaimRefresh = false;
    IDBObjectStore.prototype.add = function (value: unknown, key?: IDBValidKey) {
      if (!injected && this.name === 'claims'
        && typeof value === 'object' && value !== null && 'action' in value && value.action === 'released') {
        injected = true;
        failClaimRefresh = true;
        IDBObjectStore.prototype.add = originalAdd;
        (window as unknown as { __claimReleaseFault?: string }).__claimReleaseFault = 'synthetic claim release storage failure';
        throw new DOMException('synthetic claim release storage failure', 'UnknownError');
      }
      return Reflect.apply(originalAdd, this, key === undefined ? [value] : [value, key]);
    };
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      if (failClaimRefresh && this.objectStore.name === 'claims') {
        failClaimRefresh = false;
        IDBIndex.prototype.getAll = originalGetAll;
        throw new DOMException('synthetic claim refresh failure', 'UnknownError');
      }
      return Reflect.apply(originalGetAll, this, args);
    };
  });
  await releaseConfirmation.getByRole('button', { name: 'Confirm release', exact: true }).click();
  await expect(library.locator('[data-testid="project-task-claims-failed"]')).toContainText('Unable to load this project’s task claims.');
  await expect(library.locator('[data-testid="project-task-claims-retry"]')).toBeVisible();
  await library.locator('[data-testid="project-task-claims-retry"]').click();
  await expect(releaseConfirmation).toBeVisible();
  await expect(library.locator('.project-error[role="alert"]')).toContainText('synthetic claim release storage failure');
  expect(await page.evaluate(() => (window as unknown as { __claimReleaseFault?: string }).__claimReleaseFault))
    .toBe('synthetic claim release storage failure');
  await releaseConfirmation.getByRole('button', { name: 'Confirm release', exact: true }).click();
  await expect(coordination).toContainText('Released by the local project user');
  const reclaimedAfterUserRelease = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-reclaim-after-local-release', action: 'claim', taskId, leaseSeconds: 300,
  });
  expect(reclaimedAfterUserRelease.status).toBe('recorded');
  lease = reclaimedAfterUserRelease;
  await expect(coordination).toContainText('Claim active');

  const records = (await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile()))
    .split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { type: string; data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string } });
  const session = records.find(record => record.type === 'session')!.data!;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session.id && record.data?.version === session.currentVersion)!.data!;
  const resultMessage = revision.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes('Restore fixture verification completed successfully.'))!;
  await callTool('threadpack_project_submit_update', {
    idempotencyKey: 'codex-backup-result', sessionId: session.id, sessionVersion: session.currentVersion,
    messageId: resultMessage.id, evidenceQuote: 'Restore fixture verification completed successfully.', category: 'task',
    taskId, claimId: lease.claimId, taskState: 'done', topic: 'Backup recovery',
    statement: 'The backup restore completed successfully.',
  }, false);
  await page.evaluate(async text => await (window as unknown as { setInboxFile: (value: string) => Promise<void> }).setInboxFile(text), await readFile(inboxPath, 'utf8'));
  const candidate = library.locator('.project-update-item').filter({ hasText: 'The backup restore completed successfully.' });
  await expect(candidate).toContainText('The backup restore completed successfully.', { timeout: 30_000 });
  await candidate.getByRole('button', { name: 'Edit candidate', exact: true }).click();
  const candidateEdit = candidate.locator('.project-update-edit');
  const evidenceReference = candidateEdit.getByRole('textbox', { name: 'File path or result reference', exact: true });
  const evidenceQuote = candidateEdit.getByRole('textbox', { name: 'Exact excerpt', exact: true });
  await expect(evidenceReference).toHaveCount(1);
  await expect(evidenceQuote).toHaveCount(1);
  await candidateEdit.getByRole('button', { name: 'Save edit', exact: true }).click();
  const proposalId = await candidate.getAttribute('data-proposal-id');
  expect(proposalId).toBeTruthy();
  await page.evaluate(targetProposalId => {
    const originalPut = IDBObjectStore.prototype.put;
    const originalGetAll = IDBIndex.prototype.getAll;
    let reviewCommitted = false;
    let failNextClaimRead = false;
    let failNextProposalRead = false;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
      const request = Reflect.apply(originalPut, this, args) as IDBRequest<IDBValidKey>;
      const value = args[0] as { id?: string; status?: string };
      if (!reviewCommitted && this.name === 'updates' && value.id === targetProposalId && value.status === 'accepted') {
        reviewCommitted = true;
        this.transaction.addEventListener('complete', () => {
          failNextClaimRead = true;
          failNextProposalRead = true;
        }, { once: true });
        IDBObjectStore.prototype.put = originalPut;
      }
      return request;
    };
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      if (failNextProposalRead && this.objectStore.name === 'updates') {
        failNextProposalRead = false;
        (window as unknown as { __proposalReviewListReadFailure?: boolean }).__proposalReviewListReadFailure = true;
        throw new DOMException('synthetic post-review proposal list read failure', 'UnknownError');
      }
      if (failNextClaimRead && this.objectStore.name === 'claims') {
        failNextClaimRead = false;
        IDBIndex.prototype.getAll = originalGetAll;
        (window as unknown as { __proposalReviewClaimReadFailure?: boolean }).__proposalReviewClaimReadFailure = true;
        throw new DOMException('synthetic post-review claim refresh failure', 'UnknownError');
      }
      return Reflect.apply(originalGetAll, this, args);
    };
  }, proposalId!);
  await candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  await expect(library.locator('[data-testid="project-task-claims-failed"]'))
    .toContainText('Unable to load this project’s task claims.');
  await expect(library.locator('[data-testid="project-task-claims-retry"]')).toBeVisible();
  const proposalRetry = library.locator('[data-testid="project-proposals-read-retry"]');
  const proposalHistory = library.locator(`.project-update-history-item[data-proposal-id="${proposalId}"]`);
  await expect(library.locator('[data-testid="project-proposals-read-failed"]')).toBeVisible();
  await expect(proposalRetry).toBeVisible();
  await expect(candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true })).toHaveCount(0);
  await expect(library.locator('.project-error[role="alert"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __proposalReviewClaimReadFailure?: boolean })
    .__proposalReviewClaimReadFailure)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { __proposalReviewListReadFailure?: boolean })
    .__proposalReviewListReadFailure)).toBe(true);
  const acceptedProposalStatus = await page.evaluate(async ({ projectId, id }) => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['updates'], 'readonly');
      const get = transaction.objectStore('updates').get(`${projectId}\0${id}`);
      return await new Promise<string | undefined>((resolve, reject) => {
        get.onsuccess = () => resolve((get.result as { status?: string } | undefined)?.status);
        get.onerror = () => reject(get.error);
      });
    } finally { db.close(); }
  }, { projectId: projectRecord!.projectId!, id: proposalId! });
  expect(acceptedProposalStatus).toBe('accepted');
  await proposalRetry.click();
  await expect(library.locator('[data-testid="project-proposals-read-failed"]')).toHaveCount(0);
  await expect(proposalHistory).toContainText('accepted');
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toHaveCount(1);
  await expect(proposalHistory).toBeFocused();
  const historySearch = library.getByRole('searchbox', { name: 'Search update history', exact: true });
  await historySearch.fill('missing history item');
  await expect(library.getByRole('status').filter({ hasText: '0 of 1 entries' })).toBeVisible();
  await historySearch.press('Escape');
  await expect(historySearch).toHaveValue('');
  await expect(historySearch).toBeFocused();
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  const historyStatus = library.getByRole('combobox', { name: 'History status', exact: true });
  await historyStatus.selectOption('rejected');
  await expect(library.getByRole('status').filter({ hasText: '0 of 0 entries' })).toBeVisible();
  await historyStatus.press('Escape');
  await expect(historyStatus).toHaveValue('all');
  await expect(historyStatus).toBeFocused();
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  await historySearch.fill('Restore fixture verification');
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  await historyStatus.selectOption('accepted');
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  const clearHistoryFilters = library.getByRole('button', { name: 'Clear filters', exact: true });
  await expect(clearHistoryFilters).toBeVisible();
  await clearHistoryFilters.click();
  await expect(historySearch).toHaveValue('');
  await expect(historyStatus).toHaveValue('all');
  await expect(historySearch).toBeFocused();
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  const viewAcceptedFact = proposalHistory.getByRole('button', { name: 'View fact', exact: true });
  await expect(viewAcceptedFact).toBeVisible();
  await viewAcceptedFact.click();
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: 'The backup restore completed successfully.' })).toBeFocused();
  await historyStatus.selectOption('all');
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  await historySearch.fill('no matching history');
  await clearHistoryFilters.click();
  await expect(historySearch).toHaveValue('');
  await expect(library.getByRole('status').filter({ hasText: '1 of 1 entries' })).toBeVisible();
  const acceptedAudit = proposalHistory.locator('.project-update-audit li').filter({ hasText: 'Accept as confirmed fact' });
  await expect(acceptedAudit.locator('details')).toHaveAttribute('open', '');
  await expect(acceptedAudit).toContainText('Restore fixture verification completed successfully.');
  await acceptedAudit.getByRole('button', { name: 'View saved source', exact: true }).click();
  const savedSource = acceptedAudit.getByRole('region', { name: 'View saved source', exact: true });
  await expect(savedSource).toContainText('coordination.json');
  await expect(savedSource).toContainText(`Saved version v${session.currentVersion}`);
  await expect(savedSource).toContainText(`Message ${resultMessage.id}`);
  await expect(savedSource).toContainText('This citation has no retained revision fingerprint.');
  await expect(savedSource.locator('pre')).toContainText('Restore fixture verification completed successfully.');

  await callTool('threadpack_project_submit_update', {
    idempotencyKey: 'codex-reopen-review', sessionId: session.id, sessionVersion: session.currentVersion,
    messageId: resultMessage.id, evidenceQuote: 'Restore fixture verification completed successfully.',
    category: 'decision', topic: 'Log retention', statement: 'Keep project logs for 30 days.',
  }, false);
  await page.evaluate(async text => await (window as unknown as { setInboxFile: (value: string) => Promise<void> }).setInboxFile(text), await readFile(inboxPath, 'utf8'));
  const rejectedCandidate = library.locator('.project-update-item').filter({ hasText: 'Keep project logs for 30 days.' });
  await expect(rejectedCandidate).toContainText('Keep project logs for 30 days.', { timeout: 30_000 });
  const rejectedProposalId = await rejectedCandidate.getAttribute('data-proposal-id');
  expect(rejectedProposalId).toBeTruthy();
  await rejectedCandidate.getByRole('button', { name: 'Reject', exact: true }).click();
  const rejectedHistory = library.locator(`.project-update-history-item[data-proposal-id="${rejectedProposalId}"]`);
  await expect(rejectedHistory).toContainText('rejected');
  await rejectedHistory.getByRole('button', { name: 'Reopen review', exact: true }).click();
  const reopenedCandidate = library.locator(`.project-update-item[data-proposal-id="${rejectedProposalId}"]`);
  await expect(reopenedCandidate).toContainText('Keep project logs for 30 days.');
  await expect(reopenedCandidate).toBeFocused();
  const reopenedRecords = (await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile()))
    .split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { type: string; data?: { id?: string; status?: string; auditHistory?: { action: string }[] } });
  const reopenedRecord = reopenedRecords.find(record => record.type === 'update' && record.data?.id === rejectedProposalId)?.data;
  expect(reopenedRecord?.status).toBe('pending');
  expect(reopenedRecord?.auditHistory?.map(entry => entry.action)).toContain('rejected');
  expect(reopenedRecord?.auditHistory?.map(entry => entry.action)).toContain('review-reopened');
  await reopenedCandidate.getByRole('button', { name: 'Edit candidate', exact: true }).click();
  const reopenedEdit = reopenedCandidate.locator('.project-update-edit');
  await reopenedEdit.getByRole('textbox', { name: 'Topic', exact: true }).fill('Log retention');
  await reopenedEdit.getByRole('textbox', { name: 'Candidate statement', exact: true }).fill('Keep project logs for 45 days.');
  await reopenedEdit.getByRole('button', { name: 'Save edit', exact: true }).click();
  await expect(reopenedCandidate).toContainText('Keep project logs for 45 days.');
  await reopenedCandidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true }).click();
  await expect(library.locator('.project-error[role="alert"]')).toContainText(
    'A memory with this category and topic was rejected earlier.');
  const viewRejectedMemory = library.locator('.project-error[role="alert"]')
    .getByRole('button', { name: 'View fact', exact: true });
  await expect(viewRejectedMemory).toBeVisible();
  await expect(reopenedCandidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true })).toBeVisible();
  const blockedSnapshot = await page.evaluate(async ({ projectId, proposalId }) => {
    const open = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
    try {
      const transaction = db.transaction(['updates', 'memory'], 'readonly');
      const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      const [proposal, memories] = await Promise.all([
        read(transaction.objectStore('updates').get(`${projectId}\0${proposalId}`)),
        read(transaction.objectStore('memory').index('projectId').getAll(IDBKeyRange.only(projectId))),
      ]);
      return { proposal, memories };
    } finally { db.close(); }
  }, { projectId: projectRecord!.projectId!, proposalId: rejectedProposalId! });
  expect(blockedSnapshot.proposal).toMatchObject({ topic: 'Log retention', statement: 'Keep project logs for 45 days.', status: 'pending' });
  expect(blockedSnapshot.proposal.acceptedFactId).toBeUndefined();
  expect(blockedSnapshot.memories.filter(fact => fact.statement === 'Keep project logs for 45 days.')).toHaveLength(0);
  await viewRejectedMemory.click();
  const focusedRejectedMemory = library.locator('.memory-fact.rejected').filter({ hasText: 'Keep project logs for 30 days.' });
  await expect(focusedRejectedMemory).toBeFocused();

  await expect(library.locator('.memory-conflict-banner')).toBeVisible();
  const originalFact = library.locator('.memory-fact:has(> p:text-is("Verify project backup restoration."))');
  await expect(originalFact).toContainText('Needs review');
  await expect(coordination).toContainText('Task is not currently claimable; lease remains until release or expiry');
  await expect(coordination).not.toContainText('Claim expired');
  const released = await callTool('threadpack_project_claim_task', {
    idempotencyKey: 'codex-release-backup', action: 'release', claimId: lease.claimId,
  }, false);
  expect(released.status).toBe('recorded');
  await page.evaluate(async text => await (window as unknown as { setInboxFile: (value: string) => Promise<void> }).setInboxFile(text), await readFile(inboxPath, 'utf8'));
  await library.getByRole('button', { name: 'Check inbox', exact: true }).click();
  await expect(coordination).toContainText('Claim released');
  await expect(coordination).toContainText('Release recorded');
  const actionLocales = [
    { label: 'English', claimed: 'Claim created', renewed: 'Lease renewed', released: 'Release recorded' },
    { label: '简体中文', claimed: '已发起认领', renewed: '租约已续期', released: '已记录释放' },
    { label: '日本語', claimed: '担当を開始', renewed: 'リースを更新', released: '解除を記録' },
    { label: 'Français', claimed: 'Réclamation créée', renewed: 'Bail renouvelé', released: 'Libération enregistrée' },
    { label: 'Español', claimed: 'Reclamación creada', renewed: 'Arrendamiento renovado', released: 'Liberación registrada' },
  ];
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  for (const locale of actionLocales) {
    await languagePicker.selectOption({ label: locale.label });
    await expect(coordination).toContainText(locale.claimed);
    await expect(coordination).toContainText(locale.renewed);
    await expect(coordination).toContainText(locale.released);
  }
  await languagePicker.selectOption({ label: 'English' });
  await expect.poll(async () => {
    const snapshot = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
    return snapshot.split(/\r?\n/).filter(Boolean).some(line => {
      const record = JSON.parse(line) as { type: string; data?: { action?: string; claimId?: string } };
      return record.type === 'claim' && record.data?.action === 'released' && record.data.claimId === lease.claimId;
    });
  }, { timeout: 30_000 }).toBe(true);
  await expect(library.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  const shared = await page.evaluate(async () => await (window as unknown as { readProjectFile: () => Promise<string> }).readProjectFile());
  const sharedRecords = shared.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { type: string; data?: { action?: string; taskId?: string; claimId?: string; status?: string; statement?: string } });
  expect(sharedRecords.some(record => record.type === 'claim' && record.data?.action === 'claimed' && record.data.taskId === taskId)).toBe(true);
  expect(sharedRecords.some(record => record.type === 'claim' && record.data?.action === 'released' && record.data.claimId === lease.claimId),
    JSON.stringify(sharedRecords.filter(record => record.type === 'claim').map(record => record.data))).toBe(true);
  expect(sharedRecords.some(record => record.type === 'update' && record.data?.status === 'accepted' && record.data.statement === 'The backup restore completed successfully.')).toBe(true);
  await expect(coordination).toContainText('Claim released');
  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  const backupRecords = (await readFile(backupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { action?: string; claimId?: string; releasedBy?: string } });
  expect(backupRecords.filter(record => record.type === 'claim').map(record => record.data?.action)).toEqual(['claimed', 'renewed', 'released', 'claimed', 'released']);
  expect(backupRecords.some(record => record.type === 'claim' && record.data?.releasedBy === 'local-user')).toBe(true);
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
