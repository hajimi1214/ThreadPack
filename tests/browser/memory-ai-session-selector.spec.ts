import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import type { Lang } from '../../src/i18n';

// Failed traces include network headers and postData. Keep this synthetic-provider
// case in structured assertion reports without persisting credentials or payloads.
test.use({ serviceWorkers: 'block', trace: 'off' });

const fixtureTime = Date.UTC(2026, 0, 6, 12);
const projectName = 'Synthetic AI selector project';
const otherProjectName = 'Empty AI selector project';
const sharedTitle = 'Shared extraction conversation';
const uniqueTitle = 'Ｆｏｃｕｓ Ｔａｒｇｅｔ';
const providerEndpoint = 'https://threadpack-selector.example.invalid/v1/chat/completions';
const syntheticKeyPrefix = 'synthetic-selector-key-';
const allIds = Array.from({ length: 32 }, (_, index) => `selector-${String(index).padStart(3, '0')}`).reverse();
const sourceMarker = (id: string) => `SYNTHETIC_AI_SOURCE:${id}`;
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

type WriteCounts = Record<'add' | 'put' | 'delete' | 'clear', number>;
interface SelectorObservationWindow extends Window {
  __selectorWrites?: WriteCounts;
  __failNextAISourceRead?: boolean;
  __aiSourceListReadCount?: number;
}
interface ContextDownloadObservationWindow extends Window { __contextDownloadClicks?: number }
interface DatabaseFingerprint {
  stores: Record<string, { count: number; sha256: string }>;
  containsSyntheticKey: boolean;
}

function selectorBackup(): string {
  const records: Record<string, unknown>[] = [{ type: 'threadpack_project', version: 8,
    projectId: 'synthetic-ai-selector', createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic fixture for local AI source selection.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime + 32 },
    sessionCount: 32, revisionCount: 32, factCount: 0, updateCount: 0, claimCount: 0,
    trustStateCount: 0, trustEventCount: 0 }];
  for (let index = 0; index < 32; index++) {
    const id = `selector-${String(index).padStart(3, '0')}`;
    const title = index === 0 ? uniqueTitle : sharedTitle;
    const sourceName = `${id}.jsonl`;
    const content = `${JSON.stringify({ id: 'selector-message', role: 'user', content: sourceMarker(id) })}\n`;
    const fingerprint = sha256(content);
    records.push({ type: 'session', data: { id, sessionKey: `source:generic:${id}`, title, sourceName,
      platform: 'generic', sourceId: id, format: 'Messages JSON export', messageCount: 1,
      fingerprint, currentVersion: 1, createdAt: fixtureTime, updatedAt: fixtureTime + index + 1 } });
    records.push({ type: 'revision', data: { sessionId: id, version: 1, content, fingerprint,
      title, sourceName, platform: 'generic', sourceId: id, format: 'Messages JSON export', messageCount: 1,
      createdAt: fixtureTime + index + 1 } });
  }
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function databaseFingerprint(page: Page): Promise<DatabaseFingerprint> {
  return page.evaluate(async keyPrefix => {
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
      const rows = await Promise.all(names.map(name => new Promise<[string, unknown[]]>((resolve, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve([name, request.result as unknown[]]);
        request.onerror = () => reject(request.error);
      })));
      await done;
      let containsSyntheticKey = false;
      const fingerprints = await Promise.all(rows.map(async ([name, values]) => {
        const canonical = values.map(value => JSON.stringify(value)).sort().join('\n');
        containsSyntheticKey ||= canonical.includes(keyPrefix);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
        const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
        return [name, { count: values.length, sha256: hash }];
      }));
      return { stores: Object.fromEntries(fingerprints), containsSyntheticKey };
    } finally { database.close(); }
  }, syntheticKeyPrefix);
}

async function observeRecordWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const observation = window as SelectorObservationWindow;
    observation.__selectorWrites = { add: 0, put: 0, delete: 0, clear: 0 };
    for (const method of ['add', 'put', 'delete', 'clear'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, method)!;
      const original = descriptor.value as (...args: unknown[]) => unknown;
      Object.defineProperty(IDBObjectStore.prototype, method, { ...descriptor,
        value: function (this: IDBObjectStore, ...args: unknown[]) {
          observation.__selectorWrites![method]++;
          return Reflect.apply(original, this, args);
        },
      });
    }
  });
}

async function writeCounts(page: Page): Promise<WriteCounts | undefined> {
  return page.evaluate(() => (window as SelectorObservationWindow).__selectorWrites);
}

async function storageContainsSyntheticKey(page: Page): Promise<boolean> {
  return page.evaluate(prefix => [localStorage, sessionStorage].some(storage =>
    Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index)!) ?? '')
      .some(value => value.includes(prefix))), syntheticKeyPrefix);
}

async function advanceSessionVersion(page: Page, sessionId: string, title: string): Promise<void> {
  await page.evaluate(async ({ projectId, sessionId, title }) => {
    const opening = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    try {
      const transaction = database.transaction(['sessions', 'revisions'], 'readwrite');
      const sessions = transaction.objectStore('sessions');
      const revisions = transaction.objectStore('revisions');
      const sessionRequest = sessions.get(`${projectId}\0${sessionId}`);
      const revisionRequest = revisions.get([projectId, sessionId, 1]);
      let session: Record<string, unknown> | undefined;
      let revision: Record<string, unknown> | undefined;
      let writesQueued = false;
      const queueWrites = () => {
        if (writesQueued || !session || !revision) return;
        writesQueued = true;
        const currentVersion = Number(session.currentVersion) + 1;
        const updatedAt = Date.now();
        revisions.add({ ...revision, key: [projectId, sessionId, currentVersion], version: currentVersion, title, createdAt: updatedAt });
        sessions.put({ ...session, title, currentVersion, updatedAt });
      };
      const complete = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic session update was aborted.'));
        transaction.onerror = () => reject(transaction.error ?? new Error('Synthetic session update failed.'));
      });
      sessionRequest.onsuccess = () => {
        session = sessionRequest.result as Record<string, unknown> | undefined;
        if (!session) { transaction.abort(); return; }
        queueWrites();
      };
      revisionRequest.onsuccess = () => {
        revision = revisionRequest.result as Record<string, unknown> | undefined;
        if (!revision) { transaction.abort(); return; }
        queueWrites();
      };
      await complete;
    } finally { database.close(); }
  }, { projectId: 'synthetic-ai-selector', sessionId, title });
}

async function observeContextDownloads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const observation = window as ContextDownloadObservationWindow;
    observation.__contextDownloadClicks = 0;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download === 'threadpack-project-context.md') observation.__contextDownloadClicks!++;
    };
  });
}

// Generate and fill a synthetic credential only inside the browser. Assertions and
// the route handler receive its SHA-256, never the value to print or persist.
async function setSyntheticKey(keyField: Locator): Promise<string> {
  return keyField.evaluate(async (element, prefix) => {
    const input = element as HTMLInputElement;
    const value = `${prefix}${crypto.randomUUID()}`;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`Bearer ${value}`));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }, syntheticKeyPrefix);
}

function sessionRows(ai: Locator, lang: Lang = 'en'): Locator {
  return ai.getByRole('group', { name: dictionary(lang).memoryAISelectSessions, exact: true })
    .locator('label[data-session-id]');
}

function sessionCheckbox(ai: Locator, id: string, lang: Lang = 'en'): Locator {
  return ai.getByRole('group', { name: dictionary(lang).memoryAISelectSessions, exact: true })
    .locator(`label[data-session-id="${id}"]`).getByRole('checkbox');
}

function selectedRows(ai: Locator, lang: Lang = 'en'): Locator {
  return ai.getByRole('list', { name: dictionary(lang).memoryAISelectedSessions, exact: true })
    .locator('li[data-session-id]');
}

async function expectSelected(ai: Locator, ids: string[], lang: Lang = 'en'): Promise<void> {
  await expect.poll(() => selectedRows(ai, lang).evaluateAll(rows => rows
    .map(row => row.getAttribute('data-session-id')!).sort())).toEqual([...ids].sort());
}

async function removeSelected(ai: Locator, id: string, lang: Lang = 'en'): Promise<void> {
  const title = id === 'selector-000' ? uniqueTitle : sharedTitle;
  await ai.getByRole('list', { name: dictionary(lang).memoryAISelectedSessions, exact: true })
    .locator(`li[data-session-id="${id}"]`)
    .getByRole('button', { name: dictionary(lang).memoryAIRemoveSession.replace('{title}', title), exact: true }).click();
}

async function expectPage(ai: Locator, lang: Lang, page: number, total: number, ids: string[]): Promise<void> {
  const t = dictionary(lang);
  const numbers = new Intl.NumberFormat(lang);
  const rows = sessionRows(ai, lang);
  await expect(rows).toHaveCount(ids.length);
  expect(await rows.evaluateAll(elements => elements.map(element => element.getAttribute('data-session-id')!))).toEqual(ids);
  await expect(ai.locator('.memory-ai-session-range')).toHaveText(t.projectSessionRange
    .replace('{start}', numbers.format(ids.length ? page * 30 + 1 : 0))
    .replace('{end}', numbers.format(ids.length ? page * 30 + ids.length : 0))
    .replace('{total}', numbers.format(total)));
  const nav = ai.getByRole('navigation', { name: t.memoryAISessionPagination, exact: true });
  if (total <= 30) {
    await expect(nav).toHaveCount(0);
  } else {
    await expect(nav).toContainText(t.projectSessionPage.replace('{page}', numbers.format(page + 1))
      .replace('{pages}', numbers.format(Math.ceil(total / 30))));
    if (page === 0) await expect(nav.getByRole('button', { name: t.prev, exact: true })).toBeDisabled();
    else await expect(nav.getByRole('button', { name: t.prev, exact: true })).toBeEnabled();
    if ((page + 1) * 30 >= total) await expect(nav.getByRole('button', { name: t.next, exact: true })).toBeDisabled();
    else await expect(nav.getByRole('button', { name: t.next, exact: true })).toBeEnabled();
  }
}

test('local AI sources remain reachable after thirty and only explicit simulated extraction sends selected evidence', async ({ page }) => {
  test.setTimeout(180_000);
  let observeRequests = false;
  const observedRequests: { method: string; simulatedProvider: boolean }[] = [];
  let blockedExternalRequests = 0;
  const baseOrigin = new URL(test.info().project.use.baseURL!).origin;
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin === baseOrigin) await route.continue();
    else { blockedExternalRequests++; await route.abort('blockedbyclient'); }
  });
  page.on('request', request => {
    if (observeRequests) observedRequests.push({ method: request.method(), simulatedProvider: request.url() === providerEndpoint });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveClass(/active/);
  const choosing = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await choosing).setFiles({ name: 'synthetic-ai-selector.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(selectorBackup()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const project = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(project).toHaveClass(/active/, { timeout: 30_000 });
  await expect(dialog.locator('.project-session-item')).toHaveCount(32);
  const english = dictionary('en');
  const ai = dialog.locator('.memory-ai-panel');
  await ai.locator('summary').click();
  await page.evaluate(() => {
    const state = window as Window & { __failNextAIChoiceRead?: boolean };
    state.__failNextAIChoiceRead = true;
    const original = IDBIndex.prototype.openCursor;
    IDBIndex.prototype.openCursor = function (...args: Parameters<typeof original>) {
      if (state.__failNextAIChoiceRead && this.name === 'projectUpdatedAt' && this.objectStore.name === 'sessions'
        && this.objectStore.transaction.mode === 'readonly') {
        IDBIndex.prototype.openCursor = original;
        delete state.__failNextAIChoiceRead;
        throw new DOMException('Synthetic AI session-choice read failure.', 'UnknownError');
      }
      return original.apply(this, args);
    };
  });
  await ai.getByLabel(english.memoryAIEnable, { exact: true }).check();
  const readRetry = ai.getByRole('button', { name: english.projectSessionRetry, exact: true });
  await expect(ai.getByText(english.memoryLoadFailed, { exact: true })).toBeVisible();
  await expect(readRetry).toBeVisible();
  await readRetry.click();
  await expectPage(ai, 'en', 0, 32, allIds.slice(0, 30));
  await expect(readRetry).toHaveCount(0);
  const beforeNavigation = await databaseFingerprint(page);
  expect(beforeNavigation.stores.sessions!.count).toBe(32);
  expect(beforeNavigation.stores.revisions!.count).toBe(32);
  expect(beforeNavigation.stores.memory!.count).toBe(0);
  expect(beforeNavigation.containsSyntheticKey).toBe(false);
  await observeRecordWrites(page);
  observeRequests = true;
  const query = () => ai.getByRole('searchbox', { name: english.memoryAISessionSearch, exact: true });
  const nav = () => ai.getByRole('navigation', { name: english.memoryAISessionPagination, exact: true });
  const zeroWrites: WriteCounts = { add: 0, put: 0, delete: 0, clear: 0 };
  const assertReadOnlyNavigation = async () => {
    expect(observedRequests).toEqual([]);
    expect(blockedExternalRequests).toBe(0);
    expect(await writeCounts(page)).toEqual(zeroWrites);
    expect(await databaseFingerprint(page)).toEqual(beforeNavigation);
    expect(await storageContainsSyntheticKey(page)).toBe(false);
  };

  await test.step('thirty-one same-title sources and the unique oldest source are reachable through thirty-row pages', async () => {
    const next = nav().getByRole('button', { name: english.next, exact: true });
    await next.focus();
    await next.press('Enter');
    await expectPage(ai, 'en', 1, 32, allIds.slice(30));
    await sessionCheckbox(ai, 'selector-001').check();
    await expectSelected(ai, ['selector-001']);
    await expect(selectedRows(ai)).toContainText(sharedTitle);
    await nav().getByRole('button', { name: english.prev, exact: true }).click();
    await expectPage(ai, 'en', 0, 32, allIds.slice(0, 30));
    await expectSelected(ai, ['selector-001']);
    await assertReadOnlyNavigation();
  });

  await test.step('title search resets the page while four selections survive hidden results and remain removable', async () => {
    await nav().getByRole('button', { name: english.next, exact: true }).click();
    await expectPage(ai, 'en', 1, 32, allIds.slice(30));
    await query().fill('FOCUS TARGET');
    await expectPage(ai, 'en', 0, 1, ['selector-000']);
    await query().fill('ＦＯＣＵＳ ｔａｒｇｅｔ');
    await expectPage(ai, 'en', 0, 1, ['selector-000']);
    await expectSelected(ai, ['selector-001']);
    await sessionCheckbox(ai, 'selector-000').check();
    await query().fill(sourceMarker('selector-031'));
    await expectPage(ai, 'en', 0, 0, []);
    await expect(ai.getByText(english.memoryAINoSessionMatches, { exact: true })).toBeVisible();
    await query().press('Escape');
    await expect(query()).toHaveValue('');
    await expect(query()).toBeFocused();
    await expectPage(ai, 'en', 0, 32, allIds.slice(0, 30));
    await expectSelected(ai, ['selector-001', 'selector-000']);
    await removeSelected(ai, 'selector-001');
    await expectSelected(ai, ['selector-000']);
    await query().fill('');
    await expectPage(ai, 'en', 0, 32, allIds.slice(0, 30));
    for (const id of ['selector-031', 'selector-030', 'selector-029']) await sessionCheckbox(ai, id).check();
    await expectSelected(ai, ['selector-000', 'selector-031', 'selector-030', 'selector-029']);
    await expect(sessionCheckbox(ai, 'selector-028')).toBeDisabled();
    await expect(sessionCheckbox(ai, 'selector-031')).toBeEnabled();
    await expect(sessionCheckbox(ai, 'selector-031')).toBeChecked();
    await removeSelected(ai, 'selector-000');
    await expect(sessionCheckbox(ai, 'selector-028')).toBeEnabled();
    await sessionCheckbox(ai, 'selector-028').check();
    await nav().getByRole('button', { name: english.next, exact: true }).click();
    await expectPage(ai, 'en', 1, 32, allIds.slice(30));
    await expect(sessionCheckbox(ai, 'selector-001')).toBeDisabled();
    await removeSelected(ai, 'selector-031');
    await expect(sessionCheckbox(ai, 'selector-001')).toBeEnabled();
    await sessionCheckbox(ai, 'selector-001').check();
    await expectSelected(ai, ['selector-030', 'selector-029', 'selector-028', 'selector-001']);
    await assertReadOnlyNavigation();
  });

  await test.step('five languages preserve source selections and keyboard navigation without narrow-screen overflow', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const selected = ['selector-030', 'selector-029', 'selector-028', 'selector-001'];
    for (const locale of SUPPORTED_LANGUAGES) {
      const t = dictionary(locale.code);
      await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
      await expectPage(ai, locale.code, 1, 32, allIds.slice(30));
      await expectSelected(ai, selected, locale.code);
      const localizedNav = ai.getByRole('navigation', { name: t.memoryAISessionPagination, exact: true });
      const previous = localizedNav.getByRole('button', { name: t.prev, exact: true });
      await previous.focus();
      await previous.press('Enter');
      await expectPage(ai, locale.code, 0, 32, allIds.slice(0, 30));
      const next = localizedNav.getByRole('button', { name: t.next, exact: true });
      await next.focus();
      await next.press('Enter');
      await expectPage(ai, locale.code, 1, 32, allIds.slice(30));
      const selectedCheckbox = sessionCheckbox(ai, 'selector-001', locale.code);
      await selectedCheckbox.focus();
      await selectedCheckbox.press('Space');
      await expect(selectedCheckbox).not.toBeChecked();
      await selectedCheckbox.press('Space');
      await expect(selectedCheckbox).toBeChecked();
      await expectSelected(ai, selected, locale.code);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const component of [localizedNav, ai,
        ai.getByRole('list', { name: t.memoryAISelectedSessions, exact: true })]) {
        expect(await component.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      }
    }
    await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await assertReadOnlyNavigation();
  });

  await test.step('changing project clears source query, page, selection, synthetic key and an unsaved fact draft', async () => {
    await query().fill('SHARED');
    const sameTitleIds = allIds.filter(id => id !== 'selector-000');
    await expectPage(ai, 'en', 0, 31, sameTitleIds.slice(0, 30));
    await nav().getByRole('button', { name: english.next, exact: true }).click();
    await expectPage(ai, 'en', 1, 31, ['selector-001']);
    await setSyntheticKey(ai.getByLabel(english.memoryAIKey, { exact: true }));
    await expect(ai.getByRole('button', { name: english.memoryAIAnalyze, exact: true })).toBeEnabled();
    await dialog.getByRole('button', { name: english.projectMemoryAdd, exact: true }).click();
    const draft = dialog.locator('.memory-form');
    await draft.locator('input').first().fill('Unsaved synthetic selector draft');
    await draft.locator('textarea').first().fill('This UI draft must not cross projects.');
    await otherProject.click();
    await expect(otherProject).toHaveClass(/active/);
    await expect(draft).toHaveCount(0);
    await ai.locator('summary').click();
    await expect(ai.getByLabel(english.memoryAIEnable, { exact: true })).not.toBeChecked();
    await ai.getByLabel(english.memoryAIEnable, { exact: true }).check();
    await expect(query()).toHaveValue('');
    await expectSelected(ai, []);
    expect(await ai.getByLabel(english.memoryAIKey, { exact: true })
      .evaluate(element => (element as HTMLInputElement).value.length)).toBe(0);
    await expectPage(ai, 'en', 0, 0, []);
    await expect(ai.getByText(english.projectNoSessions, { exact: true })).toBeVisible();
    await project.click();
    await expect(project).toHaveClass(/active/);
    await expect(draft).toHaveCount(0);
    await ai.locator('summary').click();
    await expect(ai.getByLabel(english.memoryAIEnable, { exact: true })).not.toBeChecked();
    await ai.getByLabel(english.memoryAIEnable, { exact: true }).check();
    await expect(query()).toHaveValue('');
    await expectPage(ai, 'en', 0, 32, allIds.slice(0, 30));
    await expectSelected(ai, []);
    expect(await ai.getByLabel(english.memoryAIKey, { exact: true })
      .evaluate(element => (element as HTMLInputElement).value.length)).toBe(0);
    await expect(ai.getByRole('button', { name: english.memoryAIAnalyze, exact: true })).toBeDisabled();
    await assertReadOnlyNavigation();
  });

  await test.step('an explicit simulated-provider submit sends only selected sources and saves an unconfirmed proposal', async () => {
    const selected = ['selector-031', 'selector-001'];
    await sessionCheckbox(ai, selected[0]!).check();
    await nav().getByRole('button', { name: english.next, exact: true }).click();
    await expectPage(ai, 'en', 1, 32, allIds.slice(30));
    await sessionCheckbox(ai, selected[1]!).check();
    await expectSelected(ai, selected);
    await ai.getByLabel(english.memoryAIEndpoint, { exact: true }).fill(providerEndpoint);
    await ai.getByLabel(english.memoryAIModel, { exact: true }).fill('synthetic-selector-model');
    const expectedAuthorizationHash = await setSyntheticKey(ai.getByLabel(english.memoryAIKey, { exact: true }));
    await assertReadOnlyNavigation();

    await page.evaluate(sessionKey => {
      const state = window as SelectorObservationWindow;
      state.__failNextAISourceRead = true;
      state.__aiSourceListReadCount = 0;
      const originalGet = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args: Parameters<typeof originalGet>) {
        if (state.__failNextAISourceRead && this.name === 'sessions' && this.transaction.mode === 'readonly'
          && args[0] === sessionKey) {
          state.__failNextAISourceRead = false;
          throw new DOMException('Synthetic selected AI source read failure.', 'UnknownError');
        }
        return originalGet.apply(this, args);
      };
      const originalOpenCursor = IDBIndex.prototype.openCursor;
      IDBIndex.prototype.openCursor = function (...args: Parameters<typeof originalOpenCursor>) {
        if (this.name === 'projectUpdatedAt' && this.objectStore.name === 'sessions'
          && this.objectStore.transaction.mode === 'readonly') state.__aiSourceListReadCount!++;
        return originalOpenCursor.apply(this, args);
      };
    }, `synthetic-ai-selector\0${selected[0]}`);

    let stubRequests = 0;
    let stubReady = false;
    let routeFailed = false;
    let capturedIds: string[] = [];
    let selectedContentOnly = false;
    let syntheticKeyInBody = true;
    let authorizationHash = '';
    let correctModel = false;
    let releaseProvider!: () => void;
    const providerGate = new Promise<void>(resolve => { releaseProvider = resolve; });
    await page.route(providerEndpoint, async route => {
      stubRequests++;
      let response: unknown = {};
      try {
        const request = route.request();
        authorizationHash = sha256(request.headers().authorization ?? '');
        const body = request.postDataJSON() as { model: string; messages: { content: string }[] };
        correctModel = request.method() === 'POST' && body.model === 'synthetic-selector-model';
        const prompt = body.messages.at(-1)!.content;
        const envelope = JSON.parse(prompt.slice(prompt.lastIndexOf('\n') + 1)) as {
          evidenceMessages: { sessionId: string; version: number; messageId: string; content: string }[];
        };
        capturedIds = envelope.evidenceMessages.map(source => source.sessionId);
        selectedContentOnly = envelope.evidenceMessages.every(source => selected.includes(source.sessionId)
          && source.content === sourceMarker(source.sessionId))
          && allIds.filter(id => !selected.includes(id)).every(id => !prompt.includes(sourceMarker(id)));
        syntheticKeyInBody = JSON.stringify(body).includes(syntheticKeyPrefix);
        const source = envelope.evidenceMessages[0]!;
        response = { choices: [{ message: { content: JSON.stringify({ facts: [{
          category: 'constraint', topic: 'Synthetic selector provider',
          statement: 'Only deliberately selected saved evidence is submitted by this synthetic test.',
          status: 'confirmed', evidence: [{ sessionId: source.sessionId, version: source.version,
            messageId: source.messageId, quote: sourceMarker(source.sessionId) }],
        }] }) } }] };
      } catch { routeFailed = true; }
      stubReady = true;
      await providerGate;
      await route.fulfill({ status: routeFailed ? 500 : 200, json: response });
    });
    try {
      await ai.getByRole('button', { name: english.memoryAIAnalyze, exact: true }).click();
      await expect(ai.getByText(english.memoryAISourceReadFailed, { exact: true })).toBeVisible();
      expect(stubRequests).toBe(0);
      expect(observedRequests).toEqual([]);
      const sourceListReadsBeforeRetry = await page.evaluate(() =>
        (window as SelectorObservationWindow).__aiSourceListReadCount ?? 0);
      const readRetry = ai.getByRole('button', { name: english.projectSessionRetry, exact: true });
      await readRetry.click();
      await expect(ai.getByText(english.memoryAISourceReadFailed, { exact: true })).toHaveCount(0);
      await expect.poll(() => page.evaluate(() =>
        (window as SelectorObservationWindow).__aiSourceListReadCount ?? 0)).toBeGreaterThan(sourceListReadsBeforeRetry);
      await expectPage(ai, 'en', 1, 32, allIds.slice(30));
      await expectSelected(ai, selected);
      await expect(ai.getByRole('button', { name: english.memoryAIAnalyze, exact: true })).toBeEnabled();
      expect(stubRequests).toBe(0);
      expect(observedRequests).toEqual([]);

      // A source-list retry never resubmits evidence; analysis needs a separate user action.
      await ai.getByRole('button', { name: english.memoryAIAnalyze, exact: true }).click();
      await expect.poll(() => stubReady).toBe(true);
      expect(stubRequests).toBe(1);
      expect(routeFailed).toBe(false);
      expect(correctModel).toBe(true);
      expect(authorizationHash).toBe(expectedAuthorizationHash);
      expect(capturedIds.sort()).toEqual([...selected].sort());
      expect(selectedContentOnly).toBe(true);
      expect(syntheticKeyInBody).toBe(false);
      await expect(query()).toBeDisabled();
      for (const button of await nav().getByRole('button').all()) await expect(button).toBeDisabled();
      for (const checkbox of await sessionRows(ai).getByRole('checkbox').all()) await expect(checkbox).toBeDisabled();
      for (const button of await selectedRows(ai).getByRole('button').all()) await expect(button).toBeDisabled();
      expect(await writeCounts(page)).toEqual(zeroWrites);
      expect(await databaseFingerprint(page)).toEqual(beforeNavigation);
    } finally { releaseProvider(); }

    const proposal = dialog.locator('.memory-fact.proposed');
    await expect(proposal).toHaveCount(1);
    await expect(proposal).toContainText(english.memoryStatusProposed);
    await expect(dialog.locator('.memory-fact.confirmed')).toHaveCount(0);
    await expect(query()).toBeEnabled();
    const saved = await page.evaluate(async () => {
      const opening = indexedDB.open('threadpack-project-library');
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      try {
        const request = database.transaction('memory', 'readonly').objectStore('memory').getAll();
        const records = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
          request.onerror = () => reject(request.error);
        });
        return records.map(record => ({ origin: record.origin, status: record.status,
          hasConfirmationEvent: Boolean(record.confirmationEventId),
          statusHistory: (record.statusHistory as { status: string }[]).map(event => event.status),
        }));
      } finally { database.close(); }
    });
    expect(saved).toEqual([{ origin: 'ai', status: 'proposed', hasConfirmationEvent: false, statusHistory: ['proposed'] }]);
    const afterSubmit = await databaseFingerprint(page);
    expect(afterSubmit.stores.sessions).toEqual(beforeNavigation.stores.sessions);
    expect(afterSubmit.stores.revisions).toEqual(beforeNavigation.stores.revisions);
    expect(afterSubmit.containsSyntheticKey).toBe(false);
    expect(await storageContainsSyntheticKey(page)).toBe(false);
    expect(observedRequests).toEqual([{ method: 'POST', simulatedProvider: true }]);
    expect(blockedExternalRequests).toBe(0);
  });

  await test.step('Markdown download rejects generated context after a cited session advances', async () => {
    const context = dialog.locator('.memory-context-builder');
    const output = context.locator('.memory-context-output');
    const generate = context.getByRole('button', { name: english.memoryContextGenerate, exact: true });
    await generate.click();
    await expect(output).toBeVisible();
    expect(await output.inputValue()).toContain(sourceMarker('selector-031'));

    await advanceSessionVersion(page, 'selector-031', 'Synthetic source changed before download');
    await observeContextDownloads(page);
    await context.getByRole('button', { name: english.memoryContextDownload, exact: true }).click();
    await expect(context.getByRole('alert').filter({ hasText: english.memoryContextFailed })).toBeVisible();
    await expect(output).toHaveCount(0);
    expect(await page.evaluate(() => (window as ContextDownloadObservationWindow).__contextDownloadClicks)).toBe(0);
  });
});
