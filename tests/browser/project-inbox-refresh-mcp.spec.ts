import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import { issueMcpClient } from '../../cli/mcp-client-registry';
import { createTestMcpRegistryPath } from './helpers/mcp-client-registry';
import { setupLocalProjectTrust } from './helpers/project-trust';
import { acceptProjectUpdate } from './helpers/project-update-review';

interface BackupRecord {
  type: string;
  projectId?: string;
  data?: {
    id?: string;
    acceptedFactId?: string;
    status?: string;
    statement?: string;
    currentVersion?: number;
    sessionId?: string;
    version?: number;
    content?: string;
  };
}

interface McpContextResponse {
  error?: { message: string };
  result?: {
    content?: { text?: string }[];
    structuredContent?: {
      sourceVersion?: string;
      localClientPrincipalAuthenticated?: boolean;
      localClientPrincipalId?: string | null;
      facts?: { statement: string; status: string }[];
    };
  };
}

test.use({ serviceWorkers: 'block' });

function parseBackup(contents: string): BackupRecord[] {
  return contents.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as BackupRecord);
}

function digest(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function readMcpProjectContext(options: {
  contents: string;
  backupPath: string;
  registryPath: string;
  projectId: string;
  clientId: string;
  tokenEnvironment: string;
  token: string;
}): Promise<McpContextResponse> {
  await writeFile(options.backupPath, options.contents, 'utf8');
  const script = 'import { runMcpServer } from ' + JSON.stringify(new URL('../../cli/mcp-server.ts', import.meta.url).href)
    + '; await runMcpServer(process.argv.slice(1), "stage6-refresh-test");';
  const request = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
    name: 'threadpack_project_context', arguments: { query: 'explicit release approval', budget: 4000 },
  } }) + '\n';
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, '--',
    '--backup', options.backupPath,
    '--client-id', options.clientId,
    '--project-id', options.projectId,
    '--client-registry', options.registryPath,
    '--client-token-env', options.tokenEnvironment,
    '--read-only'], {
    cwd: resolve('.'),
    encoding: 'utf8',
    input: request,
    timeout: 30_000,
    windowsHide: true,
    env: { ...process.env, [options.tokenEnvironment]: options.token },
  });
  expect(result.error, result.stderr).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout.trim()) as McpContextResponse;
}

test('accepting an imported inbox fact refreshes the live backup for an independent MCP reader', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const testWindow = window as Window & {
      showSaveFilePicker?: () => Promise<FileSystemFileHandle>;
      readSharedProjectBackup?: () => Promise<string>;
    };
    const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> };
    const handlePrototype = typeof FileSystemFileHandle === 'undefined'
      ? undefined : FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    if (typeof storage.getDirectory !== 'function' || typeof handlePrototype?.getFile !== 'function'
      || typeof handlePrototype.createWritable !== 'function' || typeof handlePrototype.queryPermission !== 'function'
      || typeof handlePrototype.requestPermission !== 'function') return;
    testWindow.showSaveFilePicker = async () => {
      const root = await storage.getDirectory!();
      return await root.getFileHandle('threadpack-live-project.jsonl', { create: true });
    };
    testWindow.readSharedProjectBackup = async () => {
      const root = await storage.getDirectory!();
      const handle = await root.getFileHandle('threadpack-live-project.jsonl');
      return await (await handle.getFile()).text();
    };
  });

  await page.goto('/');
  const fileSharingSupported = await page.evaluate(() => {
    const testWindow = window as Window & { showSaveFilePicker?: unknown };
    const storage = navigator.storage as StorageManager & { getDirectory?: unknown };
    const handlePrototype = typeof FileSystemFileHandle === 'undefined'
      ? undefined : FileSystemFileHandle.prototype as unknown as Record<string, unknown>;
    return window.isSecureContext && typeof testWindow.showSaveFilePicker === 'function'
      && typeof storage.getDirectory === 'function' && typeof handlePrototype?.getFile === 'function'
      && typeof handlePrototype.createWritable === 'function' && typeof handlePrototype.queryPermission === 'function'
      && typeof handlePrototype.requestPermission === 'function';
  });
  expect(fileSharingSupported, 'Chromium local file sharing APIs must be available for this acceptance path').toBe(true);

  const marker = 'THREADPACK_STAGE6_REFRESH_SOURCE_MARKER';
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'synthetic-workbuddy-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'stage6-refresh-source', title: 'Synthetic WorkBuddy approval source',
      messages: [{ id: 'stage6-refresh-message', role: 'user', content: 'The release owner requires ' + marker + ' before approval.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Stage 6 refresh and MCP project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('Synthetic WorkBuddy approval source');
  await setupLocalProjectTrust(page, library);

  await library.getByRole('button', { name: 'Connect live local state', exact: true }).click();
  await expect(library.getByLabel('Connect live local state')).toContainText('Shared file is current', { timeout: 30_000 });
  const initialSharedText = await page.evaluate(async () =>
    await (window as unknown as { readSharedProjectBackup: () => Promise<string> }).readSharedProjectBackup());
  const initialRecords = parseBackup(initialSharedText);
  const projectId = initialRecords.find(record => record.type === 'threadpack_project')?.projectId;
  const session = initialRecords.find(record => record.type === 'session')?.data;
  const revision = initialRecords.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  expect(projectId).toBeTruthy();
  expect(session?.id).toBeTruthy();
  expect(session?.currentVersion).toBeGreaterThan(0);
  expect(revision?.content).toBeTruthy();
  const sourceMessage = revision!.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes(marker));
  expect(sourceMessage?.id).toBeTruthy();

  const registryPath = await createTestMcpRegistryPath(testInfo, 'stage6-refresh-reader-registry.json');
  const clientId = 'stage6-refresh-reader';
  const tokenEnvironment = 'THREADPACK_STAGE6_REFRESH_READER_TOKEN';
  const registration = await issueMcpClient({ registryPath, id: clientId, projectId: projectId!,
    allowCandidateUpdates: false, allowTaskCoordination: false });
  const backupPath = testInfo.outputPath('threadpack-live-project.jsonl');
  const readerOptions = { backupPath, registryPath, projectId: projectId!, clientId, tokenEnvironment, token: registration.token };
  const proposal = {
    id: 'mcp-' + digest(JSON.stringify([projectId, 'workbuddy-refresh-fixture', 'stage6-refresh:release-owner'])).slice(0, 40),
    projectId,
    client: 'workbuddy-refresh-fixture',
    idempotencyKey: 'stage6-refresh:release-owner',
    sessionId: session!.id,
    sessionVersion: session!.currentVersion,
    messageId: sourceMessage!.id,
    category: 'decision',
    topic: 'Release approval',
    statement: 'The release owner requires explicit approval before publishing.',
    evidenceReference: 'Synthetic WorkBuddy conversation export',
    evidenceQuote: marker,
    createdAt: Date.now(),
  };
  const inboxLine = JSON.stringify({ type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(proposal)), proposal });
  await library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file').setInputFiles({
    name: 'synthetic-workbuddy-candidate.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(inboxLine),
  });
  await library.getByRole('button', { name: 'Import previewed file', exact: true }).click();

  const candidate = library.locator('.project-update-item').filter({ hasText: proposal.statement });
  await expect(candidate).toContainText(proposal.statement);
  await expect(candidate).toContainText('WorkBuddy');
  await expect(candidate.getByRole('button', { name: 'Accept as confirmed fact', exact: true })).toBeVisible();
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toHaveCount(0);

  let pendingSharedText = '';
  await expect.poll(async () => {
    pendingSharedText = await page.evaluate(async () =>
      await (window as unknown as { readSharedProjectBackup: () => Promise<string> }).readSharedProjectBackup());
    return parseBackup(pendingSharedText).find(record => record.type === 'update'
      && record.data?.statement === proposal.statement)?.data?.status;
  }, { timeout: 30_000 }).toBe('pending');
  const pendingContext = await readMcpProjectContext({ ...readerOptions, contents: pendingSharedText });
  expect(pendingContext.error).toBeUndefined();
  expect(pendingContext.result?.structuredContent?.sourceVersion).toBeTruthy();
  expect(pendingContext.result?.structuredContent?.localClientPrincipalAuthenticated).toBe(true);
  expect(pendingContext.result?.structuredContent?.localClientPrincipalId).toBe(clientId);

  await acceptProjectUpdate(candidate);
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toBeVisible();
  let acceptedSharedText = '';
  await expect.poll(async () => {
    acceptedSharedText = await page.evaluate(async () =>
      await (window as unknown as { readSharedProjectBackup: () => Promise<string> }).readSharedProjectBackup());
    const records = parseBackup(acceptedSharedText);
    return records.some(record => record.type === 'update' && record.data?.statement === proposal.statement
      && record.data.status === 'accepted' && !!record.data.acceptedFactId)
      && records.some(record => record.type === 'memory' && record.data?.statement === proposal.statement
        && record.data.status === 'confirmed');
  }, { timeout: 30_000 }).toBe(true);

  const acceptedContext = await readMcpProjectContext({ ...readerOptions, contents: acceptedSharedText });
  expect(acceptedContext.error).toBeUndefined();
  expect(acceptedContext.result?.structuredContent?.localClientPrincipalAuthenticated).toBe(true);
  expect(acceptedContext.result?.structuredContent?.localClientPrincipalId).toBe(clientId);
  expect(acceptedContext.result?.content?.[0]?.text).toContain(proposal.statement);
  expect(acceptedContext.result?.structuredContent?.facts).toContainEqual(expect.objectContaining({
    statement: proposal.statement,
    status: 'confirmed',
  }));
  expect(acceptedContext.result?.structuredContent?.sourceVersion)
    .not.toBe(pendingContext.result?.structuredContent?.sourceVersion);
});
