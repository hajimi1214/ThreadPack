import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function openProjectLibrary(page: Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

function legacyBackup(): string {
  const now = 1_700_000_000_000;
  const content = JSON.stringify({ id: 'pause-message', role: 'user', content: 'Pause-safe restore evidence.' }) + '\n';
  const fingerprint = createHash('sha256').update(content).digest('hex');
  return [
    {
      type: 'threadpack_project', version: 1, projectId: 'pause-source', createdAt: now,
      project: { name: 'Pause restore source', summary: 'Synthetic pause source.', importantNotes: '', createdAt: now, updatedAt: now },
      sessionCount: 1, revisionCount: 1,
    },
    { type: 'session', data: { id: 'pause-session', sessionKey: 'source:generic:pause', title: 'Pause history', sourceName: 'pause.json', platform: 'generic', sourceId: 'pause-source', format: 'Messages JSON export', messageCount: 1, fingerprint, currentVersion: 1, createdAt: now, updatedAt: now } },
    { type: 'revision', data: { sessionId: 'pause-session', version: 1, fingerprint, content, title: 'Pause history', platform: 'generic', sourceId: 'pause-source', format: 'Messages JSON export', messageCount: 1, sourceName: 'pause.json', createdAt: now } },
  ].map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function selectBackup(page: Page, dialog: ReturnType<Page['getByRole']>, contents: string) {
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'pausable-restore.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(contents) });
  const review = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(review.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await review.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
}

async function readRestoreStage(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('threadpack-project-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['projects'], 'readonly');
      const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const read = transaction.objectStore('projects').getAll();
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      return rows.find(row => typeof row.restoringSince === 'number');
    } finally { db.close(); }
  });
}

test('pause and resume restore keeps the verified checkpoint and publishes once', async ({ page }) => {
  test.setTimeout(120_000);
  const contents = legacyBackup();
  await page.addInitScript(() => {
    const testWindow = window as Window & { __pauseRestoreEntered?: boolean };
    const originalStream = Blob.prototype.stream;
    let selectedStreamCount = 0;
    Blob.prototype.stream = function () {
      if (!(this instanceof File) || this.name !== 'pausable-restore.jsonl') return originalStream.call(this);
      selectedStreamCount++;
      if (selectedStreamCount !== 2) return originalStream.call(this);
      const source = this;
      let lines: string[] = [];
      let index = 0;
      const loaded = source.text().then(text => { lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []; });
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          await loaded;
          if (index === 2) {
            testWindow.__pauseRestoreEntered = true;
            await new Promise<void>(resolve => setTimeout(resolve, 1_000));
          }
          if (index >= lines.length) { controller.close(); return; }
          controller.enqueue(new TextEncoder().encode(lines[index++]!));
        },
      });
    };
  });

  await page.goto('/');
  const dialog = await openProjectLibrary(page);
  await selectBackup(page, dialog, contents);
  await expect.poll(() => page.evaluate(() => (window as Window & { __pauseRestoreEntered?: boolean }).__pauseRestoreEntered === true)).toBe(true);
  await dialog.getByRole('button', { name: 'Pause restore', exact: true }).click();
  await expect(dialog.getByText('Restore paused. Keep the original file.', { exact: false })).toBeVisible({ timeout: 15_000 });
  const stage = await readRestoreStage(page);
  expect(stage?.restoreCheckpointRecordCount).toBe(2);
  expect(stage?.restoringSince).toEqual(expect.any(Number));

  await dialog.getByRole('button', { name: 'Resume restore', exact: true }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'The interrupted restore resumed and completed.' })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await expect.poll(() => readRestoreStage(page)).toBeUndefined();
});
