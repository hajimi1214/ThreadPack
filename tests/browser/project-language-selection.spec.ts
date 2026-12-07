import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';

test.use({ serviceWorkers: 'block' });

const sourceProjectId = 'synthetic-language-selection-project';
const projectName = 'Language selection project A';
const otherProjectName = 'Language selection project B';
const sessionId = 'language-history';
const sessionTitle = 'Conversation kept selected across languages';
const fixtureTime = Date.UTC(2026, 0, 4, 12);

interface LanguageReadWindow extends Window {
  __languageProjectReadsHeld?: number;
  __languageProjectTransactionsCompleted?: number;
  __languageProjectReadsDelivered?: number;
  __releaseLanguageProjectReads?: () => void;
}

function languageBackup(): string {
  const contents = ['Original synthetic history.', 'Current synthetic history.'].map(content =>
    `${JSON.stringify({ id: 'language-message', role: 'user', content })}\n`);
  const fingerprint = (content: string) => createHash('sha256').update(content).digest('hex');
  const records = [
    { type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
      project: { name: projectName, summary: 'Synthetic language-selection fixture.', importantNotes: '',
        createdAt: fixtureTime, updatedAt: fixtureTime + 2 }, sessionCount: 1, revisionCount: 2, factCount: 0,
      updateCount: 0, claimCount: 0, trustStateCount: 0, trustEventCount: 0 },
    { type: 'session', data: { id: sessionId, sessionKey: `source:generic:${sessionId}`, title: sessionTitle,
      sourceName: 'language-history.jsonl', platform: 'generic', sourceId: sessionId,
      format: 'Messages JSON export', messageCount: 1, fingerprint: fingerprint(contents[1]!),
      currentVersion: 2, createdAt: fixtureTime, updatedAt: fixtureTime + 2 } },
    ...contents.map((content, index) => ({ type: 'revision', data: { sessionId, version: index + 1,
      content, fingerprint: fingerprint(content), title: sessionTitle, sourceName: 'language-history.jsonl',
      platform: 'generic', sourceId: sessionId, format: 'Messages JSON export', messageCount: 1,
      createdAt: fixtureTime + index + 1 } })),
  ];
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function readStoredState(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const stores = ['projects', 'sessions', 'revisions', 'memory', 'projectTrust', 'trustEvents', 'deviceKeys', 'trustAnchors'];
      const transaction = database.transaction(stores, 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const rows = await Promise.all(stores.map(async name => {
        const operation = transaction.objectStore(name).getAll();
        const result = await new Promise<unknown[]>((resolve, reject) => {
          operation.onsuccess = () => resolve(operation.result);
          operation.onerror = () => reject(operation.error);
        });
        return [name, result] as const;
      }));
      await done;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  });
}

async function holdProjectReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const testWindow = window as LanguageReadWindow;
    const originalGetAll = IDBObjectStore.prototype.getAll;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    testWindow.__languageProjectReadsHeld = 0;
    testWindow.__languageProjectTransactionsCompleted = 0;
    testWindow.__languageProjectReadsDelivered = 0;
    testWindow.__releaseLanguageProjectReads = () => {
      IDBObjectStore.prototype.getAll = originalGetAll;
      release();
    };
    IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
      const request = originalGetAll.apply(this, args);
      if (this.name === 'projects' && this.transaction.mode === 'readonly') {
        this.transaction.addEventListener('complete', () => {
          ++testWindow.__languageProjectTransactionsCompleted!;
        }, { once: true });
        // Delay only delivery of genuine read results, after the real transaction completes.
        Object.defineProperty(request, 'onsuccess', { configurable: true,
          set(listener: ((this: IDBRequest, event: Event) => unknown) | null) {
            if (!listener) return;
            request.addEventListener('success', event => {
              ++testWindow.__languageProjectReadsHeld!;
              void gate.then(() => {
                listener.call(request, event);
                ++testWindow.__languageProjectReadsDelivered!;
              });
            }, { once: true });
          } });
      }
      return request;
    };
  });
}

test('language changes preserve the selected project, history and pending restore without overriding a newer selection', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-language-selection.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(languageBackup()) });
  const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const project = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(project).toBeVisible({ timeout: 30_000 });
  const projectId = await project.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveClass(/active/);
  await project.click();
  const savedSession = dialog.locator(`.project-session-item[data-session-id="${sessionId}"]`);
  await expect(savedSession).toBeVisible();
  await savedSession.getByRole('button', { name: 'Version history', exact: true }).click();
  const history = dialog.locator('.project-history');
  await expect(history).toHaveAttribute('data-session-id', sessionId);
  const versionOne = history.locator('.project-history-item[data-revision-version="1"]');
  const confirmation = dialog.locator('.project-revision-restore-confirmation');
  await versionOne.getByRole('button', { name: 'Restore', exact: true }).click();
  const before = await readStoredState(page);

  for (const locale of SUPPORTED_LANGUAGES) {
    const t = dictionary(locale.code);
    await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
    await expect(dialog.locator('.project-list-item.active')).toHaveAttribute('data-project-id', projectId!);
    await expect(history).toHaveAttribute('data-session-id', sessionId);
    await expect(confirmation.locator('strong')).toHaveText(sessionTitle);
    await expect(confirmation).toContainText(t.projectRevisionRestoreQuestion.replace('{version}', '1'));
    expect(await readStoredState(page)).toEqual(before);
  }
  await confirmation.getByRole('button', { name: dictionary('es').cancel, exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  expect(await readStoredState(page)).toEqual(before);

  // A locale-triggered read must use the selection current when it settles, not
  // the selection captured when that read began.
  await otherProject.click();
  await expect(history).toHaveCount(0);
  await holdProjectReads(page);
  try {
    await page.getByLabel('Language / 语言', { exact: true }).selectOption('zh');
    await expect.poll(() => page.evaluate(() => {
      const state = window as LanguageReadWindow;
      return (state.__languageProjectReadsHeld ?? 0) >= 2 && (state.__languageProjectTransactionsCompleted ?? 0) >= 2;
    })).toBe(true);
    await project.click();
    await expect(dialog.locator('.project-list-item.active')).toHaveAttribute('data-project-id', projectId!);
  } finally {
    await page.evaluate(async () => {
      (window as LanguageReadWindow).__releaseLanguageProjectReads?.();
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
  }
  await expect.poll(() => page.evaluate(() => (window as LanguageReadWindow).__languageProjectReadsDelivered ?? 0)).toBeGreaterThanOrEqual(2);
  await expect(dialog.locator('.project-list-item.active')).toHaveAttribute('data-project-id', projectId!);
  await savedSession.getByRole('button', { name: dictionary('zh').projectHistory, exact: true }).click();
  await expect(history).toHaveAttribute('data-session-id', sessionId);
  await versionOne.getByRole('button', { name: dictionary('zh').projectRestoreRevision, exact: true }).click();
  await expect(confirmation).toBeVisible();
  await otherProject.click();
  await expect(confirmation).toHaveCount(0);
  await expect(history).toHaveCount(0);
  await expect(dialog.locator('.project-session-item')).toHaveCount(0);
  expect(await readStoredState(page)).toEqual(before);
});
