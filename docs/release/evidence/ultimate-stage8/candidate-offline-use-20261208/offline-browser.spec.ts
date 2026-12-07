import { test, expect } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile, realpath, readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// This harness deliberately imports no product source, store, locale or helpers.
// The product must run from the supplied standalone file with default browser security.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
type Row = Record<string, any>;
interface Binding {
  htmlPath: string; htmlSha256: string; manifestPath: string; manifestSha256: string;
  expectedSourceCommit: string;
}
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const sourceConversationId = 'synthetic-offline-stable-source';
const sourceTitle = 'Synthetic offline historical conversation';
const projectName = 'Synthetic standalone offline project';
const topic = 'Synthetic offline history policy';
const statement = 'Review the historical source before using the revised policy.';
const quote = '原文 café 🧪 exact offline historical excerpt';
const rawMessageIds = Array.from({ length: 10 }, (_, index) => `source/"message"/${index + 1}: 文档`);
const originalContent = `Synthetic prefix 文档. ${quote}. Synthetic unchanged suffix.`;
const sourceMessages = (version: number) => rawMessageIds.map((id, index) => ({ id, role: 'user',
  content: index === 2 ? version === 1 ? originalContent : 'Synthetic revision two replaces the earlier historical policy.'
    : `Synthetic offline message ${index + 1} remains complete.` }));
const stages = [
  'standalone package identity and genuine file capabilities in empty context A',
  'ordinary import creates a project and saves the first conversation version',
  'the revised ordinary import appends version two while preserving history',
  'historical review memory has exact source binding and survives a file reload',
  'the actual complete v9 backup download passes independent integrity checks',
  'empty context B restores that download with precise historical binding',
];

async function rows(page: Page): Promise<Record<string, Row[]>> {
  return page.evaluate(async () => {
    const opening = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((accept, reject) => {
      opening.onsuccess = () => accept(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    try {
      const names = [...database.objectStoreNames];
      const transaction = database.transaction(names, 'readonly');
      const done = new Promise<void>((accept, reject) => {
        transaction.oncomplete = () => accept();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const entries = await Promise.all(names.map(name => new Promise<[string, Row[]]>((accept, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => accept([name, request.result]);
        request.onerror = () => reject(request.error);
      })));
      await done;
      return Object.fromEntries(entries);
    } finally { database.close(); }
  });
}

async function capabilities(page: Page): Promise<Row> {
  return page.evaluate(async () => {
    let digest: string;
    try {
      await crypto.subtle.digest('SHA-256', new Uint8Array());
      digest = 'available';
    } catch (error) { digest = error instanceof Error ? error.name : 'unavailable'; }
    return { protocol: location.protocol, origin: location.origin, secureContext: isSecureContext,
      indexedDbApi: typeof indexedDB === 'object', webCryptoDigest: digest,
      inlineWorkerApi: typeof Worker === 'function',
      opfsApiPresent: typeof navigator.storage?.getDirectory === 'function',
      showSaveFilePickerPresent: typeof (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function',
      note: 'OPFS and native picker presence only; no handle, permission request or replacement API.' };
  });
}

async function openProjects(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

async function importConversation(page: Page, version: number): Promise<void> {
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: `synthetic-offline-v${version}.json`, mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ id: sourceConversationId, title: sourceTitle, messages: sourceMessages(version) })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.message-card')).toHaveCount(10);
  await expect(page.locator('.messages-list')).toContainText(version === 1 ? quote : 'Synthetic revision two replaces');
}

function revisionMessages(revision: Row): Row[] {
  return String(revision.content).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as Row)
    .filter(record => record.type !== 'threadpack_session' && record.type !== 'threadpack_event')
    .map(record => record.type === 'threadpack_message' ? record.message : record);
}

function assertHistoricalBinding(fact: Row, revision: Row, targetProjectId: string, sourceProjectId: string): Row {
  expect(fact.projectId).toBe(targetProjectId);
  expect(fact.origin).toBe('user');
  expect(fact.status).toBe('needs-review');
  expect(fact.topic).toBe(topic);
  expect(fact.statement).toBe(statement);
  expect(fact.confirmationEventId).toBeUndefined();
  expect(fact.evidence).toHaveLength(1);
  const evidence = fact.evidence[0] as Row;
  const messages = revisionMessages(revision);
  expect(messages).toHaveLength(10);
  const message = messages[2]!;
  expect(message.id).toBe('message-3');
  expect(message.provenance.platformId).toBe(rawMessageIds[2]);
  expect(message.content).toBe(originalContent);
  expect(sha(String(revision.content))).toBe(revision.fingerprint);
  expect(evidence.kind).toBe('conversation');
  expect(evidence.projectId).toBe(targetProjectId);
  expect(evidence.sourceProjectId).toBe(sourceProjectId);
  expect(evidence.sessionId).toBe(revision.sessionId);
  expect(evidence.version).toBe(1);
  expect(evidence.messageId).toBe(message.id);
  expect(evidence.quote).toBe(quote);
  expect(evidence.revisionFingerprint).toBe(revision.fingerprint);
  expect(evidence.messageFingerprintVersion).toBe(2);
  expect(evidence.messageFingerprint).toBe(sha(JSON.stringify(['threadpack-message-v2', sourceProjectId,
    revision.sessionId, 1, message.id, message.role, message.timestamp ?? '', message.content])));
  expect(evidence.quoteFingerprint).toBe(sha(quote));
  const quoteStart = Buffer.byteLength(originalContent.slice(0, originalContent.indexOf(quote)));
  expect(evidence.quoteByteRange).toEqual({ start: quoteStart, end: quoteStart + Buffer.byteLength(quote) });
  expect(evidence.sourceIdentity).toEqual({ platform: revision.platform, sourceName: revision.sourceName, sourceId: revision.sourceId });
  expect(evidence.bindingStatus).toBe('source_matched');
  expect(evidence.verification).toBe('source-matched');
  expect(evidence.relation).toBe('unverified');
  expect(evidence.relationBasis).toBe('none');
  return evidence;
}

function independentBackupCheck(contents: Buffer, sourceProjectId: string): Row {
  const records: Row[] = contents.toString('utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const header = records[0]!;
  const manifest = records.at(-1)!;
  expect(header.type).toBe('threadpack_project');
  expect(header.version).toBe(9);
  expect(header.projectId).toBe(sourceProjectId);
  expect(header.project.name).toBe(projectName);
  expect([header.sessionCount, header.revisionCount, header.factCount]).toEqual([1, 2, 1]);
  const expectedCounts = { session: 1, revision: 2, memory: 1, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 };
  const actualCounts = Object.fromEntries(Object.keys(expectedCounts).map(type => [type, records.filter(record => record.type === type).length]));
  expect(actualCounts).toEqual(expectedCounts);
  expect(manifest.type).toBe('manifest');
  expect(manifest.version).toBe(1);
  expect(records).toHaveLength(6);
  let chain = 'threadpack-project-backup-record-chain-v1';
  for (const record of records.slice(0, -1)) {
    let digest: string;
    if (record.type === 'revision') {
      const data = record.data as Row;
      expect(sha(String(data.content))).toBe(data.fingerprint);
      const { sessionId, version, fingerprint, title, platform, sourceId, format, messageCount, sourceName, createdAt } = data;
      digest = sha(JSON.stringify({ type: 'revision', data: { sessionId, version, fingerprint, title, platform,
        ...(typeof sourceId === 'string' ? { sourceId } : {}), format, messageCount, sourceName, createdAt } }));
    } else if (typeof record.fingerprint === 'string') {
      expect(sha(JSON.stringify(record.data))).toBe(record.fingerprint);
      digest = sha(`${record.type}\0${record.fingerprint}`);
    } else digest = sha(JSON.stringify(record));
    chain = sha(`${chain}\0${digest}`);
  }
  expect(manifest.recordCount).toBe(records.length - 1);
  expect(manifest.recordCounts).toEqual(expectedCounts);
  expect(manifest.recordChainHash).toBe(chain);
  const fact = records.find(record => record.type === 'memory')!.data;
  const revision = records.find(record => record.type === 'revision' && record.data.version === 1)!.data;
  assertHistoricalBinding({ ...fact, projectId: sourceProjectId }, revision, sourceProjectId, sourceProjectId);
  return { bytes: contents.length, sha256: sha(contents), version: 9, recordCount: records.length,
    recordCounts: actualCounts, manifestRecordCount: manifest.recordCount, chainHash: chain,
    revisionFingerprints: records.filter(record => record.type === 'revision').map(record => record.data.fingerprint),
    independentIntegrityPassed: true };
}

test('a standalone candidate HTML preserves historical review memory through an offline backup into a fresh context', async ({ browser }) => {
  test.setTimeout(180_000);
  const bindingPath = process.env.THREADPACK_OFFLINE_BINDING;
  const output = process.env.THREADPACK_OFFLINE_LOCAL_OUTPUT;
  if (!bindingPath || !output) throw new Error('Use the dedicated runner with an exact candidate binding and fresh output directory.');
  const binding = JSON.parse((await readFile(bindingPath, 'utf8')).replace(/^\uFEFF/, '')) as Binding;
  const productUrl = pathToFileURL(binding.htmlPath).href;
  const observations: Row = { status: 'RUNNING', stages: stages.map(title => ({ title, status: 'NOT_REACHED' })),
    network: { httpAttempts: 0, blockedHttp: 0, unexpectedFileRequests: [], websocketAttempts: 0 },
    capabilities: {}, pageErrors: [], localOutputOnly: true, ordinaryImport: { messageId: 'message-3', sourcePlatformId: rawMessageIds[2] } };
  const contexts: BrowserContext[] = [];
  const pages: Page[] = [];
  const record = async () => writeFile(join(output, 'observations.json'), JSON.stringify(observations, null, 2) + '\n');
  const run = async (index: number, action: () => Promise<void>) => test.step(stages[index]!, async () => {
    const stage = observations.stages[index];
    stage.status = 'RUNNING'; stage.startedAt = new Date().toISOString();
    const timer = Date.now();
    await record();
    try { await action(); stage.status = 'PASSED'; }
    catch (error) { stage.status = 'FAILED'; stage.error = error instanceof Error ? { name: error.name, message: error.message } : { name: 'UnknownError' }; throw error; }
    finally { stage.durationMs = Date.now() - timer; await record(); }
  });
  const newContext = async (name: string) => {
    const context = await browser.newContext({ offline: true, acceptDownloads: true, locale: 'en-US', serviceWorkers: 'block' });
    contexts.push(context);
    context.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol === 'http:' || url.protocol === 'https:') observations.network.httpAttempts++;
      if (url.protocol === 'file:' && url.href !== productUrl) observations.network.unexpectedFileRequests.push({ context: name, basename: basename(fileURLToPath(url)) });
    });
    await context.route(/^https?:\/\//, async route => { observations.network.blockedHttp++; await route.abort('blockedbyclient'); });
    const page = await context.newPage();
    pages.push(page);
    page.on('pageerror', error => { observations.pageErrors.push({ context: name, name: error.name, message: error.message }); });
    page.on('websocket', () => { observations.network.websocketAttempts++; });
    await page.goto(productUrl);
    observations.capabilities[name] = await capabilities(page);
    return page;
  };
  let pageA!: Page;
  let dialogA!: Locator;
  let sourceRows!: Record<string, Row[]>;
  let sourceProjectId!: string;
  let sourceSessionId!: string;
  let sourceEvidence!: Row;
  let backupBytes!: Buffer;
  try {
    await run(0, async () => {
      const actualHtml = await readFile(binding.htmlPath);
      const actualManifest = await readFile(binding.manifestPath);
      expect(sha(actualHtml)).toBe(binding.htmlSha256);
      expect(sha(actualManifest)).toBe(binding.manifestSha256);
      const manifest = JSON.parse(actualManifest.toString('utf8'));
      expect(manifest.format).toBe('threadpack_local_candidate');
      expect(manifest.source.commit).toBe(binding.expectedSourceCommit);
      const artifact = manifest.files.find((file: Row) => file.name === basename(binding.htmlPath));
      expect(artifact).toEqual({ name: basename(binding.htmlPath), bytes: actualHtml.length, sha256: binding.htmlSha256 });
      const repository = await realpath(fileURLToPath(new URL('../../../../../', import.meta.url)));
      const html = await realpath(binding.htmlPath);
      const candidateRelative = relative(repository, html);
      expect(isAbsolute(candidateRelative) || candidateRelative === '..'
        || candidateRelative.startsWith('../') || candidateRelative.startsWith('..\\')).toBe(true);
      expect((await readdir(dirname(html), { withFileTypes: true })).some(entry => entry.isDirectory() && ['src', 'node_modules'].includes(entry.name))).toBe(false);
      observations.package = { htmlBytes: actualHtml.length, htmlSha256: sha(actualHtml), manifestSha256: sha(actualManifest),
        sourceCommit: manifest.source.commit, sourceTree: manifest.source.tree, packageVersion: manifest.source.packageVersion,
        status: manifest.status, location: 'Independent directory outside the repository; product has no source imports.' };
      pageA = await newContext('A');
      expect(observations.capabilities.A.protocol).toBe('file:');
      expect(observations.capabilities.A.webCryptoDigest).toBe('available');
      dialogA = await openProjects(pageA);
      await expect(dialogA.locator('.project-list-item')).toHaveCount(0);
      const empty = await rows(pageA);
      expect(empty.projects).toHaveLength(0);
      observations.emptyContextA = { projects: empty.projects!.length, actualIndexedDbRead: 'passed' };
      await dialogA.getByRole('button', { name: 'Close', exact: true }).click();
    });
    await run(1, async () => {
      await importConversation(pageA, 1);
      dialogA = await openProjects(pageA);
      await dialogA.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(projectName);
      await dialogA.getByRole('button', { name: 'Create project', exact: true }).click();
      await expect(dialogA.locator('.project-list-item')).toHaveCount(1);
      await dialogA.getByRole('button', { name: /Save current conversation/ }).click();
      await expect(dialogA.locator('.project-session-item')).toContainText('Version 1');
      sourceRows = await rows(pageA);
      expect(sourceRows.sessions).toHaveLength(1);
      expect(sourceRows.revisions).toHaveLength(1);
      sourceProjectId = sourceRows.projects![0]!.id;
      sourceSessionId = sourceRows.sessions![0]!.id;
      expect(sourceRows.sessions![0]!.sourceId).toBe(sourceConversationId);
      await writeFile(join(output, 'synthetic-context-a-v1.json'), JSON.stringify(sourceRows, null, 2));
      await dialogA.getByRole('button', { name: 'Close', exact: true }).click();
    });
    await run(2, async () => {
      await importConversation(pageA, 2);
      dialogA = await openProjects(pageA);
      await dialogA.getByRole('button', { name: /Save current conversation/ }).click();
      await expect(dialogA.locator('.project-session-item')).toHaveCount(1);
      await expect(dialogA.locator('.project-session-item')).toContainText('Version 2');
      await dialogA.getByRole('button', { name: 'Version history', exact: true }).click();
      await expect(dialogA.locator('.project-history-item')).toHaveCount(2);
      sourceRows = await rows(pageA);
      expect(sourceRows.sessions).toHaveLength(1);
      expect(sourceRows.revisions).toHaveLength(2);
      expect(sourceRows.sessions![0]!.id).toBe(sourceSessionId);
      const revisions = sourceRows.revisions!.sort((a, b) => a.version - b.version);
      expect(revisionMessages(revisions[0]!)[2]!.content).toBe(originalContent);
      expect(revisionMessages(revisions[1]!)[2]!.content).toBe(sourceMessages(2)[2]!.content);
      observations.history = { sessionCount: 1, currentVersion: 2, versions: revisions.map(row => row.version),
        historicalBodyPreserved: true, revisedBodyDifferent: true };
    });
    await run(3, async () => {
      await dialogA.getByRole('button', { name: 'Add fact', exact: true }).click();
      const form = dialogA.locator('.memory-form');
      await form.getByRole('textbox', { name: 'Topic', exact: true }).fill(topic);
      await form.getByRole('textbox', { name: 'Fact or current state', exact: true }).fill(statement);
      await form.getByRole('combobox', { name: 'Evidence type', exact: true }).selectOption('conversation');
      await form.getByRole('combobox', { name: 'Conversation', exact: true }).selectOption(sourceSessionId);
      const version = form.getByRole('combobox', { name: 'Evidence version', exact: true });
      await expect(version).toBeEnabled();
      await version.selectOption('1');
      const message = form.getByRole('combobox', { name: 'Cited message', exact: true });
      await expect(message).toBeEnabled();
      await message.selectOption('message-3');
      await form.getByRole('textbox', { name: 'Exact excerpt', exact: true }).fill(quote);
      await form.getByRole('button', { name: 'Save for review', exact: true }).click();
      await expect(form).toHaveCount(0);
      await expect(dialogA.getByRole('button', { name: 'Add fact', exact: true })).toBeEnabled();
      sourceRows = await rows(pageA);
      expect(sourceRows.memory).toHaveLength(1);
      expect(sourceRows.trustEvents).toHaveLength(0);
      sourceEvidence = assertHistoricalBinding(sourceRows.memory![0]!, sourceRows.revisions!.find(row => row.version === 1)!, sourceProjectId, sourceProjectId);
      await pageA.reload();
      dialogA = await openProjects(pageA);
      await expect(dialogA.locator('.project-list-item')).toHaveCount(1);
      await dialogA.locator('.project-list-item').click();
      await expect(dialogA.locator('.memory-fact')).toHaveCount(1);
      const persisted = await rows(pageA);
      expect(persisted.memory).toEqual(sourceRows.memory);
      expect(persisted.sessions).toEqual(sourceRows.sessions);
      expect(persisted.revisions).toEqual(sourceRows.revisions);
      sourceRows = persisted;
      await writeFile(join(output, 'synthetic-context-a.json'), JSON.stringify(sourceRows, null, 2));
      observations.reviewMemory = { status: 'needs-review', origin: 'user', version: 1, messageId: 'message-3',
        sourcePlatformId: rawMessageIds[2], bindingStatus: sourceEvidence.bindingStatus, relation: sourceEvidence.relation,
        relationBasis: sourceEvidence.relationBasis, quoteFingerprint: sourceEvidence.quoteFingerprint,
        revisionFingerprint: sourceEvidence.revisionFingerprint, reloadPersistence: true, confirmationEvents: 0 };
    });
    await run(4, async () => {
      const pending = pageA.waitForEvent('download');
      await dialogA.getByRole('button', { name: 'Download backup', exact: true }).click();
      const downloaded = await pending;
      expect(await downloaded.failure()).toBeNull();
      const savedPath = join(output, 'synthetic-full-project-backup.jsonl');
      await downloaded.saveAs(savedPath);
      backupBytes = await readFile(savedPath);
      observations.backup = independentBackupCheck(backupBytes, sourceProjectId);
      observations.backup.suggestedFilenameMatches = downloaded.suggestedFilename() === `threadpack-project-${sourceProjectId.slice(0, 8)}.jsonl`;
      expect(observations.backup.suggestedFilenameMatches).toBe(true);
    });
    await run(5, async () => {
      const pageB = await newContext('B');
      const dialogB = await openProjects(pageB);
      await expect(dialogB.locator('.project-list-item')).toHaveCount(0);
      const empty = await rows(pageB);
      expect(empty.projects).toHaveLength(0);
      expect(empty.sessions).toHaveLength(0);
      expect(empty.memory).toHaveLength(0);
      observations.emptyContextB = { projects: 0, sessions: 0, memory: 0, isolationObserved: true };
      const chooser = pageB.waitForEvent('filechooser');
      await dialogB.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
      await (await chooser).setFiles({ name: 'synthetic-full-project-backup.jsonl', mimeType: 'application/x-ndjson', buffer: backupBytes });
      const review = dialogB.getByRole('region', { name: 'Review backup before restoring', exact: true });
      const restore = review.getByRole('button', { name: 'Restore as a separate project', exact: true });
      await expect(restore).toBeEnabled({ timeout: 30_000 });
      await expect(review.locator('.project-backup-preflight')).toContainText('manifest matches the scanned records');
      await restore.click();
      const completion = dialogB.locator('.project-backup-completion');
      await expect(completion).toContainText('All records and the v9 manifest passed verification.', { timeout: 30_000 });
      await expect(dialogB.locator('.project-list-item')).toHaveCount(1);
      await expect(dialogB.locator('.project-list-item')).toContainText(projectName);
      await expect(dialogB.locator('.project-session-item')).toContainText('Version 2');
      const restored = await rows(pageB);
      expect(restored.projects).toHaveLength(1);
      expect(restored.sessions).toHaveLength(1);
      expect(restored.revisions).toHaveLength(2);
      expect(restored.memory).toHaveLength(1);
      expect(restored.trustEvents).toHaveLength(0);
      const restoredProjectId = restored.projects![0]!.id;
      expect(restoredProjectId).not.toBe(sourceProjectId);
      const evidence = assertHistoricalBinding(restored.memory![0]!, restored.revisions!.find(row => row.version === 1)!, restoredProjectId, sourceProjectId);
      const { projectId: _oldScope, ...originalBinding } = sourceEvidence;
      const { projectId: _newScope, ...restoredBinding } = evidence;
      expect(restoredBinding).toEqual(originalBinding);
      expect(restored.revisions!.map(row => ({ version: row.version, fingerprint: row.fingerprint, content: row.content })))
        .toEqual(sourceRows.revisions!.map(row => ({ version: row.version, fingerprint: row.fingerprint, content: row.content })));
      await dialogB.getByRole('button', { name: 'Version history', exact: true }).click();
      await expect(dialogB.locator('.project-history-item')).toHaveCount(2);
      await dialogB.locator('.memory-fact').getByRole('button', { name: 'Correct or replace', exact: true }).click();
      const form = dialogB.locator('.memory-form');
      await expect(form.getByRole('combobox', { name: 'Evidence version', exact: true })).toHaveValue('1');
      await expect(form.getByRole('combobox', { name: 'Cited message', exact: true })).toBeEnabled();
      await expect(form.getByRole('combobox', { name: 'Cited message', exact: true })).toHaveValue('message-3');
      await expect(form.getByRole('textbox', { name: 'Exact excerpt', exact: true })).toHaveValue(quote);
      await expect(form.getByRole('textbox', { name: 'Fact or current state', exact: true })).toHaveValue(statement);
      await form.getByRole('button', { name: 'Cancel', exact: true }).click();
      await writeFile(join(output, 'synthetic-context-b.json'), JSON.stringify(restored, null, 2));
      observations.restored = { projectCount: 1, sessionCount: 1, revisionCount: 2, memoryCount: 1,
        newProjectScope: true, originalSourceProjectPreserved: true, completeBindingComparedExceptTargetProjectId: true,
        status: restored.memory![0]!.status, messageId: evidence.messageId, version: evidence.version, UIEditorVerified: true };
    });
    expect(observations.network.httpAttempts).toBe(0);
    expect(observations.network.websocketAttempts).toBe(0);
    expect(observations.network.unexpectedFileRequests).toEqual([]);
    expect(observations.pageErrors).toEqual([]);
    expect(sha(await readFile(binding.htmlPath))).toBe(binding.htmlSha256);
    expect(sha(await readFile(binding.manifestPath))).toBe(binding.manifestSha256);
    expect(sha(await readFile(join(output, 'synthetic-full-project-backup.jsonl')))).toBe(observations.backup.sha256);
    observations.status = 'PASSED';
  } catch (error) {
    observations.status = 'FAILED';
    observations.failure = error instanceof Error ? { name: error.name, message: error.message } : { name: 'UnknownError' };
    throw error;
  } finally {
    observations.visibleAlerts = await Promise.all(pages.map(async (page, index) => ({ context: index ? 'B' : 'A',
      alerts: page.isClosed() ? [] : await page.locator('[role=alert]').allTextContents().catch(() => []) })));
    observations.notReached = observations.stages.filter((stage: Row) => stage.status === 'NOT_REACHED').map((stage: Row) => stage.title);
    observations.limitations = ['One Chromium file workflow; no physical storage failure or other browser.',
      'OPFS/native picker flags report API presence only.', 'Fresh nonpersistent contexts prove storage separation, not installed browser profile persistence.',
      'The package uses existing build dependencies; this harness does not attest reproducible builds or CLI operation.'];
    await record();
    await test.info().attach('synthetic-offline-observations', { body: Buffer.from(JSON.stringify(observations)), contentType: 'application/json' });
    for (const context of contexts) await context.close();
  }
});
