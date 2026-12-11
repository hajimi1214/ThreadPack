import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import type { Lang } from '../../src/i18n';
import { bindNewConversationEvidence, prepareEvidenceRevision } from '../../src/projects/evidence-binding';
import type { MemoryEvidence, ProjectMemoryFact } from '../../src/projects/memory-types';

test.use({ serviceWorkers: 'block' });

const fixtureTime = Date.UTC(2026, 0, 5, 12);
const sourceProjectId = 'synthetic-session-pagination';
const projectName = 'Pagination project A';
const otherProjectName = 'Pagination project B';
const oldSessionId = 'pagination-000';
const historicalMarker = 'PAGINATION_HISTORICAL_CONTENT_ONLY';
const currentMarker = 'PAGINATION_CURRENT_CONTENT_ONLY';
const allIds = Array.from({ length: 105 }, (_, index) => `pagination-${String(index).padStart(3, '0')}`).reverse();
type StoredSnapshot = Record<string, Record<string, unknown>[]>;

interface PaginationReadWindow extends Window {
  __paginationReadHeld?: boolean;
  __paginationReadTransactionComplete?: boolean;
  __paginationReadDelivered?: boolean;
  __releasePaginationRead?: () => void;
  __pickerStoreReads?: string[][];
  __restorePickerTransactions?: () => void;
}

const sha256 = (content: string) => createHash('sha256').update(content, 'utf8').digest('hex');

async function paginationBackup(): Promise<string> {
  const records: Record<string, unknown>[] = [];
  let evidence: MemoryEvidence | undefined;
  let revisionCount = 0;
  for (let index = 0; index < 105; index++) {
    const id = `pagination-${String(index).padStart(3, '0')}`;
    const title = `Saved pagination conversation ${String(index).padStart(3, '0')}`;
    const sourceName = `${id}.jsonl`;
    const messages = index === 0 ? [historicalMarker, currentMarker]
      : index === 104 ? ['Newest original content.', 'Newest current content.'] : [`Synthetic saved content ${index}.`];
    const contents = messages.map(content => `${JSON.stringify({ id: 'pagination-message', role: 'user', content })}\n`);
    records.push({ type: 'session', data: { id, sessionKey: `source:generic:${id}`, title, sourceName,
      platform: 'generic', sourceId: id, format: 'Messages JSON export', messageCount: 1,
      fingerprint: sha256(contents.at(-1)!), currentVersion: contents.length,
      createdAt: fixtureTime, updatedAt: fixtureTime + index * 10 + 2 } });
    for (const [versionIndex, content] of contents.entries()) {
      const version = versionIndex + 1;
      records.push({ type: 'revision', data: { sessionId: id, version, content, fingerprint: sha256(content),
        title, sourceName, platform: 'generic', sourceId: id, format: 'Messages JSON export', messageCount: 1,
        createdAt: fixtureTime + version } });
      revisionCount++;
      if (index === 0 && version === 1) {
        const revision = await prepareEvidenceRevision({ projectId: sourceProjectId, sessionId: id, version,
          content, fingerprint: sha256(content), sourceIdentity: { platform: 'generic', sourceName, sourceId: id } });
        evidence = await bindNewConversationEvidence({ id: 'pagination-evidence', kind: 'conversation',
          projectId: sourceProjectId, sourceProjectId, sessionId: id, version, messageId: 'pagination-message',
          reference: 'Oldest conversation v1', quote: historicalMarker, verification: 'source-matched', recordedAt: fixtureTime }, revision);
      }
    }
  }
  if (!evidence) throw new Error('Missing synthetic pagination evidence.');
  const fact: ProjectMemoryFact = { key: `${sourceProjectId}\0pagination-memory`, id: 'pagination-memory', projectId: sourceProjectId,
    category: 'decision', topic: 'Keep the complete source index', normalizedTopic: 'keep the complete source index',
    statement: 'A paged list must retain awareness of older source versions.', origin: 'user', status: 'needs-review', revision: 1,
    statusHistory: [{ status: 'needs-review', changedAt: fixtureTime }], evidence: [evidence], conflictsWith: [],
    createdAt: fixtureTime, updatedAt: fixtureTime };
  records.push({ type: 'memory', fingerprint: sha256(JSON.stringify(fact)), data: fact });
  records.unshift({ type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic 105-conversation pagination fixture.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime + 1050 }, sessionCount: 105, revisionCount, factCount: 1,
    updateCount: 0, claimCount: 0, trustStateCount: 0, trustEventCount: 0 });
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function storedSnapshot(page: Page): Promise<StoredSnapshot> {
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
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const rows = await Promise.all(names.map(name => new Promise<[string, Record<string, unknown>[]]>((resolve, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve([name, (request.result as Record<string, unknown>[])
          .sort((first, second) => JSON.stringify(first).localeCompare(JSON.stringify(second)))]);
        request.onerror = () => reject(request.error);
      })));
      await done;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  });
}

async function shownIds(dialog: Locator): Promise<string[]> {
  return dialog.locator('.project-session-item').evaluateAll(rows => rows.map(row => row.getAttribute('data-session-id')!));
}

async function expectPage(dialog: Locator, lang: Lang, page: number, total: number, ids: string[]): Promise<void> {
  const t = dictionary(lang);
  const number = new Intl.NumberFormat(lang);
  await expect(dialog.locator('.project-session-list')).toHaveAttribute('aria-busy', 'false');
  await expect(dialog.locator('.project-session-item')).toHaveCount(ids.length);
  expect(await shownIds(dialog)).toEqual(ids);
  await expect(dialog.locator('.project-session-range')).toHaveText(t.projectSessionRange.replace('{start}', number.format(ids.length ? page * 100 + 1 : 0))
    .replace('{end}', number.format(ids.length ? page * 100 + ids.length : 0)).replace('{total}', number.format(total)));
  const navigation = dialog.getByRole('navigation', { name: t.projectSessionPagination, exact: true });
  if (total <= 100 && page === 0) {
    await expect(navigation).toHaveCount(0);
    return;
  }
  await expect(navigation).toContainText(t.projectSessionPage.replace('{page}', number.format(page + 1))
    .replace('{pages}', number.format(Math.max(1, Math.ceil(total / 100)))));
  if (page === 0) await expect(navigation.getByRole('button', { name: t.prev, exact: true })).toBeDisabled();
  else await expect(navigation.getByRole('button', { name: t.prev, exact: true })).toBeEnabled();
  if ((page + 1) * 100 >= total) await expect(navigation.getByRole('button', { name: t.next, exact: true })).toBeDisabled();
  else await expect(navigation.getByRole('button', { name: t.next, exact: true })).toBeEnabled();
}

function localizedPickerLabel(lang: Lang, key: string): string {
  const value = (dictionary(lang) as unknown as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : key;
}

async function expectMemoryPickerPage(select: Locator, navigation: Locator, lang: Lang,
  page: number, totalPages: number, visibleSessions: number): Promise<void> {
  const t = dictionary(lang);
  const number = new Intl.NumberFormat(lang);
  await expect(select.locator('xpath=../..')).toHaveAttribute('aria-busy', 'false');
  // Both source selects include one permanent "all/choose" option; an off-page
  // controlled value adds one explicit fallback option.
  const selectedFallbacks = await select.locator('option[data-selected-fallback="true"]').count();
  await expect(select.locator('option')).toHaveCount(visibleSessions + 1 + selectedFallbacks);
  await expect(navigation).toContainText(t.projectSessionPage
    .replace('{page}', number.format(page + 1)).replace('{pages}', number.format(totalPages)));
  if (page === 0) await expect(navigation.getByRole('button', { name: t.prev, exact: true })).toBeDisabled();
  else await expect(navigation.getByRole('button', { name: t.prev, exact: true })).toBeEnabled();
  if (page + 1 >= totalPages) await expect(navigation.getByRole('button', { name: t.next, exact: true })).toBeDisabled();
  else await expect(navigation.getByRole('button', { name: t.next, exact: true })).toBeEnabled();
}

// Delay only delivery of a genuine successful IDB result. Data and transaction completion stay real.
async function holdNextRead(page: Page, kind: 'sessions' | 'history'): Promise<void> {
  await page.evaluate(mode => {
    const state = window as PaginationReadWindow;
    const openCursor = IDBIndex.prototype.openCursor;
    const getAll = IDBIndex.prototype.getAll;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    state.__paginationReadHeld = false;
    state.__paginationReadTransactionComplete = false;
    state.__paginationReadDelivered = false;
    const restore = () => { IDBIndex.prototype.openCursor = openCursor; IDBIndex.prototype.getAll = getAll; };
    state.__releasePaginationRead = () => { restore(); release(); };
    const observe = (request: IDBRequest, transaction: IDBTransaction, terminal: () => boolean) => {
      restore();
      transaction.addEventListener('complete', () => { state.__paginationReadTransactionComplete = true; }, { once: true });
      Object.defineProperty(request, 'onsuccess', { configurable: true,
        set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
          if (!listener) return;
          request.addEventListener('success', event => {
            if (!terminal()) { listener.call(request, event); return; }
            state.__paginationReadHeld = true;
            void gate.then(() => { listener.call(request, event); state.__paginationReadDelivered = true; });
          });
        } });
    };
    IDBIndex.prototype.openCursor = function (...args: Parameters<IDBIndex['openCursor']>) {
      const request = openCursor.apply(this, args);
      if (mode === 'sessions' && this.name === 'projectUpdatedAt' && this.objectStore.name === 'sessions') {
        observe(request, this.objectStore.transaction, () => request.result === null);
      }
      return request;
    };
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      const request = getAll.apply(this, args);
      if (mode === 'history' && this.name === 'projectSession' && this.objectStore.name === 'revisions') {
        observe(request, this.objectStore.transaction, () => true);
      }
      return request;
    };
  }, kind);
}

async function expectReadHeld(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const state = window as PaginationReadWindow;
    return state.__paginationReadHeld === true && state.__paginationReadTransactionComplete === true;
  })).toBe(true);
}

async function releaseRead(page: Page): Promise<void> {
  const held = await page.evaluate(() => {
    const state = window as PaginationReadWindow;
    state.__releasePaginationRead?.();
    return state.__paginationReadHeld === true;
  });
  if (held) await expect.poll(() => page.evaluate(() => (window as PaginationReadWindow).__paginationReadDelivered)).toBe(true);
}

test('saved project conversations page beyond 100 without stale results or changing navigation data', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveClass(/active/);
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-session-pagination.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(await paginationBackup()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const project = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(project).toHaveClass(/active/, { timeout: 30_000 });
  const projectId = await project.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  const history = dialog.locator('.project-history');
  const confirmation = dialog.locator('.project-revision-restore-confirmation');
  const english = dictionary('en');
  const nav = () => dialog.getByRole('navigation', { name: english.projectSessionPagination, exact: true });
  const query = dialog.getByRole('searchbox', { name: english.projectSearch, exact: true });
  await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
  const beforeNavigation = await storedSnapshot(page);
  expect(beforeNavigation.sessions).toHaveLength(105);
  const memory = dialog.locator('.memory-fact[data-fact-id="pagination-memory"]');
  await expect(memory.locator('.memory-stale')).toContainText(english.memoryStaleEvidence);

  await test.step('both pages are reachable and crossing a page clears historical restore targets', async () => {
    const next = nav().getByRole('button', { name: english.next, exact: true });
    await next.focus();
    await next.press('Enter');
    await expectPage(dialog, 'en', 1, 105, allIds.slice(100));
    const oldest = dialog.locator(`.project-session-item[data-session-id="${oldSessionId}"]`);
    await oldest.getByRole('button', { name: english.projectHistory, exact: true }).click();
    await expect(history.locator('.project-history-item')).toHaveCount(2);
    await history.locator('[data-revision-version="1"]').getByRole('button', { name: english.projectRestoreRevision, exact: true }).click();
    await expect(confirmation).toBeVisible();
    await nav().getByRole('button', { name: english.prev, exact: true }).click();
    await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
    await expect(history).toHaveCount(0);
    await expect(confirmation).toHaveCount(0);
    await expect(memory.locator('.memory-stale')).toContainText(english.memoryStaleEvidence);

    await holdNextRead(page, 'history');
    try {
      await dialog.locator('.project-session-item[data-session-id="pagination-104"]')
        .getByRole('button', { name: english.projectHistory, exact: true }).click();
      await expectReadHeld(page);
      await nav().getByRole('button', { name: english.next, exact: true }).click();
      await expectPage(dialog, 'en', 1, 105, allIds.slice(100));
    } finally { await releaseRead(page); }
    await expect(history).toHaveCount(0);
    await expect(confirmation).toHaveCount(0);
    expect(await storedSnapshot(page)).toEqual(beforeNavigation);
  });

  await test.step('historical-body search resets the page and obsolete query results cannot replace it', async () => {
    await query.fill(historicalMarker);
    await expectPage(dialog, 'en', 0, 1, [oldSessionId]);
    await expect(dialog.locator('.project-session-item')).toContainText(english.projectTextMatch);
    await query.fill('no-such-pagination-content');
    await expectPage(dialog, 'en', 0, 0, []);
    await expect(dialog.locator('.project-empty-state')).toContainText(english.projectNoMatches);
    await dialog.locator('.project-empty-state').getByRole('button', { name: english.clearFilters, exact: true }).click();
    await expect(query).toHaveValue('');
    await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
    await query.fill(historicalMarker);
    await expectPage(dialog, 'en', 0, 1, [oldSessionId]);
    await query.press('Escape');
    await expect(query).toHaveValue('');
    await expect(query).toBeFocused();
    await expect(dialog).toBeVisible();
    await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
    await query.fill('no-such-pagination-content');
    await expectPage(dialog, 'en', 0, 0, []);
    await holdNextRead(page, 'sessions');
    try {
      await query.fill('Saved pagination conversation');
      await expectReadHeld(page);
      await expect(dialog.locator('.project-session-list')).toHaveAttribute('aria-busy', 'true');
      await expect(dialog.locator('.project-session-item')).toHaveCount(0);
      await query.fill(historicalMarker);
      await expectPage(dialog, 'en', 0, 1, [oldSessionId]);
    } finally { await releaseRead(page); }
    await expectPage(dialog, 'en', 0, 1, [oldSessionId]);
    await query.fill('');
    await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
  });

  await test.step('a delayed old page cannot enter another project and a failed read offers a real retry', async () => {
    await holdNextRead(page, 'sessions');
    try {
      await nav().getByRole('button', { name: english.next, exact: true }).click();
      await expectReadHeld(page);
      await expect(dialog.locator('.project-session-item')).toHaveCount(0);
      await otherProject.click();
      await expect(otherProject).toHaveClass(/active/);
      await expectPage(dialog, 'en', 0, 0, []);
    } finally { await releaseRead(page); }
    await expectPage(dialog, 'en', 0, 0, []);
    await expect(dialog.locator('.project-empty-state')).toContainText(english.projectNoSessions);
    await page.evaluate(() => {
      const openCursor = IDBIndex.prototype.openCursor;
      IDBIndex.prototype.openCursor = function (...args: Parameters<IDBIndex['openCursor']>) {
        if (this.name === 'projectUpdatedAt' && this.objectStore.name === 'sessions') {
          IDBIndex.prototype.openCursor = openCursor;
          throw new DOMException('Synthetic pagination read failure.', 'UnknownError');
        }
        return openCursor.apply(this, args);
      };
    });
    await project.click();
    const readError = dialog.getByRole('alert').filter({ hasText: english.projectSessionLoadFailed });
    await expect(readError).toBeVisible();
    await expect(readError).not.toContainText('Synthetic pagination read failure.');
    await expect(dialog.locator('.project-session-item')).toHaveCount(0);
    await readError.getByRole('button', { name: english.projectSessionRetry, exact: true }).click();
    await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
    await expect(readError).toHaveCount(0);
    expect(await storedSnapshot(page)).toEqual(beforeNavigation);
  });

  await test.step('five-language page controls remain keyboard-usable on a narrow viewport', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of SUPPORTED_LANGUAGES) {
      const t = dictionary(locale.code);
      await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
      await expectPage(dialog, locale.code, 0, 105, allIds.slice(0, 100));
      const localizedNav = dialog.getByRole('navigation', { name: t.projectSessionPagination, exact: true });
      const next = localizedNav.getByRole('button', { name: t.next, exact: true });
      await next.focus();
      await next.press('Enter');
      await expectPage(dialog, locale.code, 1, 105, allIds.slice(100));
      await expect(localizedNav.getByRole('button', { name: t.prev, exact: true })).toBeEnabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await localizedNav.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await localizedNav.getByRole('button', { name: t.prev, exact: true }).click();
    }
    await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
    expect(await storedSnapshot(page)).toEqual(beforeNavigation);
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  await test.step('a historical version on the oldest page opens its true saved content', async () => {
    await nav().getByRole('button', { name: english.next, exact: true }).click();
    await expectPage(dialog, 'en', 1, 105, allIds.slice(100));
    await dialog.locator(`.project-session-item[data-session-id="${oldSessionId}"]`)
      .getByRole('button', { name: english.projectHistory, exact: true }).click();
    await expect(history.locator('.project-history-item')).toHaveCount(2);
    await history.locator('[data-revision-version="1"]').getByRole('button', { name: english.projectOpenSession, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.message-content').first()).toContainText(historicalMarker);
    await expect(page.locator('.messages-list')).not.toContainText(currentMarker);
    expect(await storedSnapshot(page)).toEqual(beforeNavigation);
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
    await project.click();
    await expectPage(dialog, 'en', 0, 105, allIds.slice(0, 100));
  });

  await test.step('a refreshed out-of-range last page clamps after explicit synthetic data removal', async () => {
    await nav().getByRole('button', { name: english.next, exact: true }).click();
    await expectPage(dialog, 'en', 1, 105, allIds.slice(100));
    // Intentional fixture mutation, outside the read-only navigation assertion above.
    await page.evaluate(async id => {
      const opening = indexedDB.open('threadpack-project-library');
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      try {
        const transaction = database.transaction(['sessions', 'revisions'], 'readwrite');
        const done = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
        for (let index = 0; index < 5; index++) {
          const sessionId = `pagination-${String(index).padStart(3, '0')}`;
          transaction.objectStore('sessions').delete(`${id}\0${sessionId}`);
          const revisions = transaction.objectStore('revisions');
          const keys = revisions.index('projectSession').openKeyCursor(IDBKeyRange.only([id, sessionId]));
          keys.onsuccess = () => {
            const cursor = keys.result;
            if (cursor) { revisions.delete(cursor.primaryKey); cursor.continue(); }
          };
        }
        await done;
      } finally { database.close(); }
    }, projectId!);
    const afterFixtureRemoval = await storedSnapshot(page);
    expect(afterFixtureRemoval.sessions).toHaveLength(100);
    // This existing explicit save is a real project details write and reload trigger.
    await dialog.getByRole('button', { name: english.projectSaveDetails, exact: true }).click();
    await expectPage(dialog, 'en', 0, 100, allIds.slice(0, 100));
    const afterRefresh = await storedSnapshot(page);
    for (const name of Object.keys(afterFixtureRemoval).filter(name => name !== 'projects')) {
      expect(afterRefresh[name], `${name} remains unchanged by page clamping`).toEqual(afterFixtureRemoval[name]);
    }
    const otherBefore = afterFixtureRemoval.projects!.find(record => record.id !== projectId);
    expect(afterRefresh.projects!.find(record => record.id === otherBefore?.id)).toEqual(otherBefore);
    await query.fill(historicalMarker);
    await expectPage(dialog, 'en', 0, 0, []);
    await query.fill('');
    await expectPage(dialog, 'en', 0, 100, allIds.slice(0, 100));
    expect(await storedSnapshot(page)).toEqual(afterRefresh);
  });
});

test('memory source selectors paginate independently and retain full historical context', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveClass(/active/);
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-session-pagination.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(await paginationBackup()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const project = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(project).toHaveClass(/active/, { timeout: 30_000 });

  const restoredProjectId = await project.getAttribute('data-project-id');
  expect(restoredProjectId).toBeTruthy();
  const storeBundle = await build({ entryPoints: [resolve('src/projects/store.ts')], bundle: true, write: false,
    format: 'iife', globalName: 'ThreadPackStore', platform: 'browser', target: 'es2022', minify: true });
  await page.addScriptTag({ content: storeBundle.outputFiles[0]!.text });
  const storeContract = await page.evaluate(async ({ projectId, oldId }) => {
    interface StoreApi {
      listProjectSessionChoices(projectId: string, query?: string, page?: number, selectedIds?: string[], locale?: string): Promise<{
        choices: { id: string; title: string; currentVersion: number; updatedAt: number }[];
        selected: { id: string; title: string; currentVersion: number; updatedAt: number }[];
        total: number; page: number; pageCount: number;
      }>;
    }
    const runtime = window as unknown as Window & { ThreadPackStore: StoreApi; __choiceTransactions?: string[][] };
    const api = runtime.ThreadPackStore;
    const observedTransactions: string[][] = [];
    const originalTransaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function(this: IDBDatabase, storeNames: string | string[], mode?: IDBTransactionMode, options?: IDBTransactionOptions) {
      observedTransactions.push((Array.isArray(storeNames) ? storeNames : [storeNames]).map(String));
      return Reflect.apply(originalTransaction, this, [storeNames, mode, options]);
    } as typeof IDBDatabase.prototype.transaction;
    try {
      const firstPage = await api.listProjectSessionChoices(projectId, '', 0, [oldId], 'en');
      const titleMatch = await api.listProjectSessionChoices(projectId, 'conversation 104', 0, [], 'en');
      const clamped = await api.listProjectSessionChoices(projectId, '', 20, [oldId], 'en');
      const isolated = await api.listProjectSessionChoices('missing-project', '', 0, [oldId], 'en');
      return { firstPage, titleMatch, clamped, isolated, observedTransactions };
    } finally { IDBDatabase.prototype.transaction = originalTransaction; }
  }, { projectId: restoredProjectId!, oldId: oldSessionId });
  expect(storeContract.firstPage).toMatchObject({ total: 105, page: 0, pageCount: 4,
    choices: expect.arrayContaining([expect.objectContaining({ id: 'pagination-104' })]),
    selected: [{ id: oldSessionId, title: 'Saved pagination conversation 000', currentVersion: 2 }] });
  expect(storeContract.firstPage.choices).toHaveLength(30);
  expect(storeContract.titleMatch).toMatchObject({ total: 1, page: 0, pageCount: 1,
    choices: [{ id: 'pagination-104', title: 'Saved pagination conversation 104' }] });
  expect(storeContract.clamped).toMatchObject({ total: 105, page: 3, pageCount: 4 });
  expect(storeContract.clamped.choices).toHaveLength(15);
  expect(storeContract.clamped.choices).toContainEqual(expect.objectContaining({
    id: oldSessionId, title: 'Saved pagination conversation 000', currentVersion: 2,
  }));
  expect(storeContract.clamped.selected).toEqual([]);
  expect(storeContract.isolated).toMatchObject({ choices: [], selected: [], total: 0, page: 0, pageCount: 1 });
  expect(storeContract.observedTransactions.length).toBeGreaterThan(0);
  expect(storeContract.observedTransactions.every(names => names.length === 1 && names[0] === 'sessions')).toBe(true);

  const english = dictionary('en');
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  const evidenceSelect = form.getByRole('combobox', { name: english.memorySession, exact: true });
  const evidenceSearch = form.getByLabel(localizedPickerLabel('en', 'memoryEvidenceSessionSearch'), { exact: true });
  const evidenceNavigation = form.getByRole('navigation', {
    name: localizedPickerLabel('en', 'memoryEvidenceSessionPagination'), exact: true,
  });
  const contextSelect = dialog.getByRole('combobox', { name: english.memoryContextSourceFilter, exact: true });
  const contextSearch = dialog.getByLabel(localizedPickerLabel('en', 'memoryContextSessionSearch'), { exact: true });
  const contextNavigation = dialog.getByRole('navigation', {
    name: localizedPickerLabel('en', 'memoryContextSessionPagination'), exact: true,
  });

  await test.step('each selector exposes thirty sessions per page and four pages', async () => {
    await expectMemoryPickerPage(evidenceSelect, evidenceNavigation, 'en', 0, 4, 30);
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 0, 4, 30);

    for (let index = 0; index < 3; index++) {
      await evidenceNavigation.getByRole('button', { name: english.next, exact: true }).click();
    }
    await expectMemoryPickerPage(evidenceSelect, evidenceNavigation, 'en', 3, 4, 15);
    // Moving the evidence picker does not move the independent context picker.
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 0, 4, 30);
  });

  await test.step('the evidence picker keeps an off-page selection through paging and search', async () => {
    await evidenceSelect.selectOption(oldSessionId);
    await expect(evidenceSelect).toHaveValue(oldSessionId);
    await evidenceNavigation.getByRole('button', { name: english.prev, exact: true }).click();
    await expectMemoryPickerPage(evidenceSelect, evidenceNavigation, 'en', 2, 4, 30);
    const evidenceFallback = evidenceSelect.locator(`option[value="${oldSessionId}"]`);
    await expect(evidenceFallback).toHaveCount(1);
    await expect(evidenceFallback).toContainText('Saved pagination conversation 000');

    await expect(form.locator('.memory-source-session-picker').first()).toHaveAttribute('aria-busy', 'false');
    await page.evaluate(() => {
      const runtime = window as PaginationReadWindow;
      const originalTransaction = IDBDatabase.prototype.transaction;
      runtime.__pickerStoreReads = [];
      runtime.__restorePickerTransactions = () => { IDBDatabase.prototype.transaction = originalTransaction; };
      IDBDatabase.prototype.transaction = function(this: IDBDatabase, storeNames: string | string[], mode?: IDBTransactionMode, options?: IDBTransactionOptions) {
        runtime.__pickerStoreReads!.push((Array.isArray(storeNames) ? storeNames : [storeNames]).map(String));
        return Reflect.apply(originalTransaction, this, [storeNames, mode, options]);
      } as typeof IDBDatabase.prototype.transaction;
    });
    try {
      await evidenceSearch.fill('Saved pagination conversation 104');
      await expect(evidenceSelect).toHaveValue(oldSessionId);
      await expect(evidenceSelect.locator('option[value="pagination-104"]')).toHaveCount(1);
      await expect(evidenceSelect.locator(`option[value="${oldSessionId}"]`)).toContainText('Saved pagination conversation 000');
      // One matching result plus the permanent choice and selected fallback proves
      // the full-title search returns one result without evicting its selected source.
      await expect(evidenceSelect.locator('option')).toHaveCount(3);
      const pickerTransactions = await page.evaluate(() => (window as PaginationReadWindow).__pickerStoreReads ?? []);
      expect(pickerTransactions.length).toBeGreaterThan(0);
      expect(pickerTransactions.every(names => names.length === 1 && names[0] === 'sessions')).toBe(true);
    } finally {
      await page.evaluate(() => (window as PaginationReadWindow).__restorePickerTransactions?.());
    }
    await expect(contextSearch).toHaveValue('');
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 0, 4, 30);
  });

  await test.step('the context picker has its own page and query and keeps its selected fallback', async () => {
    for (let index = 0; index < 3; index++) {
      await contextNavigation.getByRole('button', { name: english.next, exact: true }).click();
    }
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 3, 4, 15);
    // The evidence picker remains filtered independently on its single result.
    await expect(evidenceSearch).toHaveValue('Saved pagination conversation 104');
    await expect(evidenceSelect).toHaveValue(oldSessionId);

    await contextSelect.selectOption(oldSessionId);
    await expect(contextSelect).toHaveValue(oldSessionId);
    await contextNavigation.getByRole('button', { name: english.prev, exact: true }).click();
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 2, 4, 30);
    const contextFallback = contextSelect.locator(`option[value="${oldSessionId}"]`);
    await expect(contextFallback).toHaveCount(1);
    await expect(contextFallback).toContainText('Saved pagination conversation 000');

    await contextSearch.fill('Saved pagination conversation 001');
    await expect(contextSelect).toHaveValue(oldSessionId);
    await expect(contextSelect.locator('option[value="pagination-001"]')).toHaveCount(1);
    await expect(contextSelect.locator(`option[value="${oldSessionId}"]`)).toContainText('Saved pagination conversation 000');
    await expect(contextSelect.locator('option')).toHaveCount(3);
    await expect(evidenceSearch).toHaveValue('Saved pagination conversation 104');
    await expect(evidenceSelect).toHaveValue(oldSessionId);

    await contextSearch.fill('no matching source title');
    const contextPicker = contextSearch.locator('xpath=../..');
    await expect(contextPicker.getByText(english.memoryAINoSessionMatches, { exact: true })).toBeVisible();
    await contextSearch.fill('');
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 0, 4, 30);
  });

  await test.step('a failed context source read can retry without losing picker state', async () => {
    const versionFilter = dialog.getByRole('combobox', { name: english.memoryContextVersionFilter, exact: true });
    await expect(versionFilter.locator('option')).toHaveCount(3);
    await versionFilter.selectOption('2');
    await contextSearch.fill('');
    await contextNavigation.getByRole('button', { name: english.next, exact: true }).click();
    await contextNavigation.getByRole('button', { name: english.next, exact: true }).click();
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 2, 4, 30);
    await page.evaluate(() => {
      const original = IDBIndex.prototype.openCursor;
      let injected = false;
      IDBIndex.prototype.openCursor = function(this: IDBIndex, ...args: Parameters<IDBIndex['openCursor']>) {
        if (!injected && this.objectStore.name === 'sessions' && this.name === 'projectUpdatedAt') {
          injected = true;
          IDBIndex.prototype.openCursor = original;
          throw new DOMException('Synthetic session-choice read failure.', 'UnknownError');
        }
        return original.apply(this, args);
      };
    });
    await contextNavigation.getByRole('button', { name: english.next, exact: true }).click();
    const contextPicker = contextSearch.locator('xpath=../..');
    await expect(contextPicker).toHaveAttribute('aria-busy', 'false');
    await expect(contextPicker.getByRole('alert')).toBeVisible();
    await expect(project).toHaveClass(/active/);
    await expect(contextSearch).toHaveValue('');
    await expect(contextSelect).toHaveValue(oldSessionId);
    await expect(versionFilter).toHaveValue('2');
    await expect(versionFilter.locator('option[value="1"]')).toHaveCount(1);
    await expect(versionFilter.locator('option[value="2"]')).toHaveCount(1);

    await contextPicker.getByRole('button', { name: english.projectSessionRetry, exact: true }).click();
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 3, 4, 15);
    await expect(contextPicker.getByRole('alert')).toHaveCount(0);
    await expect(contextSearch).toHaveValue('');
    await expect(contextSelect).toHaveValue(oldSessionId);
    await expect(contextSelect.locator(`option[value="${oldSessionId}"]`)).toContainText('Saved pagination conversation 000');
    await expect(versionFilter).toHaveValue('2');
    await expect(versionFilter.locator('option[value="1"]')).toHaveCount(1);
    await expect(versionFilter.locator('option[value="2"]')).toHaveCount(1);
  });

  await test.step('switching projects clears both selector queries and pages', async () => {
    await otherProject.click();
    await expect(otherProject).toHaveClass(/active/);
    await expect(contextSearch).toHaveValue('');
    await expect(contextSelect).toHaveValue('');

    await project.click();
    await expect(project).toHaveClass(/active/);
    await expect(contextSearch).toHaveValue('');
    await expect(contextSelect).toHaveValue('');
    await expectMemoryPickerPage(contextSelect, contextNavigation, 'en', 0, 4, 30);
    await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
    await expect(evidenceSearch).toHaveValue('');
    await expectMemoryPickerPage(evidenceSelect, evidenceNavigation, 'en', 0, 4, 30);
  });

  await test.step('context generation still resolves the oldest historical source', async () => {
    await dialog.getByRole('button', { name: english.memoryContextGenerate, exact: true }).click();
    const output = dialog.getByRole('textbox', { name: english.memoryContextTitle, exact: true });
    await expect(output).toBeVisible();
    const generated = await output.inputValue();
    expect(generated).toContain('Saved pagination conversation 000');
    expect(generated).toContain('v1 / pagination-message');
    expect(generated).toContain('historical version');
    expect(generated).toContain(historicalMarker);
  });

  await test.step('context package retains the selected historical citation after lazy loading', async () => {
    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: english.memoryContextPackage, exact: true }).click();
    const download = await downloadPromise;
    const archive = unzipSync(new Uint8Array(await readFile(await download.path())));
    const contextFile = strFromU8(archive['PROJECT_CONTEXT.md']!);
    const memoryFile = JSON.parse(strFromU8(archive['threadpack-memory.json']!)) as {
      facts: { evidence: { sessionId?: string; sessionTitle?: string; version?: number }[] }[];
    };
    expect(contextFile).toContain('Saved pagination conversation 000');
    expect(contextFile).toContain('v1 / pagination-message');
    expect(contextFile).toContain(historicalMarker);
    expect(memoryFile.facts.flatMap(fact => fact.evidence)).toContainEqual(expect.objectContaining({
      sessionId: oldSessionId, sessionTitle: 'Saved pagination conversation 000', version: 1,
    }));
  });
});
