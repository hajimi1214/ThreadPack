import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import { bindNewConversationEvidence, prepareEvidenceRevision } from '../../src/projects/evidence-binding';
import type { ProjectMemoryFact } from '../../src/projects/memory-types';

test.use({ serviceWorkers: 'block' });

const sourceProjectId = 'synthetic-evidence-source-project';
const projectName = 'Saved evidence source A';
const otherProjectName = 'Saved evidence source B';
const sessionId = 'source-conversation';
const factId = 'historical-source-fact';
const fixtureTime = 1_780_000_000_000;
const quote = 'Bound historical quote.';
const originalMessage = `${quote} <img src="/threadpack-source-viewer-probe" onerror="window.__sourceViewerHtmlExecuted=true">\n`
  + 'Only the saved source text is being displayed. '.repeat(400) + '\nORIGINAL-SOURCE-END';
const currentMessage = 'CURRENT-V2-MESSAGE-MUST-NOT-APPEAR';
const otherMessage = 'NEIGHBOR-MESSAGE-NOT-CITED';
const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

interface SourceTestWindow extends Window {
  __sourceViewerHtmlExecuted?: boolean;
  __sourceReadHeld?: boolean;
  __sourceReadTransactionComplete?: boolean;
  __sourceReadDelivered?: boolean;
  __releaseSourceRead?: () => void;
  __sourceReadKeys?: unknown[];
  __restoreSourceRead?: () => void;
  __localFileReadStarted?: boolean;
  __releaseLocalFileRead?: () => void;
  __restoreLocalFileRead?: () => void;
}

async function backupFixture(): Promise<string> {
  const contents = [originalMessage, currentMessage].map(value => [
    { id: 'message-before', role: 'user', content: otherMessage },
    { id: 'message-cited', role: 'assistant', timestamp: '2026-05-28T04:00:00Z', content: value },
    { id: 'message-after', role: 'tool', content: 'ANOTHER-UNCITED-MESSAGE' },
  ].map(message => JSON.stringify(message)).join('\n') + '\n');
  const revision = await prepareEvidenceRevision({ projectId: sourceProjectId, sessionId, version: 1,
    content: contents[0]!, fingerprint: sha(contents[0]!),
    sourceIdentity: { platform: 'generic', sourceName: 'historical-source.jsonl', sourceId: sessionId } });
  const evidence = await bindNewConversationEvidence({ id: 'historical-source-evidence', kind: 'conversation',
    projectId: sourceProjectId, sourceProjectId, sessionId, version: 1, messageId: 'message-cited',
    reference: 'Historical source, version 1', quote, recordedAt: fixtureTime, verification: 'source-matched' }, revision);
  const fact: ProjectMemoryFact = {
    key: `${sourceProjectId}\0${factId}`, id: factId, projectId: sourceProjectId, category: 'decision',
    normalizedTopic: 'saved source decision', topic: 'Saved source decision', statement: 'Review the complete cited historical message.',
    origin: 'user', status: 'needs-review', revision: 1,
    statusHistory: [{ status: 'needs-review', changedAt: fixtureTime }], evidence: [evidence, {
      id: 'oversized-local-source-evidence', kind: 'repository', projectId: sourceProjectId,
      reference: 'Local source file', quote: '', recordedAt: fixtureTime, verification: 'unattached',
    }], conflictsWith: [],
    createdAt: fixtureTime, updatedAt: fixtureTime,
  };
  const records: Record<string, unknown>[] = [{
    type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic source viewer fixture.', importantNotes: '', createdAt: fixtureTime, updatedAt: fixtureTime },
    sessionCount: 1, revisionCount: 2, factCount: 1, updateCount: 0, claimCount: 0, trustStateCount: 0, trustEventCount: 0,
  }, { type: 'session', data: {
    id: sessionId, sessionKey: `source:generic:${sessionId}`, title: 'Saved source conversation',
    sourceName: 'historical-source.jsonl', platform: 'generic', sourceId: sessionId, format: 'Messages JSON export',
    messageCount: 3, fingerprint: sha(contents[1]!), currentVersion: 2, createdAt: fixtureTime, updatedAt: fixtureTime + 2,
  } }];
  for (const [index, content] of contents.entries()) records.push({ type: 'revision', data: {
    sessionId, version: index + 1, content, fingerprint: sha(content), title: 'Saved source conversation',
    sourceName: 'historical-source.jsonl', platform: 'generic', sourceId: sessionId, format: 'Messages JSON export',
    messageCount: 3, createdAt: fixtureTime + index + 1,
  } });
  records.push({ type: 'memory', fingerprint: sha(JSON.stringify(fact)), data: fact });
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function restoreFixture(page: Page): Promise<{ dialog: Locator; projectId: string }> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-source-viewer.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(await backupFixture()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const imported = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(imported).toBeVisible({ timeout: 30_000 });
  await imported.click();
  const projectId = await imported.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await expect(dialog.locator(`.memory-fact[data-fact-id="${factId}"]`)).toBeVisible({ timeout: 30_000 });
  return { dialog: page.locator('.project-dialog'), projectId: projectId! };
}

async function readMemoryAndTrust(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const stores = ['memory', 'projectTrust', 'trustEvents', 'deviceKeys', 'trustAnchors'];
      const transaction = database.transaction(stores, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const entries = await Promise.all(stores.map(async name => {
        const operation = transaction.objectStore(name).getAll();
        const values = await new Promise<unknown[]>((resolve, reject) => {
          operation.onsuccess = () => resolve(operation.result);
          operation.onerror = () => reject(operation.error);
        });
        return [name, values] as const;
      }));
      await done;
      return Object.fromEntries(entries);
    } finally { database.close(); }
  });
}

async function holdHistoricalRead(page: Page, projectId: string): Promise<void> {
  await page.evaluate(({ projectId, sessionId }) => {
    const testWindow = window as SourceTestWindow;
    const originalGet = IDBObjectStore.prototype.get;
    let selected = false;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    testWindow.__sourceReadHeld = false;
    testWindow.__sourceReadTransactionComplete = false;
    testWindow.__sourceReadDelivered = false;
    testWindow.__releaseSourceRead = () => { IDBObjectStore.prototype.get = originalGet; release(); };
    IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
      const request = originalGet.call(this, key);
      if (!selected && this.name === 'revisions' && Array.isArray(key)
        && key[0] === projectId && key[1] === sessionId && key[2] === 1) {
        selected = true;
        this.transaction.addEventListener('complete', () => { testWindow.__sourceReadTransactionComplete = true; }, { once: true });
        // Keep the actual IndexedDB result and transaction. Delay only delivery to the old viewer's promise.
        Object.defineProperty(request, 'onsuccess', { configurable: true,
          set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
            if (!listener) return;
            request.addEventListener('success', event => {
              testWindow.__sourceReadHeld = true;
              void gate.then(() => { listener.call(request, event); testWindow.__sourceReadDelivered = true; });
            }, { once: true });
          } });
      }
      return request;
    };
  }, { projectId, sessionId });
}

async function waitForHeldRead(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const testWindow = window as SourceTestWindow;
    return testWindow.__sourceReadHeld && testWindow.__sourceReadTransactionComplete;
  })).toBe(true);
}

async function releaseHistoricalRead(page: Page): Promise<void> {
  await page.evaluate(async () => {
    (window as SourceTestWindow).__releaseSourceRead?.();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expect.poll(() => page.evaluate(() => (window as SourceTestWindow).__sourceReadDelivered)).toBe(true);
}

test('saved source stays historical, read-only, bounded and project-isolated with localized retry', async ({ page }) => {
  test.setTimeout(150_000);
  let imageRequests = 0;
  await page.route('**/threadpack-source-viewer-probe', async route => { ++imageRequests; await route.abort(); });
  const { dialog, projectId } = await restoreFixture(page);
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item.active')).toContainText(otherProjectName);
  await dialog.locator('.project-list-item').filter({ hasText: projectName }).click();
  const card = dialog.locator(`.memory-fact[data-fact-id="${factId}"]`);
  const viewer = card.locator('.memory-evidence-source');
  const localViewer = card.locator('.memory-evidence-source').nth(1);
  const sourceText = viewer.locator('.memory-evidence-source-content');
  const english = dictionary('en') as Record<string, string>;
  const open = () => viewer.getByRole('button', { name: 'View saved source', exact: true });
  const close = () => viewer.getByRole('button', { name: 'Hide saved source', exact: true });
  await expect(open()).toBeVisible({ timeout: 30_000 });
  await expect(open()).toHaveAttribute('aria-expanded', 'false');
  await expect(sourceText).toHaveCount(0);
  const before = await readMemoryAndTrust(page);

  const oversizedFileChooser = page.waitForEvent('filechooser');
  await localViewer.getByLabel(english.memoryEvidenceRepositoryChooseFile!, { exact: true }).click();
  await (await oversizedFileChooser).setFiles({ name: 'too-large.txt', mimeType: 'text/plain',
    buffer: Buffer.alloc(1024 * 1024 + 1) });
  await expect(localViewer.getByRole('alert')).toHaveText(english.memoryEvidenceRepositoryTooLarge!);

  const localContent = 'LOCAL-EVIDENCE-START\n' + 'LOCAL-EVIDENCE-LINE\n'.repeat(800) + 'LOCAL-EVIDENCE-END';
  const chooseLocalFile = async (name: string, content: string) => {
    const chooser = page.waitForEvent('filechooser');
    await localViewer.getByLabel(english.memoryEvidenceRepositoryChooseFile!, { exact: true }).click();
    await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
  };
  await chooseLocalFile('local-evidence.txt', localContent);
  const localSourceText = localViewer.locator('.memory-evidence-source-content');
  await expect(localViewer).toContainText('local-evidence.txt');
  await expect(localSourceText).toHaveText(localContent.slice(0, 12_000), { useInnerText: false });
  await expect(localViewer.getByRole('button', { name: english.memoryEvidenceSourceShowMore!, exact: true })).toBeVisible();
  await localViewer.getByRole('button', { name: english.memoryEvidenceRepositoryClear!, exact: true }).click();
  await expect(localViewer).not.toContainText('local-evidence.txt');
  await expect(localSourceText).toHaveCount(0);
  await expect(localViewer.getByRole('button', { name: english.memoryEvidenceSourceShowMore!, exact: true })).toHaveCount(0);
  await expect(localViewer.getByRole('button', { name: english.memoryEvidenceRepositoryClear!, exact: true })).toHaveCount(0);

  await chooseLocalFile('replacement-evidence.txt', 'REPLACEMENT-LOCAL-EVIDENCE');
  await expect(localViewer).toContainText('replacement-evidence.txt');
  await expect(localSourceText).toHaveText('REPLACEMENT-LOCAL-EVIDENCE', { useInnerText: false });

  await page.evaluate(() => {
    const testWindow = window as SourceTestWindow;
    const originalArrayBuffer = File.prototype.arrayBuffer;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    testWindow.__localFileReadStarted = false;
    testWindow.__releaseLocalFileRead = release;
    testWindow.__restoreLocalFileRead = () => { File.prototype.arrayBuffer = originalArrayBuffer; };
    File.prototype.arrayBuffer = function () {
      if (this.name !== 'held-local-evidence.txt') return originalArrayBuffer.call(this);
      testWindow.__localFileReadStarted = true;
      return originalArrayBuffer.call(this).then(async content => { await gate; return content; });
    };
  });
  try {
    await chooseLocalFile('held-local-evidence.txt', 'STALE-LOCAL-EVIDENCE-MUST-NOT-RETURN');
    await expect.poll(() => page.evaluate(() => (window as SourceTestWindow).__localFileReadStarted)).toBe(true);
    await localViewer.getByRole('button', { name: english.memoryEvidenceRepositoryClear!, exact: true }).click();
    await expect(localSourceText).toHaveCount(0);
    await expect(localViewer).not.toContainText('held-local-evidence.txt');
    await page.evaluate(async () => {
      (window as SourceTestWindow).__releaseLocalFileRead?.();
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    await expect(localSourceText).toHaveCount(0);
    await expect(localViewer).not.toContainText('held-local-evidence.txt');
    await expect(localViewer).not.toContainText('STALE-LOCAL-EVIDENCE-MUST-NOT-RETURN');
  } finally {
    await page.evaluate(() => {
      const testWindow = window as SourceTestWindow;
      testWindow.__releaseLocalFileRead?.();
      testWindow.__restoreLocalFileRead?.();
      delete testWindow.__releaseLocalFileRead;
      delete testWindow.__restoreLocalFileRead;
      delete testWindow.__localFileReadStarted;
    });
  }

  await open().focus();
  await open().press('Enter');
  await expect(sourceText).toHaveText(originalMessage.slice(0, 12_000), { useInnerText: false });
  expect(await sourceText.textContent()).toBe(originalMessage.slice(0, 12_000));
  await expect(viewer).toContainText(english.memoryEvidenceSourceVersion!.replace('{version}', '1'));
  await expect(viewer).toContainText('message-cited');
  await expect(sourceText).not.toContainText(currentMessage);
  await expect(sourceText).not.toContainText(otherMessage);
  await expect(viewer.locator('img')).toHaveCount(0);
  expect(imageRequests).toBe(0);
  expect(await page.evaluate(() => (window as SourceTestWindow).__sourceViewerHtmlExecuted ?? false)).toBe(false);
  await viewer.getByRole('button', { name: 'Show more', exact: true }).click();
  await expect(sourceText).toHaveText(originalMessage, { useInnerText: false });
  expect(await sourceText.textContent()).toBe(originalMessage);
  await expect(viewer.getByRole('button', { name: 'Show more', exact: true })).toHaveCount(0);
  await expect(viewer).toContainText(english.memoryEvidenceSourceProgress!
    .replace('{shown}', String(originalMessage.length)).replace('{total}', String(originalMessage.length)));
  await close().click();

  await page.setViewportSize({ width: 390, height: 844 });
  for (const locale of SUPPORTED_LANGUAGES) {
    const labels = dictionary(locale.code) as Record<string, string>;
    await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
    await expect(dialog.locator('.project-list-item.active')).toHaveAttribute('data-project-id', projectId);
    await viewer.getByRole('button', { name: labels.memoryEvidenceSourceOpen!, exact: true }).click();
    await expect(sourceText).toHaveText(originalMessage.slice(0, 12_000), { useInnerText: false });
    await expect(viewer).toContainText(labels.memoryEvidenceSourceHint!);
    await expect(viewer.getByRole('button', { name: labels.memoryEvidenceSourceShowMore!, exact: true })).toBeVisible();
    const widths = await viewer.evaluate(element => ({ sourceWidth: element.scrollWidth, sourceClientWidth: element.clientWidth,
      pageWidth: document.documentElement.scrollWidth, viewportWidth: window.innerWidth }));
    expect(widths.sourceWidth).toBeLessThanOrEqual(widths.sourceClientWidth + 1);
    expect(widths.pageWidth).toBeLessThanOrEqual(widths.viewportWidth);
    await viewer.getByRole('button', { name: labels.memoryEvidenceSourceClose!, exact: true }).click();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  await expect(dialog.locator('.project-list-item.active')).toHaveAttribute('data-project-id', projectId);
  await expect(open()).toBeVisible();

  // Fail one real revision read. Retry must ask for the same historical version, never v2.
  await page.evaluate(() => {
    const testWindow = window as SourceTestWindow;
    const originalGet = IDBObjectStore.prototype.get;
    let fail = true;
    testWindow.__sourceReadKeys = [];
    testWindow.__restoreSourceRead = () => { IDBObjectStore.prototype.get = originalGet; };
    IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
      if (this.name === 'revisions') {
        testWindow.__sourceReadKeys!.push(key);
        if (fail) { fail = false; throw new Error('Synthetic saved-source read failure.'); }
      }
      return originalGet.call(this, key);
    };
  });
  try {
    await open().click();
    await expect(viewer.getByRole('alert')).toHaveText('Saved source is unavailable.');
    await expect(sourceText).toHaveCount(0);
    expect(await page.evaluate(() => (window as SourceTestWindow).__sourceReadKeys)).toEqual([[projectId, sessionId, 1]]);
    await viewer.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(sourceText).toHaveText(originalMessage.slice(0, 12_000), { useInnerText: false });
    await expect(sourceText).toBeFocused();
    expect(await page.evaluate(() => (window as SourceTestWindow).__sourceReadKeys))
      .toEqual([[projectId, sessionId, 1], [projectId, sessionId, 1]]);
    await close().click();
  } finally { await page.evaluate(() => (window as SourceTestWindow).__restoreSourceRead?.()); }

  await holdHistoricalRead(page, projectId);
  try {
    await open().click();
    await waitForHeldRead(page);
    await close().click();
    await releaseHistoricalRead(page);
    await expect(viewer.locator('.memory-evidence-source-panel')).toHaveCount(0);
    await expect(open()).toHaveAttribute('aria-expanded', 'false');
  } finally { await page.evaluate(() => (window as SourceTestWindow).__releaseSourceRead?.()); }

  await holdHistoricalRead(page, projectId);
  try {
    await open().click();
    await waitForHeldRead(page);
    await dialog.locator('.project-list-item').filter({ hasText: otherProjectName }).click();
    await expect(dialog.locator('.project-list-item.active')).toContainText(otherProjectName);
    await releaseHistoricalRead(page);
    await expect(dialog.locator('.memory-evidence-source')).toHaveCount(0);
  } finally { await page.evaluate(() => (window as SourceTestWindow).__releaseSourceRead?.()); }
  await dialog.locator('.project-list-item').filter({ hasText: projectName }).click();
  await expect(open()).toHaveAttribute('aria-expanded', 'false');
  await expect(sourceText).toHaveCount(0);
  expect(await readMemoryAndTrust(page)).toEqual(before);
  expect(imageRequests).toBe(0);
});
