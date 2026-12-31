import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { createProjectBackupMigration, emptyBackupRecordCounts } from '../../src/projects/backup-format';
import { setupLocalProjectTrust } from './helpers/project-trust';
import { acceptProjectUpdate } from './helpers/project-update-review';

test('candidate inbox preview streams counts and blocks empty, malformed, and oversized records', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Inbox preview project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  const input = library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file', { exact: true });
  await input.setInputFiles({ name: 'empty-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.alloc(0) });
  let preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toContainText('0 records');
  await expect(preview.getByRole('button', { name: 'Import previewed file', exact: true })).toBeDisabled();
  await input.setInputFiles({ name: 'malformed-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from('{invalid json}') });
  preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toContainText('1 records');
  await expect(preview.getByRole('button', { name: 'Import previewed file', exact: true })).toBeDisabled();
  await expect(library.locator('.project-update-item')).toHaveCount(0);
  await input.setInputFiles({ name: 'missing-payload-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(JSON.stringify({ type: 'threadpack_update', version: 1 })) });
  preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toContainText('1 unsupported');
  await expect(preview.getByRole('button', { name: 'Import previewed file', exact: true })).toBeDisabled();
  const oversizedRecord = JSON.stringify({ type: 'threadpack_update', version: 1, proposal: { padding: 'x'.repeat(65 * 1024) } });
  await input.setInputFiles({ name: 'oversized-record-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(oversizedRecord) });
  preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toContainText('1 unsupported');
  await expect(preview.getByRole('button', { name: 'Import previewed file', exact: true })).toBeDisabled();
  await input.setInputFiles({ name: 'invalid-utf8-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from([0xff, 0xfe]) });
  await expect(library.getByRole('alert')).toContainText('not valid UTF-8 JSONL');
  await expect(library.locator('.project-update-inbox-preview')).toHaveCount(0);
});

test('candidate inbox previews one dropped JSONL file and refuses multiple files', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Dropped inbox project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  const inbox = library.locator('.project-update-inbox');
  await expect(inbox.locator('.project-update-drop-hint')).toContainText('Drop one JSONL file here');
  await inbox.evaluate(element => {
    const file = new File([JSON.stringify({ type: 'threadpack_update', version: 1, proposal: {} })],
      'workbuddy-drop.jsonl', { type: 'application/x-ndjson' });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    element.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  });
  const preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toContainText('workbuddy-drop.jsonl');
  await expect(preview).toContainText('1 records');
  await expect(preview.getByRole('button', { name: 'Import previewed file', exact: true })).toBeEnabled();
  await expect(library.locator('.project-update-item')).toHaveCount(0);
  await inbox.evaluate(element => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['{}'], 'one.jsonl', { type: 'application/x-ndjson' }));
    dataTransfer.items.add(new File(['{}'], 'two.jsonl', { type: 'application/x-ndjson' }));
    element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  });
  await expect(library.getByRole('alert')).toContainText('Drop exactly one candidate file at a time.');
  await expect(library.locator('.project-update-inbox-preview')).toHaveCount(0);
});

test('candidate updates imported in one tab refresh another open project tab', async ({ page }) => {
  test.setTimeout(120_000);
  const marker = 'CROSS_TAB_PENDING_CANDIDATE_MARKER';
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'cross-tab-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'cross-tab-source', title: 'Cross-tab candidate source',
      messages: [{ id: 'cross-tab-source-message', role: 'user', content: 'Review the candidate: ' + marker + '.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Cross-tab inbox project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('Cross-tab candidate source');
  await setupLocalProjectTrust(page, library);
  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  const records = (await readFile(backupPath!, 'utf8')).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
    type: string; projectId?: string; data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string };
  });
  const projectId = records.find(record => record.type === 'threadpack_project')?.projectId;
  const session = records.find(record => record.type === 'session')?.data;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  expect(projectId).toBeTruthy();
  expect(session?.id).toBeTruthy();
  expect(revision?.content).toBeTruthy();
  const sourceMessage = revision!.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes(marker));
  expect(sourceMessage?.id).toBeTruthy();

  const secondPage = await page.context().newPage();
  try {
    await secondPage.goto('/');
    await secondPage.getByRole('button', { name: 'Projects', exact: true }).click();
    const secondLibrary = secondPage.getByRole('dialog', { name: 'Local project library', exact: true });
    const secondProject = secondLibrary.locator(
      '.project-list-item[data-project-id="' + projectId + '"]');
    await expect(secondProject).toBeVisible();
    if (await secondProject.getAttribute('aria-pressed') !== 'true') await secondProject.click();
    await expect(secondLibrary.locator('.project-update-item')).toHaveCount(0);

    const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
    const client = 'cross-tab-inbox-fixture';
    const idempotencyKey = 'cross-tab-inbox:review-item';
    const proposal = {
      id: 'mcp-' + digest(JSON.stringify([projectId, client, idempotencyKey])).slice(0, 40),
      projectId, client, idempotencyKey, sessionId: session!.id, sessionVersion: session!.currentVersion,
      messageId: sourceMessage!.id, category: 'decision', topic: 'Cross-tab review',
      statement: 'The pending candidate must appear in every open project tab.',
      evidenceReference: 'Synthetic conversation export', evidenceQuote: marker, createdAt: Date.now(),
    };
    const line = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(proposal)), proposal });
    await page.bringToFront();
    await library.getByRole('button', { name: 'Paste candidate JSONL', exact: true }).click();
    await library.getByLabel('Candidate update JSONL text', { exact: true }).fill(line);
    await library.getByRole('button', { name: 'Preview pasted updates', exact: true }).click();
    const preview = library.locator('.project-update-inbox-preview');
    await expect(preview).toContainText('1 candidate updates');
    await preview.getByRole('button', { name: 'Import previewed file', exact: true }).click();
    const imported = library.locator('.project-update-item').filter({ hasText: proposal.statement });
    await expect(imported).toBeVisible({ timeout: 20_000 });
    await secondPage.bringToFront();
    const mirrored = secondLibrary.locator('.project-update-item').filter({ hasText: proposal.statement });
    await expect(mirrored).toBeVisible({ timeout: 20_000 });
  } finally {
    await secondPage.close();
  }
});

test('explicit candidate inbox import streams the file without calling File.text', async ({ page }) => {
  const marker = 'STREAMING_INBOX_IMPORT_SOURCE_MARKER';
  await page.addInitScript(() => {
    const testWindow = window as Window & { __threadpackTestNow?: number };
    testWindow.__threadpackTestNow = Date.now();
    Date.now = () => testWindow.__threadpackTestNow!;
  });
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'streaming-inbox-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'streaming-inbox-source', title: 'Streaming inbox source',
      messages: [{ id: 'streaming-inbox-message', role: 'user', content: 'The release owner requires ' + marker + ' before approval.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Streaming inbox project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('Streaming inbox source');
  await setupLocalProjectTrust(page, library);

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  expect(backupPath).toBeTruthy();
  const records = (await readFile(backupPath!, 'utf8')).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
    type: string; projectId?: string; data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string };
  });
  const projectId = records.find(record => record.type === 'threadpack_project')?.projectId;
  const session = records.find(record => record.type === 'session')?.data;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  expect(projectId).toBeTruthy();
  expect(session?.id).toBeTruthy();
  expect(session?.currentVersion).toBeGreaterThan(0);
  expect(revision?.content).toBeTruthy();
  const sourceMessage = revision!.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes(marker));
  expect(sourceMessage?.id).toBeTruthy();

  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const candidateCreatedAt = await page.evaluate(() => (window as Window & { __threadpackTestNow?: number }).__threadpackTestNow!);
  const client = 'streaming-file-fixture';
  const idempotencyKey = 'streaming-file-import:release-owner';
  const proposal = {
    id: 'mcp-' + digest(JSON.stringify([projectId, client, idempotencyKey])).slice(0, 40),
    projectId, client, idempotencyKey, sessionId: session!.id, sessionVersion: session!.currentVersion,
    messageId: sourceMessage!.id, category: 'decision', topic: 'Release approval',
    statement: 'The release owner requires explicit approval before publishing.',
    evidenceReference: 'Synthetic conversation export', evidenceQuote: marker, createdAt: candidateCreatedAt,
  };
  const inboxLine = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(proposal)), proposal });
  const input = library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file', { exact: true });
  await input.setInputFiles({ name: 'streaming-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(inboxLine) });
  const preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('1 candidate updates');

  await page.evaluate(() => {
    const testWindow = window as Window & { __fileTextDescriptor?: PropertyDescriptor | null; __fileTextCalls?: number };
    const descriptor = Object.getOwnPropertyDescriptor(Blob.prototype, 'text');
    testWindow.__fileTextDescriptor = descriptor ?? null;
    testWindow.__fileTextCalls = 0;
    Object.defineProperty(Blob.prototype, 'text', {
      configurable: true,
      enumerable: descriptor?.enumerable ?? false,
      writable: true,
      value() {
        testWindow.__fileTextCalls = (testWindow.__fileTextCalls ?? 0) + 1;
        throw new Error('Explicit inbox import must stream the file instead of calling File.text().');
      },
    });
  });
  try {
    await preview.getByRole('button', { name: 'Import previewed file', exact: true }).click();
    const candidate = library.locator('.project-update-item').filter({ hasText: proposal.statement });
    await expect(candidate).toContainText(proposal.statement);
    expect(await page.evaluate(() => (window as Window & { __fileTextCalls?: number }).__fileTextCalls)).toBe(0);
  } finally {
    await page.evaluate(() => {
      const testWindow = window as Window & { __fileTextDescriptor?: PropertyDescriptor | null; __fileTextCalls?: number };
      if (testWindow.__fileTextDescriptor) Object.defineProperty(Blob.prototype, 'text', testWindow.__fileTextDescriptor);
      else delete (Blob.prototype as { text?: Blob['text'] }).text;
      delete testWindow.__fileTextDescriptor;
      delete testWindow.__fileTextCalls;
    });
  }
});

test('accepted candidate facts retain unverified source claims and reject unrecognized sources', async ({ page }) => {
  const marker = 'CROSS_PROJECT_CANDIDATE_SOURCE_MARKER';
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'cross-project-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'cross-project-source', title: 'Cross-project candidate source',
      messages: [{ id: 'cross-project-source-message', role: 'user', content: 'The accepted source must retain ' + marker + '.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('Cross-project evidence project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await setupLocalProjectTrust(page, library);

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  const sourceRecords = (await readFile(backupPath!, 'utf8')).split(String.fromCharCode(10)).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; projectId?: string; data?: { id?: string; currentVersion?: number; sessionId?: string;
      version?: number; content?: string; platform?: string; sourceName?: string; sourceId?: string } });
  const projectId = sourceRecords.find(record => record.type === 'threadpack_project')?.projectId;
  const session = sourceRecords.find(record => record.type === 'session')?.data;
  const revision = sourceRecords.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  const sourceMessage = revision?.content?.split(String.fromCharCode(10)).filter(Boolean)
    .map(line => JSON.parse(line) as { id?: string; content?: string }).find(message => message.content?.includes(marker));
  expect(projectId).toBeTruthy();
  expect(sourceMessage?.id).toBeTruthy();

  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const sourceProjectId = 'synthetic-workbuddy-origin-project';
  const migration = await createProjectBackupMigration(projectId!, sourceProjectId, 9, digest('synthetic source migration'),
    'manifest-verified', emptyBackupRecordCounts(), Date.now());
  await page.evaluate(async ({ targetProjectId, migration }) => {
    const openRequest = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      openRequest.onsuccess = () => resolve(openRequest.result);
      openRequest.onerror = () => reject(openRequest.error);
    });
    const transaction = db.transaction('projects', 'readwrite');
    const store = transaction.objectStore('projects');
    const projectRequest = store.get(targetProjectId);
    await new Promise<void>((resolve, reject) => {
      projectRequest.onsuccess = () => {
        const project = projectRequest.result as { migrationHistory?: unknown[] } | undefined;
        if (!project) { reject(new Error('The test project was not found.')); transaction.abort(); return; }
        project.migrationHistory = [migration];
        store.put(project);
      };
      projectRequest.onerror = () => reject(projectRequest.error);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  }, { targetProjectId: projectId!, migration: { ...migration, key: [projectId!, migration.id] } });

  const client = 'workbuddy-cross-project-fixture';
  const idempotencyKey = 'cross-project-source:release-owner';
  const proposal = {
    id: 'mcp-' + digest(JSON.stringify([sourceProjectId, client, idempotencyKey])).slice(0, 40),
    projectId: sourceProjectId,
    sourceProjectId,
    client,
    idempotencyKey,
    sessionId: session!.id,
    sessionVersion: session!.currentVersion,
    messageId: sourceMessage!.id,
    category: 'decision',
    topic: 'Source provenance',
    statement: 'Accepted evidence keeps its migrated source project.',
    evidenceReference: 'WorkBuddy conversation export',
    evidenceQuote: marker,
    createdAt: Date.now(),
  };
  const inboxInput = library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file', { exact: true });
  const inboxLine = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(proposal)), proposal });
  await inboxInput.setInputFiles({ name: 'cross-project-candidate.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(inboxLine) });
  await library.locator('.project-update-inbox-preview').getByRole('button', { name: 'Import previewed file', exact: true }).click();
  const candidate = library.locator('.project-update-item').filter({ hasText: proposal.statement });
  await expect(candidate).toContainText(proposal.statement);
  await expect(candidate).toContainText('Reported source project (unverified)');
  await expect(candidate).toContainText(sourceProjectId);
  await acceptProjectUpdate(candidate);

  const confirmedDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const confirmedPath = await (await confirmedDownload).path();
  const confirmedRecords = (await readFile(confirmedPath!, 'utf8')).split(String.fromCharCode(10)).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { statement?: string; evidence?: {
      projectId?: string; sourceProjectId?: string; sourceIdentity?: { platform?: string; sourceName?: string; sourceId?: string };
    }[] } });
  const confirmedFact = confirmedRecords.find(record => record.type === 'memory' && record.data?.statement === proposal.statement)?.data;
  expect(confirmedFact?.evidence?.[0]).toMatchObject({
    projectId: projectId!,
    sourceProjectId,
    sourceIdentity: {
      platform: session?.platform,
      sourceName: session?.sourceName,
      ...(session?.sourceId ? { sourceId: session.sourceId } : {}),
    },
  });

  const restoreChooser = page.waitForEvent('filechooser');
  await library.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await restoreChooser).setFiles(confirmedPath!);
  const restorePreview = library.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await restorePreview.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect(library.locator('.project-list-item')).toHaveCount(2);
  const projectIds = await library.locator('.project-list-item').evaluateAll(elements => elements
    .map(element => element.getAttribute('data-project-id')).filter((id): id is string => !!id));
  const restoredProjectId = projectIds.find(id => id !== projectId);
  expect(restoredProjectId).toBeTruthy();
  await library.locator('.project-list-item[data-project-id="' + restoredProjectId + '"]').click();
  const restoredFact = await page.evaluate(async ({ targetProjectId, expectedStatement }) => {
    const openRequest = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      openRequest.onsuccess = () => resolve(openRequest.result);
      openRequest.onerror = () => reject(openRequest.error);
    });
    const transaction = db.transaction('memory', 'readonly');
    const request = transaction.objectStore('memory').getAll();
    const records = await new Promise<{ projectId: string; statement: string; evidence?: {
      projectId?: string; sourceProjectId?: string; sourceIdentity?: { platform?: string; sourceName?: string; sourceId?: string };
    }[] }[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return records.find(fact => fact.projectId === targetProjectId && fact.statement === expectedStatement) ?? null;
  }, { targetProjectId: restoredProjectId!, expectedStatement: proposal.statement });
  expect(restoredFact).toMatchObject({
    projectId: restoredProjectId,
    evidence: [{ projectId: restoredProjectId, sourceProjectId,
      sourceIdentity: { platform: session?.platform, sourceName: session?.sourceName,
        ...(session?.sourceId ? { sourceId: session.sourceId } : {}) } }],
  });

  const forgedProposal = { ...proposal, idempotencyKey: 'cross-project-source:forged',
    sourceProjectId: 'unrelated-forged-project', statement: 'A forged source must be rejected.' };
  forgedProposal.id = 'mcp-' + digest(JSON.stringify([forgedProposal.projectId, client, forgedProposal.idempotencyKey])).slice(0, 40);
  const forgedLine = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(forgedProposal)), proposal: forgedProposal });
  await inboxInput.setInputFiles({ name: 'forged-source-candidate.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(forgedLine) });
  await library.locator('.project-update-inbox-preview').getByRole('button', { name: 'Import previewed file', exact: true }).click();
  await expect(library.getByRole('alert')).toContainText('candidate failed validation');
  await expect(library.locator('.project-update-item').filter({ hasText: forgedProposal.statement })).toHaveCount(0);
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: forgedProposal.statement })).toHaveCount(0);
});

test('a WorkBuddy inbox snapshot enters review before a user confirms its fact', async ({ page, browser }) => {
  const marker = 'WORKBUDDY_INBOX_FILE_IMPORT_SOURCE_MARKER';
  await page.addInitScript(() => {
    const testWindow = window as Window & { __threadpackTestNow?: number; __reviewRecoveryFailures?: number };
    testWindow.__threadpackTestNow = Date.now();
    Date.now = () => testWindow.__threadpackTestNow!;
    testWindow.__reviewRecoveryFailures = 0;
  });
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'workbuddy-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'workbuddy-inbox-source', title: 'WorkBuddy candidate source',
      messages: [{ id: 'workbuddy-source-message', role: 'user', content: 'The release owner requires ' + marker + ' before approval.' }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('WorkBuddy inbox review project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('WorkBuddy candidate source');
  const recoveryBundle = await setupLocalProjectTrust(page, library);

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  expect(backupPath).toBeTruthy();
  const backupText = await readFile(backupPath!, 'utf8');
  const records = backupText.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
    type: string;
    projectId?: string;
    data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string };
  });
  const projectId = records.find(record => record.type === 'threadpack_project')?.projectId;
  const session = records.find(record => record.type === 'session')?.data;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  expect(projectId).toBeTruthy();
  expect(session?.id).toBeTruthy();
  expect(session?.currentVersion).toBeGreaterThan(0);
  expect(revision?.content).toBeTruthy();
  const sourceMessage = revision!.content!.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(message => message.content?.includes(marker));
  expect(sourceMessage?.id).toBeTruthy();

  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const candidateCreatedAt = await page.evaluate(() => (window as Window & { __threadpackTestNow?: number }).__threadpackTestNow!);
  const client = 'workbuddy-fixture';
  const idempotencyKey = 'workbuddy-file-review:release-owner';
  const proposal = {
    id: 'mcp-' + digest(JSON.stringify([projectId, client, idempotencyKey])).slice(0, 40),
    projectId,
    client,
    idempotencyKey,
    sessionId: session!.id,
    sessionVersion: session!.currentVersion,
    messageId: sourceMessage!.id,
    category: 'decision',
    topic: 'Release approval',
    statement: 'The release owner requires explicit approval before publishing.',
    evidenceReference: 'WorkBuddy conversation export',
    evidenceQuote: marker,
    createdAt: candidateCreatedAt,
  };
  const inboxLine = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(proposal)), proposal });
  const inboxInput = library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file', { exact: true });
  await inboxInput.setInputFiles({ name: 'workbuddy-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(inboxLine) });
  const preview = library.locator('.project-update-inbox-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('workbuddy-candidate-inbox.jsonl');
  await expect(preview).not.toContainText(proposal.statement);

  const candidate = library.locator('.project-update-item').filter({ hasText: proposal.statement });
  await expect(candidate).toHaveCount(0);
  await preview.getByRole('button', { name: 'Import previewed file', exact: true }).click();
  await expect(candidate).toContainText(proposal.statement);
  await expect(candidate).toContainText('WorkBuddy');
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toHaveCount(0);
  const acceptanceReason = 'The owner confirmed this policy in the release review.';
  await acceptProjectUpdate(candidate, acceptanceReason);
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: proposal.statement })).toBeVisible();

  const confirmedBackupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const confirmedBackupPath = await (await confirmedBackupDownload).path();
  expect(confirmedBackupPath).toBeTruthy();
  const confirmedRecords = (await readFile(confirmedBackupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { id?: string; status?: string; statement?: string; acceptedFactId?: string; event?: { eventType?: string; subjectId?: string; details?: { decisionNote?: string } } } });
  expect(confirmedRecords.some(record => record.type === 'update' && record.data?.statement === proposal.statement
    && record.data.status === 'accepted' && !!record.data.acceptedFactId)).toBe(true);
  expect(confirmedRecords.some(record => record.type === 'memory' && record.data?.statement === proposal.statement
    && record.data.status === 'confirmed')).toBe(true);
  const acceptedFact = confirmedRecords.find(record => record.type === 'memory' && record.data?.statement === proposal.statement)?.data;
  const acceptedEvent = confirmedRecords.find(record => record.type === 'trust_event' && record.data?.event?.eventType === 'claim.confirmed'
    && record.data.event.subjectId === acceptedFact?.id)?.data?.event;
  expect(acceptedEvent?.details?.decisionNote).toBe(acceptanceReason);

  const rejectionKey = 'workbuddy-file-review:reasoned-rejection';
  const rejectedProposal = {
    ...proposal,
    idempotencyKey: rejectionKey,
    topic: 'Deferred release note',
    statement: 'A release note should promise automatic publishing.',
    createdAt: candidateCreatedAt,
  };
  rejectedProposal.id = 'mcp-' + digest(JSON.stringify([projectId, client, rejectionKey])).slice(0, 40);
  const rejectedInboxLine = JSON.stringify({
    type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(rejectedProposal)), proposal: rejectedProposal,
  });
  await inboxInput.setInputFiles({ name: 'rejected-candidate-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(rejectedInboxLine) });
  await library.locator('.project-update-inbox-preview').getByRole('button', { name: 'Import previewed file', exact: true }).click();
  const rejectedCandidate = library.locator('.project-update-item').filter({ hasText: rejectedProposal.statement });
  await expect(rejectedCandidate).toContainText(rejectedProposal.statement);
  const rejectionReason = 'This claim conflicts with the release approval policy.';
  await rejectedCandidate.getByRole('button', { name: 'Reject', exact: true }).click();
  const rejectionConfirmation = rejectedCandidate.locator('.project-update-reject-confirmation');
  await rejectionConfirmation.getByRole('textbox', { name: 'Decision reason', exact: true }).fill(rejectionReason);
  await page.evaluate(() => {
    const testWindow = window as Window & { __rejectedDecisionAborts?: number };
    const prototype = IDBObjectStore.prototype;
    const originalAdd = prototype.add;
    prototype.add = function (value: unknown, key?: IDBValidKey) {
      const request = key === undefined ? originalAdd.call(this, value) : originalAdd.call(this, value, key);
      const event = (value as { event?: { eventType?: string } } | null)?.event;
      if (this.name === 'trustEvents' && event?.eventType === 'project-update.rejected') {
        const transaction = this.transaction;
        request.addEventListener('success', () => {
          prototype.add = originalAdd;
          testWindow.__rejectedDecisionAborts = (testWindow.__rejectedDecisionAborts ?? 0) + 1;
          transaction.abort();
        }, { once: true });
      }
      return request;
    };
  });
  await rejectionConfirmation.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(library.getByRole('alert')).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { __rejectedDecisionAborts?: number }).__rejectedDecisionAborts)).toBe(1);
  await expect(rejectedCandidate.locator('.project-update-reject-confirmation')).toBeVisible();
  await expect(rejectedCandidate.getByRole('button', { name: 'Reject', exact: true })).toBeEnabled();
  await rejectedCandidate.locator('.project-update-reject-confirmation').getByRole('button', { name: 'Reject', exact: true }).click();
  const rejectedHistory = library.locator('.project-update-item').filter({ hasText: rejectedProposal.statement });
  await expect(rejectedHistory).toContainText(rejectionReason);
  await expect(rejectedHistory).toContainText('Decision reason authenticated by this local project key');
  await expect(library.locator('.memory-fact').filter({ hasText: rejectedProposal.statement })).toHaveCount(0);
  const rejectedBackupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const rejectedBackupPath = await (await rejectedBackupDownload).path();
  const rejectedRecords = (await readFile(rejectedBackupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; data?: { status?: string; statement?: string; reviewNote?: string; reviewTrustEventId?: string;
      statusHistory?: { status: string; changedAt: number }[]; event?: { eventType?: string; subjectId?: string; details?: { decisionNote?: string } } } });
  const updateStates = rejectedRecords.filter(record => record.type === 'update').map(record => ({
    statement: record.data?.statement, status: record.data?.status,
    statusHistory: record.data?.statusHistory?.map(change => change.status),
  })).sort((first, second) => String(first.statement).localeCompare(String(second.statement)));
  expect(updateStates, JSON.stringify(updateStates)).toMatchObject([
    { statement: rejectedProposal.statement, status: 'rejected', statusHistory: ['pending', 'reviewing', 'pending', 'reviewing', 'rejected'] },
    { statement: proposal.statement, status: 'accepted', statusHistory: ['pending', 'reviewing', 'accepted'] },
  ]);
  const exportedRejection = rejectedRecords.find(record => record.type === 'update' && record.data?.statement === rejectedProposal.statement)?.data;
  expect(exportedRejection?.statusHistory?.map(change => change.status)).toEqual(['pending', 'reviewing', 'pending', 'reviewing', 'rejected']);
  expect(exportedRejection?.statusHistory?.map(change => change.changedAt)).toEqual(expect.arrayContaining([expect.any(Number)]));
  expect(rejectedRecords.some(record => record.type === 'update' && record.data?.statement === rejectedProposal.statement
    && record.data.status === 'rejected' && record.data.reviewNote === rejectionReason && !!record.data.reviewTrustEventId)).toBe(true);
  const rejectionEvent = rejectedRecords.find(record => record.type === 'trust_event'
    && record.data?.event?.eventType === 'project-update.rejected' && record.data.event.subjectId === rejectedProposal.id)?.data?.event;
  expect(rejectionEvent).toMatchObject({
    eventType: 'project-update.rejected', subjectId: rejectedProposal.id,
    details: { proposalId: rejectedProposal.id, toStatus: 'rejected', decisionNote: rejectionReason },
  });
  const restoredPage = await browser.newPage();
  try {
    await restoredPage.goto(new URL(page.url()).origin);
    await restoredPage.getByRole('button', { name: 'Projects', exact: true }).click();
    const restoredLibrary = restoredPage.getByRole('dialog', { name: 'Local project library', exact: true });
    await restoredLibrary.getByLabel('Project name', { exact: true }).fill('Rejected note import target');
    await restoredLibrary.getByRole('button', { name: 'Create project', exact: true }).click();
    const restoreChooser = restoredPage.waitForEvent('filechooser');
    await restoredLibrary.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
    await (await restoreChooser).setFiles(rejectedBackupPath!);
    const restorePreview = restoredLibrary.getByRole('region', { name: 'Review backup before restoring', exact: true });
    await restorePreview.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
    await expect.poll(async () => JSON.stringify({
      projectCount: await restoredLibrary.locator('.project-list-item').count(),
      projectNames: await restoredLibrary.locator('.project-list-item').allTextContents(),
      alerts: await restoredPage.getByRole('alert').allTextContents(),
      restorePreviewCount: await restorePreview.count(),
    }), { timeout: 30_000 }).toContain('"projectCount":2');
    const importedProject = restoredLibrary.locator('.project-list-item').filter({ hasText: 'WorkBuddy inbox review project' });
    await importedProject.click();
    const restoredRejection = restoredLibrary.locator('.project-update-item').filter({ hasText: rejectedProposal.statement });
    await expect(restoredRejection).toContainText(rejectionReason);
    await expect(restoredRejection).toContainText('Decision reason is not authenticated on this device');
    await expect(restoredLibrary.locator('.memory-fact').filter({ hasText: rejectedProposal.statement })).toHaveCount(0);
    const trustPanel = restoredLibrary.getByLabel('Verifiable project confirmations');
    await trustPanel.locator('input[type="file"]').setInputFiles({
      name: 'recovery-kit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(recoveryBundle)),
    });
    await trustPanel.locator('input[type="password"]').fill('synthetic-stage-one-recovery-passphrase');
    await trustPanel.locator('input:not([type])').fill(recoveryBundle.publicKeyFingerprint);
    await trustPanel.getByRole('button', { name: 'Re-trust this device', exact: true }).click();
    await expect(trustPanel).toContainText('Signed confirmations are enabled on this device.');
    await expect(restoredLibrary.locator('.project-update-item').filter({ hasText: rejectedProposal.statement }))
      .toContainText('Decision reason authenticated by this local project key');
  } finally {
    await restoredPage.close();
  }

  const recoveryKey = 'workbuddy-file-review:double-failure-recovery';
  const recoveryProposal = {
    ...proposal,
    idempotencyKey: recoveryKey,
    topic: 'Review transaction recovery',
    statement: 'A failed review must recover its saved fact after the stale lease expires.',
    createdAt: candidateCreatedAt,
  };
  recoveryProposal.id = 'mcp-' + digest(JSON.stringify([projectId, client, recoveryKey])).slice(0, 40);
  const recoveryInboxLine = JSON.stringify({
    type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(recoveryProposal)), proposal: recoveryProposal,
  });
  await inboxInput.setInputFiles({ name: 'recoverable-review-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(recoveryInboxLine) });
  await library.locator('.project-update-inbox-preview').getByRole('button', { name: 'Import previewed file', exact: true }).click();
  const recoveryCandidate = library.locator('.project-update-item').filter({ hasText: recoveryProposal.statement });
  await expect(recoveryCandidate).toContainText(recoveryProposal.statement);
  await page.evaluate(() => {
    const testWindow = window as Window & { __reviewRecoveryFailures?: number };
    const prototype = IDBObjectStore.prototype;
    const originalPut = prototype.put;
    prototype.put = function (value: unknown, key?: IDBValidKey) {
      const record = value as { status?: string } | null;
      const request = key === undefined ? originalPut.call(this, value) : originalPut.call(this, value, key);
      if (this.name === 'updates' && record?.status === 'accepted' && (testWindow.__reviewRecoveryFailures ?? 0) < 2) {
        testWindow.__reviewRecoveryFailures = (testWindow.__reviewRecoveryFailures ?? 0) + 1;
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
      }
      return request;
    };
  });
  await acceptProjectUpdate(recoveryCandidate, 'The verified work was accepted after retry.');
  await expect(library.getByRole('alert')).toContainText('Recovery also failed');
  expect(await page.evaluate(() => (window as Window & { __reviewRecoveryFailures?: number }).__reviewRecoveryFailures)).toBe(2);
  await expect(recoveryCandidate).toContainText('Review started');
  await page.evaluate(() => {
    const testWindow = window as Window & { __threadpackTestNow?: number };
    testWindow.__threadpackTestNow! += 10 * 60_000;
  });
  await expect(recoveryCandidate).toContainText('accepted', { timeout: 15_000 });
  const recoveredFact = library.locator('.memory-fact.confirmed').filter({ hasText: recoveryProposal.statement });
  await expect(recoveredFact).toHaveCount(1);
  const recoveredReason = recoveredFact.locator('.memory-status-history');
  await recoveredReason.locator('summary').click();
  await expect(recoveredReason).toContainText('Decision reason: The verified work was accepted after retry.');
  await expect(recoveredReason).toContainText('Decision reason authenticated by this local project key');

  const forgedProposal = {
    ...proposal,
    idempotencyKey: 'workbuddy-file-review:forged-project',
    projectId: 'another-local-project',
    statement: 'A cross-project inbox item must stay unavailable.',
  };
  forgedProposal.id = 'mcp-' + digest(JSON.stringify([forgedProposal.projectId, client, forgedProposal.idempotencyKey])).slice(0, 40);
  const forgedInboxLine = JSON.stringify({
    type: 'threadpack_update', version: 1,
    fingerprint: digest(JSON.stringify(forgedProposal)), proposal: forgedProposal,
  });
  await inboxInput.setInputFiles({ name: 'forged-project-inbox.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(forgedInboxLine) });
  await library.locator('.project-update-inbox-preview').getByRole('button', { name: 'Import previewed file', exact: true }).click();
  await expect(library.getByRole('alert')).toContainText('candidate failed validation');
  await expect(library.locator('.project-update-item').filter({ hasText: forgedProposal.statement })).toHaveCount(0);
  await expect(library.locator('.memory-fact.confirmed').filter({ hasText: forgedProposal.statement })).toHaveCount(0);
});

test('pending task updates show the client-submitted progress state', async ({ page }) => {
  const marker = 'WORKBUDDY_TASK_PROGRESS_SOURCE_MARKER';
  await page.goto('/');
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'workbuddy-task-source.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'workbuddy-task-source', title: 'WorkBuddy task progress source',
      messages: [{ id: 'workbuddy-task-message', role: 'user', content: 'The owner has not started the release review. ' + marker }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await library.getByLabel('Project name', { exact: true }).fill('WorkBuddy task progress project');
  await library.getByRole('button', { name: 'Create project', exact: true }).click();
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(library.locator('.project-session-item')).toContainText('WorkBuddy task progress source');

  const backupDownload = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await backupDownload).path();
  expect(backupPath).toBeTruthy();
  const records = (await readFile(backupPath!, 'utf8')).split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line) as { type: string; projectId?: string; data?: { id?: string; currentVersion?: number; sessionId?: string; version?: number; content?: string } });
  const projectId = records.find(record => record.type === 'threadpack_project')?.projectId;
  const session = records.find(record => record.type === 'session')?.data;
  const revision = records.find(record => record.type === 'revision' && record.data?.sessionId === session?.id
    && record.data?.version === session?.currentVersion)?.data;
  expect(projectId).toBeTruthy();
  expect(session?.id).toBeTruthy();
  const message = revision?.content?.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as { id?: string; content?: string })
    .find(item => item.content?.includes(marker));
  expect(message?.id).toBeTruthy();

  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const client = 'workbuddy-task-progress-fixture';
  const idempotencyKey = 'workbuddy-task-progress:release-review';
  const proposal = {
    id: 'mcp-' + digest(JSON.stringify([projectId, client, idempotencyKey])).slice(0, 40),
    projectId, client, idempotencyKey, sessionId: session!.id, sessionVersion: session!.currentVersion,
    messageId: message!.id, category: 'task', taskState: 'not-started', topic: 'Release review',
    statement: 'The release owner has not started the final review.', evidenceReference: 'WorkBuddy conversation export',
    evidenceQuote: marker, createdAt: Date.now(),
  };
  const input = library.getByLabel('WorkBuddy or MCP candidate inbox JSONL file', { exact: true });
  const line = JSON.stringify({ type: 'threadpack_update', version: 1, fingerprint: digest(JSON.stringify(proposal)), proposal });
  await input.setInputFiles({ name: 'workbuddy-task-progress.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(line) });
  await library.locator('.project-update-inbox-preview').getByRole('button', { name: 'Import previewed file', exact: true }).click();

  const candidate = library.locator('.project-update-item').filter({ hasText: proposal.statement });
  await expect(candidate).toContainText(proposal.statement);
  await expect(candidate).toContainText('Task progress');
  await expect(candidate).toContainText('Not started');
  await candidate.getByRole('button', { name: 'Recheck saved citation', exact: true }).click();
  await expect(candidate).toContainText('Citation matches the saved local revision. This does not verify the client identity.');
  const rewriteCandidateQuote = async (quote: string) => page.evaluate(({ projectId: currentProjectId, proposalId, evidenceQuote }) => new Promise<void>((resolve, reject) => {
    const openRequest = indexedDB.open('threadpack-project-library');
    openRequest.onerror = () => reject(openRequest.error);
    openRequest.onsuccess = () => {
      const database = openRequest.result;
      const transaction = database.transaction(['updates'], 'readwrite');
      const store = transaction.objectStore('updates');
      const readRequest = store.get(currentProjectId + '\0' + proposalId);
      readRequest.onerror = () => reject(readRequest.error);
      readRequest.onsuccess = () => {
        if (!readRequest.result) { reject(new Error('Candidate fixture is unavailable.')); return; }
        readRequest.result.evidenceQuote = evidenceQuote;
        store.put(readRequest.result);
      };
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => { database.close(); reject(transaction.error); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
  }), { projectId: projectId!, proposalId: proposal.id, evidenceQuote: quote });
  await rewriteCandidateQuote('tampered citation text');
  await candidate.getByRole('button', { name: 'Recheck saved citation', exact: true }).click();
  await expect(candidate).toContainText('Citation does not match the saved local revision.');
  await expect(candidate).toContainText('The saved message or quote does not match the citation.');
  await rewriteCandidateQuote(marker);
  await candidate.getByRole('button', { name: 'Recheck saved citation', exact: true }).click();
  await expect(candidate).toContainText('Citation matches the saved local revision. This does not verify the client identity.');
  await setupLocalProjectTrust(page, library);
  await acceptProjectUpdate(candidate);
  const acceptedHistory = library.locator('.project-update-list[aria-label="Update audit history"] .project-update-item')
    .filter({ hasText: proposal.statement });
  await expect(acceptedHistory).toContainText('accepted');
  const citationDetails = acceptedHistory.locator('details.project-update-citation');
  await citationDetails.locator('summary').click();
  await expect(citationDetails.locator('blockquote')).toHaveText(marker);
  await acceptedHistory.getByRole('button', { name: 'Recheck saved citation', exact: true }).click();
  await expect(acceptedHistory).toContainText('Citation matches the saved local revision. This does not verify the client identity.');
  await acceptedHistory.getByRole('button', { name: 'Open accepted fact', exact: true }).click();
  const focusedFact = library.locator('.memory-fact-focused');
  await expect(focusedFact).toContainText(proposal.statement);
  await expect(focusedFact).toBeFocused();
});
