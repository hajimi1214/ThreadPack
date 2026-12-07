import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import type { Lang } from '../../src/i18n';
import { prepareEvidenceRevision } from '../../src/projects/evidence-binding';
import type { IndexedEvidenceRevision } from '../../src/projects/evidence-binding';
import type { MemoryEvidence, ProjectMemoryFact } from '../../src/projects/memory-types';

test.use({ serviceWorkers: 'block', trace: 'off' });

const sourceProjectId = 'synthetic-message-pagination';
const projectName = 'Synthetic evidence message pagination A';
const otherProjectName = 'Synthetic evidence message pagination B';
const fixtureTime = Date.UTC(2026, 0, 8, 12);
const historySession = 'synthetic-105-message-history';
const otherSession = 'synthetic-other-message-source';
const exactQuote = '原文 café 🧪 exact historical excerpt';
const historicalBody = `Shared synthetic historical evidence. Prefix 文档 ${exactQuote}. Suffix stays identical in all 105 messages.`;
const rawIds = Array.from({ length: 105 }, (_, index) => [
  `raw message ${index + 1} : 文档`, `raw/"message"/${index + 1}`, `raw['message'] #${index + 1}`,
][index % 3]!);
const selectedId = rawIds[102]!;
const topic = 'Synthetic historical message policy';
const statement = 'Review the exact historical message numbered one hundred and three.';
const english = dictionary('en');
const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
type Row = Record<string, unknown>;
type WriteCounts = Record<'add' | 'put' | 'delete' | 'clear', number>;
interface Snapshot { stores: Record<string, { count: number; sha256: string }> }
interface RevisionGate { held: number; delivered: number; release: () => void; restore: () => void }
interface LoadingObservation { samples: number; staleOptions: number; staleRanges: number; enabledSelectors: number; stop: () => void }
interface ObservationWindow extends Window {
  __messageWrites?: WriteCounts;
  __messageWriteStores?: string[];
  __messageGate?: RevisionGate;
  __messageLoading?: LoadingObservation;
}

async function backupFixture(): Promise<{ contents: string; historicalRevision: IndexedEvidenceRevision }> {
  const sources = [
    { id: historySession, title: 'Synthetic 105-message history', updatedAt: fixtureTime + 20,
      versions: [rawIds.map(id => ({ id, role: 'user', content: historicalBody })),
        [{ id: 'current-v2-1', role: 'user', content: 'Current revision two deliberately differs from every historical message.' },
          { id: 'current-v2-2', role: 'assistant', content: 'Current revision two has only two synthetic messages.' }]] },
    { id: otherSession, title: 'Synthetic separate source', updatedAt: fixtureTime + 10,
      versions: [[{ id: 'other-raw-message', role: 'assistant', content: 'Other source evidence must survive a late historical response.' }]] },
  ];
  const records: Row[] = [];
  let historicalRevision!: IndexedEvidenceRevision;
  for (const source of sources) {
    const revisions: Row[] = [];
    let current!: IndexedEvidenceRevision;
    for (const [index, messages] of source.versions.entries()) {
      const version = index + 1;
      const content = messages.map(message => JSON.stringify(message)).join('\n') + '\n';
      current = await prepareEvidenceRevision({ projectId: sourceProjectId, sessionId: source.id, version,
        content, fingerprint: sha256(content), sourceIdentity: { platform: 'generic', sourceName: `${source.id}.jsonl`, sourceId: source.id } });
      if (source.id === historySession && version === 1) historicalRevision = current;
      revisions.push({ type: 'revision', data: { sessionId: source.id, version, content, fingerprint: current.fingerprint,
        title: source.title, platform: 'generic', sourceName: `${source.id}.jsonl`, sourceId: source.id,
        format: 'Messages JSON export', messageCount: messages.length, createdAt: fixtureTime + version } });
    }
    records.push({ type: 'session', data: { id: source.id, sessionKey: `source:generic:${source.id}`, title: source.title,
      platform: 'generic', sourceName: `${source.id}.jsonl`, sourceId: source.id, format: 'Messages JSON export',
      messageCount: current.messages.size, fingerprint: current.fingerprint, currentVersion: current.version,
      createdAt: fixtureTime, updatedAt: source.updatedAt } });
    records.push(...revisions);
  }
  records.unshift({ type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic raw message IDs and historical pagination.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime + 20 }, sessionCount: 2, revisionCount: 3,
    factCount: 0, updateCount: 0, claimCount: 0, trustStateCount: 0, trustEventCount: 0 });
  return { contents: records.map(record => JSON.stringify(record)).join('\n') + '\n', historicalRevision };
}

async function databaseRows(page: Page): Promise<Record<string, Row[]>> {
  return page.evaluate(async () => {
    const opening = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    try {
      const names = [...database.objectStoreNames];
      const transaction = database.transaction(names, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      const rows = await Promise.all(names.map(name => new Promise<[string, Row[]]>((resolve, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve([name, request.result as Row[]]);
        request.onerror = () => reject(request.error);
      })));
      await done;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  });
}

async function databaseSnapshot(page: Page): Promise<Snapshot> {
  const rows = await databaseRows(page);
  return { stores: Object.fromEntries(Object.entries(rows).map(([name, values]) =>
    [name, { count: values.length, sha256: sha256(values.map(value => JSON.stringify(value)).sort().join('\n')) }])) };
}

async function observeWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const observation = window as ObservationWindow;
    observation.__messageWrites = { add: 0, put: 0, delete: 0, clear: 0 };
    observation.__messageWriteStores = [];
    for (const method of ['add', 'put', 'delete', 'clear'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, method)!;
      const original = descriptor.value as (...args: unknown[]) => unknown;
      Object.defineProperty(IDBObjectStore.prototype, method, { ...descriptor,
        value: function (this: IDBObjectStore, ...args: unknown[]) {
          observation.__messageWrites![method]++;
          observation.__messageWriteStores!.push(this.name);
          return Reflect.apply(original, this, args);
        },
      });
    }
  });
}

async function resetWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as ObservationWindow).__messageWrites = { add: 0, put: 0, delete: 0, clear: 0 };
    (window as ObservationWindow).__messageWriteStores = [];
  });
}

async function expectReadOnly(page: Page, baseline: Snapshot): Promise<void> {
  expect(await page.evaluate(() => (window as ObservationWindow).__messageWrites))
    .toEqual({ add: 0, put: 0, delete: 0, clear: 0 });
  expect(await databaseSnapshot(page)).toEqual(baseline);
}

function controls(form: Locator, lang: Lang = 'en') {
  const t = dictionary(lang);
  return { source: form.getByRole('combobox', { name: t.memorySession, exact: true }),
    version: form.getByRole('combobox', { name: t.memoryVersion, exact: true }),
    search: form.getByRole('textbox', { name: t.memoryFindMessage, exact: true }),
    message: form.getByRole('combobox', { name: t.memoryMessage, exact: true }),
    quote: form.getByRole('textbox', { name: t.memoryQuote, exact: true }),
    range: form.locator('.memory-evidence-message-range'),
    pages: form.locator('.memory-evidence-message-pagination'),
    locate: form.getByRole('button', { name: t.memoryEvidenceLocateMessage, exact: true }),
    save: form.getByRole('button', { name: t.memorySaveReview, exact: true }) };
}

async function expectPage(form: Locator, start: number, end: number, total: number, lang: Lang = 'en'): Promise<void> {
  const t = dictionary(lang);
  const c = controls(form, lang);
  const numbers = new Intl.NumberFormat(lang);
  await expect(c.message).toBeEnabled();
  await expect(c.range).toHaveAttribute('role', 'status');
  await expect(c.range).toHaveText(t.memoryEvidenceMessageRange.replace('{start}', numbers.format(start))
    .replace('{end}', numbers.format(end)).replace('{total}', numbers.format(total)));
  const real = c.message.locator('option[data-message-id][data-message-index]');
  await expect(real).toHaveCount(total ? end - start + 1 : 0);
  expect(await real.evaluateAll(options => options.map(option => Number((option as HTMLOptionElement).dataset.messageIndex))))
    .toEqual(total ? Array.from({ length: end - start + 1 }, (_, index) => start + index) : []);
  if (total === 105) {
    expect(await real.evaluateAll(options => options.map(option => (option as HTMLOptionElement).value)))
      .toEqual(rawIds.slice(start - 1, end));
  }
}

async function selectScope(form: Locator, session: string, version: number): Promise<void> {
  const c = controls(form);
  await c.source.selectOption(session);
  await expect(c.version).toBeEnabled();
  await c.version.selectOption(String(version));
  await expect(c.message).toBeEnabled();
  await expect(c.source).toHaveValue(session);
  await expect(c.version).toHaveValue(String(version));
}

async function expectSelection(form: Locator, session: string, version: number, id: string, quote: string): Promise<void> {
  const c = controls(form);
  await expect(c.source).toHaveValue(session);
  await expect(c.version).toHaveValue(String(version));
  await expect(c.message).toHaveValue(id);
  await expect(c.quote).toHaveValue(quote);
}

async function gateRevision(page: Page, projectId: string, sessionId: string, version: number, missing = false): Promise<void> {
  await page.evaluate(target => {
    const observation = window as ObservationWindow;
    const original = IDBObjectStore.prototype.get;
    let matched = false;
    const callbacks: (() => void)[] = [];
    const gate: RevisionGate = { held: 0, delivered: 0,
      release() { for (const callback of callbacks.splice(0)) { callback(); gate.delivered++; } },
      restore() { IDBObjectStore.prototype.get = original; gate.release(); } };
    observation.__messageGate = gate;
    IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
      const request = original.call(this, key);
      if (!matched && this.name === 'revisions' && Array.isArray(key)
        && key[0] === target.projectId && key[1] === target.sessionId && key[2] === target.version) {
        matched = true;
        Object.defineProperty(request, 'onsuccess', { configurable: true,
          set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
            if (!listener) return;
            request.addEventListener('success', event => {
              gate.held++;
              if (target.missing) {
                Object.defineProperty(request, 'result', { configurable: true, value: undefined });
                listener.call(request, event);
                gate.delivered++;
              } else callbacks.push(() => listener.call(request, event));
            }, { once: true });
          },
        });
      }
      return request;
    };
  }, { projectId, sessionId, version, missing });
}

async function waitHeld(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window as ObservationWindow).__messageGate?.held ?? 0)).toBe(1);
}

async function releaseRead(page: Page): Promise<void> {
  await page.evaluate(async () => {
    (window as ObservationWindow).__messageGate!.restore();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  expect(await page.evaluate(() => (window as ObservationWindow).__messageGate!.delivered)).toBe(1);
}

async function observeLoading(page: Page, session: string, version: number): Promise<void> {
  await page.evaluate(target => {
    const observation = window as ObservationWindow;
    const state: LoadingObservation = { samples: 0, staleOptions: 0, staleRanges: 0, enabledSelectors: 0,
      stop() { observer.disconnect(); } };
    const inspect = () => {
      const form = document.querySelector('.memory-form');
      if (!form) return;
      const labelled = (label: string) => [...form.querySelectorAll('label')]
        .find(element => element.querySelector('span')?.textContent === label)?.querySelector('select') as HTMLSelectElement | undefined;
      const source = labelled(target.sourceLabel);
      const versionSelect = labelled(target.versionLabel);
      const message = form.querySelector('.memory-evidence-message-select select') as HTMLSelectElement | null;
      if (source?.value !== target.session || versionSelect?.value !== String(target.version) || !message?.disabled) return;
      state.samples++;
      state.staleOptions += message.querySelectorAll('option[data-message-id]').length;
      state.staleRanges += form.querySelectorAll('.memory-evidence-message-range').length;
      const search = [...form.querySelectorAll('label')].find(element =>
        element.querySelector('span')?.textContent === target.searchLabel)?.querySelector('input');
      if (search && !search.disabled) state.enabledSelectors++;
    };
    const observer = new MutationObserver(inspect);
    observer.observe(document.querySelector('.project-dialog')!, { subtree: true, childList: true, attributes: true });
    observation.__messageLoading = state;
  }, { session, version, sourceLabel: english.memorySession, versionLabel: english.memoryVersion, searchLabel: english.memoryFindMessage });
}

async function expectLoading(form: Locator, retained = false): Promise<void> {
  const c = controls(form);
  await expect(c.message).toBeDisabled();
  await expect(c.search).toBeDisabled();
  await expect(c.locate).toBeDisabled();
  await expect(c.message.locator('option[data-message-id]')).toHaveCount(0);
  await expect(c.range).toHaveCount(0);
  await expect(c.pages).toHaveCount(0);
  await expect(form.locator('.memory-evidence-message-status')).toContainText(english.memoryEvidenceMessagesLoading);
  if (retained) await expect(c.save).toBeEnabled();
  else await expect(c.save).toBeDisabled();
}

async function loadingResult(page: Page): Promise<Omit<LoadingObservation, 'stop'>> {
  const result = await page.evaluate(() => {
    const state = (window as ObservationWindow).__messageLoading!;
    state.stop();
    return { samples: state.samples, staleOptions: state.staleOptions, staleRanges: state.staleRanges, enabledSelectors: state.enabledSelectors };
  });
  expect(result.samples).toBeGreaterThan(0);
  expect(result.staleOptions).toBe(0);
  expect(result.staleRanges).toBe(0);
  expect(result.enabledSelectors).toBe(0);
  return result;
}

function binding(evidence: MemoryEvidence): Row {
  return { kind: evidence.kind, reference: evidence.reference, quote: evidence.quote,
    projectId: evidence.projectId, sourceProjectId: evidence.sourceProjectId,
    sessionId: evidence.sessionId, version: evidence.version, messageId: evidence.messageId,
    messageFingerprint: evidence.messageFingerprint, messageFingerprintVersion: evidence.messageFingerprintVersion,
    revisionFingerprint: evidence.revisionFingerprint, sourceIdentity: evidence.sourceIdentity,
    quoteFingerprint: evidence.quoteFingerprint, quoteByteRange: evidence.quoteByteRange,
    verification: evidence.verification, bindingStatus: evidence.bindingStatus, bindingIssue: evidence.bindingIssue };
}

function expectOnlyMemoryAndProjectChanged(before: Snapshot, after: Snapshot): void {
  expect(Object.keys(after.stores).sort()).toEqual(Object.keys(before.stores).sort());
  for (const [name, state] of Object.entries(before.stores)) {
    if (name !== 'memory' && name !== 'projects') expect(after.stores[name], `unrelated store ${name}`).toEqual(state);
  }
  expect(after.stores.projectTrust!.count).toBe(0);
  expect(after.stores.trustEvents!.count).toBe(0);
}

test('historical evidence messages paginate by raw ID with read-only navigation, isolated reads and retained source binding', async ({ page }) => {
  test.setTimeout(240_000);
  const fixture = await backupFixture();
  const baseOrigin = new URL(test.info().project.use.baseURL!).origin;
  let externalRequests = 0;
  let navigationRequests = 0;
  let observeRequests = false;
  const observations: Row = { fixture: { historicalMessages: 105, identicalHistoricalBodies: true,
    historicalVersion: 1, differentCurrentVersion: 2, rawIdExamples: rawIds.slice(0, 3), selectedOrdinal: 103 },
  };
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin === baseOrigin) await route.continue();
    else { externalRequests++; await route.abort('blockedbyclient'); }
  });
  page.on('request', () => { if (observeRequests) navigationRequests++; });
  await page.goto('/');
  await page.getByRole('button', { name: english.projects, exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: english.projectName, exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: english.projectCreate, exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveClass(/active/);
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: english.projectBackupImport, exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-message-pagination.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(fixture.contents) });
  const restore = dialog.getByRole('region', { name: english.projectBackupRestoreTitle, exact: true })
    .getByRole('button', { name: english.projectBackupRestoreConfirm, exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const project = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(project).toHaveClass(/active/, { timeout: 30_000 });
  const projectId = (await project.getAttribute('data-project-id'))!;
  expect(projectId).toBeTruthy();
  await expect(dialog.getByRole('button', { name: english.projectMemoryAdd, exact: true })).toBeEnabled();
  await observeWrites(page);
  observeRequests = true;
  let baseline = await databaseSnapshot(page);
  const originalRows = await databaseRows(page);
  const otherProjectRow = originalRows.projects!.find(row => row.id !== projectId)!;
  const form = dialog.locator('.memory-form');
  const c = controls(form);
  const startDraft = async () => {
    await dialog.getByRole('button', { name: english.projectMemoryAdd, exact: true }).click();
    await form.getByRole('textbox', { name: english.memoryTopic, exact: true }).fill(topic);
    await form.getByRole('textbox', { name: english.memoryStatement, exact: true }).fill(statement);
  };
  const selectHistoricalCitation = async () => {
    await selectScope(form, historySession, 1);
    await c.locate.click();
    if (await c.pages.getByRole('button', { name: english.next, exact: true }).isEnabled()) {
      await c.pages.getByRole('button', { name: english.next, exact: true }).click();
    }
    await expectPage(form, 101, 105, 105);
    await c.message.selectOption({ value: selectedId });
    await c.quote.fill(exactQuote);
    await expectSelection(form, historySession, 1, selectedId, exactQuote);
  };

  await test.step('105 identical historical messages expose exact 100/5 pages, raw IDs and a pinned selection', async () => {
    await startDraft();
    await selectScope(form, historySession, 1);
    await expectPage(form, 1, 100, 105);
    await expect(c.pages).toHaveAccessibleName(english.memoryEvidenceMessagePagination);
    await expect(c.pages.getByRole('button', { name: english.prev, exact: true })).toBeDisabled();
    await c.pages.getByRole('button', { name: english.next, exact: true }).press('Enter');
    await expectPage(form, 101, 105, 105);
    await expect(c.pages.getByRole('button', { name: english.next, exact: true })).toBeDisabled();
    await c.message.selectOption({ value: selectedId });
    await c.quote.fill(exactQuote);
    await c.pages.getByRole('button', { name: english.prev, exact: true }).click();
    await expectPage(form, 1, 100, 105);
    await expect(c.message.locator('option[data-selected-fallback=true]')).toHaveCount(1);
    await expect(c.message.locator('option[data-selected-fallback=true]')).toHaveAttribute('value', selectedId);
    await expectSelection(form, historySession, 1, selectedId, exactQuote);
    await expectReadOnly(page, baseline);
  });

  await test.step('five languages at 390px keep search, empty matches, keyboard navigation and Locate read-only', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const localeResults: Row[] = [];
    for (const locale of SUPPORTED_LANGUAGES) {
      const t = dictionary(locale.code);
      await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
      const localized = controls(form, locale.code);
      await localized.search.fill('sHaReD sYnThEtIc HiStOrIcAl');
      await expectPage(form, 1, 100, 105, locale.code);
      await localized.pages.getByRole('button', { name: t.next, exact: true }).press('Enter');
      await expectPage(form, 101, 105, 105, locale.code);
      await localized.search.fill('no synthetic messages match this query');
      await expectPage(form, 0, 0, 0, locale.code);
      await expect(form.locator('.memory-evidence-message-status')).toHaveText(t.memoryEvidenceNoMessageMatches);
      await expect(localized.message.locator('option[data-selected-fallback=true]')).toHaveAttribute('value', selectedId);
      await expect(localized.message).toHaveValue(selectedId);
      await expect(localized.quote).toHaveValue(exactQuote);
      await localized.locate.press('Space');
      await expect(localized.search).toHaveValue('');
      await expectPage(form, 101, 105, 105, locale.code);
      await expect(localized.locate).toBeFocused();
      for (const element of [form, localized.pages, localized.range, dialog]) {
        expect(await element.evaluate(node => node.scrollWidth <= node.clientWidth + 1), `${locale.code} narrow layout`).toBe(true);
      }
      await expectReadOnly(page, baseline);
      localeResults.push({ language: locale.code, width: 390, matchingPages: [100, 5], emptyMatches: 0,
        selectedId, quotePreserved: true, keyboard: ['Enter next page', 'Space Locate'], readOnly: true });
    }
    await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
    await expectSelection(form, historySession, 1, selectedId, exactQuote);
    observations.locales = localeResults;
  });

  await test.step('loading first frames and late version, source and draft reads cannot expose stale options', async () => {
    await observeLoading(page, historySession, 2);
    await gateRevision(page, projectId, historySession, 2);
    try {
      await c.version.selectOption('2');
      await waitHeld(page);
      await expectLoading(form);
      await c.source.selectOption(otherSession);
      await expect(c.message).toBeEnabled();
      await expect(c.message).toHaveValue('other-raw-message');
      await expectPage(form, 1, 1, 1);
      await releaseRead(page);
      await expectSelection(form, otherSession, 1, 'other-raw-message', '');
      expect(await c.message.locator('option[data-message-id]').allTextContents()).toEqual([
        expect.stringContaining('Other source evidence must survive'),
      ]);
      observations.versionSourceLoading = await loadingResult(page);
    } finally { await page.evaluate(() => (window as ObservationWindow).__messageGate?.restore()); }
    await c.source.selectOption(historySession);
    await expect(c.message).toBeEnabled();
    await expectPage(form, 1, 2, 2);
    await observeLoading(page, historySession, 1);
    await gateRevision(page, projectId, historySession, 1);
    try {
      await c.version.selectOption('1');
      await waitHeld(page);
      await expectLoading(form);
      await form.getByRole('button', { name: english.cancel, exact: true }).click();
      await startDraft();
      await selectHistoricalCitation();
      await releaseRead(page);
      await expectPage(form, 101, 105, 105);
      await expectSelection(form, historySession, 1, selectedId, exactQuote);
      observations.draftLoading = await loadingResult(page);
    } finally { await page.evaluate(() => (window as ObservationWindow).__messageGate?.restore()); }
    await expectReadOnly(page, baseline);
  });

  await test.step('a missing source read disables new citation saving and recovers without database changes', async () => {
    await gateRevision(page, projectId, historySession, 2, true);
    try {
      await c.version.selectOption('2');
      await waitHeld(page);
      await expect(form.locator('.memory-evidence-message-status[role=alert]')).toContainText(english.memoryEvidenceMessagesFailed);
      await expect(c.message).toBeDisabled();
      await expect(c.search).toBeDisabled();
      await expect(c.locate).toBeDisabled();
      await expect(c.save).toBeDisabled();
      await expect(c.message.locator('option[data-message-id]')).toHaveCount(0);
      await expect(c.range).toHaveCount(0);
      await expect(c.pages).toHaveCount(0);
    } finally { await page.evaluate(() => (window as ObservationWindow).__messageGate?.restore()); }
    await selectHistoricalCitation();
    await expectReadOnly(page, baseline);
    observations.missingRead = { simulatedMissingRevision: true, newCitationSaveDisabled: true, recovered: true };
  });

  await test.step('project-detail reload has its own write window, then scoped reads and project switching stay read-only', async () => {
    await gateRevision(page, projectId, historySession, 1);
    await observeLoading(page, historySession, 1);
    try {
      await dialog.getByRole('textbox', { name: english.projectStatus, exact: true }).fill('Synthetic explicit metadata write window.');
      await dialog.getByRole('button', { name: english.projectSaveDetails, exact: true }).click();
      await waitHeld(page);
      await expect(dialog.getByRole('button', { name: english.projectSaveDetails, exact: true })).toBeEnabled();
      await expectLoading(form);
      await expectSelection(form, historySession, 1, selectedId, exactQuote);
      const reloadWrites = await page.evaluate(() => ({ counts: (window as ObservationWindow).__messageWrites,
        stores: (window as ObservationWindow).__messageWriteStores }));
      expect(reloadWrites.counts).toEqual({ add: 0, put: 1, delete: 0, clear: 0 });
      expect(reloadWrites.stores).toEqual(['projects']);
      const afterDetails = await databaseSnapshot(page);
      for (const [name, state] of Object.entries(baseline.stores)) {
        if (name !== 'projects') expect(afterDetails.stores[name], `metadata window leaves ${name} unchanged`).toEqual(state);
      }
      observations.metadataWriteWindow = reloadWrites;
      baseline = afterDetails;
      await resetWrites(page);
      await c.source.selectOption(otherSession);
      await expect(c.message).toBeEnabled();
      await releaseRead(page);
      await expectSelection(form, otherSession, 1, 'other-raw-message', '');
      observations.reloadLoading = await loadingResult(page);
    } finally { await page.evaluate(() => (window as ObservationWindow).__messageGate?.restore()); }
    await c.source.selectOption(historySession);
    await expect(c.message).toBeEnabled();
    await gateRevision(page, projectId, historySession, 1);
    try {
      await c.version.selectOption('1');
      await waitHeld(page);
      await expectLoading(form);
      await otherProject.click();
      await expect(otherProject).toHaveClass(/active/);
      await expect(form).toHaveCount(0);
      await releaseRead(page);
      await expect(form).toHaveCount(0);
      await project.click();
      await expect(dialog.getByRole('button', { name: english.projectMemoryAdd, exact: true })).toBeEnabled();
      await startDraft();
      await selectHistoricalCitation();
    } finally { await page.evaluate(() => (window as ObservationWindow).__messageGate?.restore()); }
    await expectReadOnly(page, baseline);
  });

  await test.step('real review saves preserve historical raw-ID binding, while retained editing keeps the exact primary source', async () => {
    await c.save.click();
    await expect(form).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: english.projectMemoryAdd, exact: true })).toBeEnabled();
    let rows = await databaseRows(page);
    const saved = rows.memory!.find(row => row.topic === topic) as unknown as ProjectMemoryFact;
    expect(saved).toBeTruthy();
    expect(saved.origin).toBe('user');
    expect(saved.status).toBe('needs-review');
    expect(saved.evidence).toHaveLength(1);
    const evidence = saved.evidence[0]!;
    expect(evidence.sessionId).toBe(historySession);
    expect(evidence.version).toBe(1);
    expect(evidence.messageId).toBe(selectedId);
    expect(evidence.quote).toBe(exactQuote);
    expect(evidence.revisionFingerprint).toBe(fixture.historicalRevision.fingerprint);
    expect(evidence.messageFingerprintVersion).toBe(2);
    expect(evidence.quoteFingerprint).toBe(sha256(exactQuote));
    expect(evidence.bindingStatus).toBe('source_matched');
    expect(evidence.relation).toBe('unverified');
    expect(evidence.relationBasis).toBe('none');
    expect(saved.confirmationEventId).toBeUndefined();
    expect(saved.statusHistory?.map(change => change.status)).toEqual(['needs-review']);
    const afterSave = await databaseSnapshot(page);
    expectOnlyMemoryAndProjectChanged(baseline, afterSave);
    expect(rows.projects!.find(row => row.id === otherProjectRow.id)).toEqual(otherProjectRow);
    baseline = afterSave;
    await resetWrites(page);
    await gateRevision(page, projectId, historySession, 1);
    await observeLoading(page, historySession, 1);
    try {
      await dialog.locator(`.memory-fact[data-fact-id="${saved.id}"]`)
        .getByRole('button', { name: english.memoryCorrectFact, exact: true }).click();
      await waitHeld(page);
      await expectLoading(form, true);
      await expectSelection(form, historySession, 1, selectedId, exactQuote);
      await expect(c.message.locator('option[data-selected-fallback=true]')).toHaveAttribute('value', selectedId);
      await releaseRead(page);
      observations.retainedLoading = await loadingResult(page);
    } finally { await page.evaluate(() => (window as ObservationWindow).__messageGate?.restore()); }
    await expectPage(form, 1, 100, 105);
    await c.search.fill('not present in the retained source');
    await expectPage(form, 0, 0, 0);
    await c.locate.click();
    await expectPage(form, 101, 105, 105);
    await expectSelection(form, historySession, 1, selectedId, exactQuote);
    await expectReadOnly(page, baseline);
    await form.getByRole('textbox', { name: english.memoryStatement, exact: true }).fill(`${statement} Corrected review wording.`);
    await c.save.click();
    await expect(form).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: english.projectMemoryAdd, exact: true })).toBeEnabled();
    rows = await databaseRows(page);
    const edited = rows.memory!.find(row => row.id !== saved.id && row.topic === topic) as unknown as ProjectMemoryFact;
    expect(edited).toBeTruthy();
    expect(edited.origin).toBe('user');
    expect(edited.status).toBe('needs-review');
    expect(edited.evidence.map(binding)).toEqual(saved.evidence.map(binding));
    expect(edited.evidence[0]!.id).not.toBe(evidence.id);
    expect(edited.evidence[0]!.relation).toBe('unverified');
    expect(edited.evidence[0]!.relationBasis).toBe('none');
    expect(edited.evidence[0]!.relationHistory).toBeUndefined();
    expect(edited.confirmationEventId).toBeUndefined();
    expectOnlyMemoryAndProjectChanged(baseline, await databaseSnapshot(page));
    expect(rows.projects!.find(row => row.id === otherProjectRow.id)).toEqual(otherProjectRow);
    expect((rows.memory!.find(row => row.id === saved.id) as unknown as ProjectMemoryFact).evidence.map(binding)).toEqual(saved.evidence.map(binding));
    observations.saved = { origin: saved.origin, status: saved.status, sessionId: evidence.sessionId, version: evidence.version,
      messageId: evidence.messageId, quote: evidence.quote, bindingStatus: evidence.bindingStatus, relation: evidence.relation,
      relationBasis: evidence.relationBasis, retainedBindingPreserved: true, distinctEditedEvidenceId: true,
      noConfirmationEvents: rows.trustEvents!.length === 0, unrelatedProjectUnchanged: true };
  });
  expect(externalRequests).toBe(0);
  expect(navigationRequests).toBe(0);
  observations.requests = { externalRequests, navigationRequests };
  observations.finalDatabase = await databaseSnapshot(page);
  await test.info().attach('synthetic-message-pagination-observations', { body: Buffer.from(JSON.stringify(observations, null, 2)), contentType: 'application/json' });
});
