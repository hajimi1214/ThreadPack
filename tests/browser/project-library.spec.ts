import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setupLocalProjectTrust } from './helpers/project-trust';
import { managedProbeBaselineKey, managedTaskFingerprintKey } from '../../src/projects/mcp-setup-paths';

async function importConversation(page: Page, name: string, content: string) {
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      id: 'stable-project-session', title: 'Durable project history',
      messages: [{ id: 'source-user', role: 'user', content }],
    })),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
}

async function openProjects(page: Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

async function expectReadableContrast(locator: Locator) {
  const ratio = await locator.evaluate(element => {
    const parse = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const luminance = (color: string) => parse(color).map(channel => channel / 255)
      .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
    let background: Element | null = element;
    while (background) {
      const value = getComputedStyle(background).backgroundColor;
      if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') break;
      background = background.parentElement;
    }
    const foregroundLuminance = luminance(getComputedStyle(element).color);
    const backgroundLuminance = background ? luminance(getComputedStyle(background).backgroundColor) : 1;
    return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05)
      / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
  });
  expect(ratio, `Expected readable contrast, got ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
}

async function importBackup(page: Page, dialog: Locator, name: string, contents: Buffer) {
  const importButton = dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true });
  await expect(importButton).toBeEnabled();
  const chooser = page.waitForEvent('filechooser');
  await importButton.click();
  await (await chooser).setFiles({ name, mimeType: 'application/x-ndjson', buffer: contents });
  const preview = dialog.getByRole('region', { name: 'Review backup before restoring' });
  const restoreButton = preview.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restoreButton).toBeEnabled();
  await restoreButton.click();
}

test('backup recovery waits for confirmation and cancel leaves the project list unchanged', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Recovery source');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await download).path();
  expect(backupPath).toBeTruthy();
  const contents = await readFile(backupPath!, 'utf8');

  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'renamed-export.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(contents) });
  const recovery = dialog.getByRole('region', { name: 'Review backup before restoring' });
  await expect(recovery).toContainText('renamed-export.jsonl');
  await expect(recovery.locator('dl')).toContainText('Project in backup');
  await expect(recovery.locator('dl')).toContainText('Recovery source');
  await expect(recovery).toContainText('Existing project data will not be replaced.');
  await expect(recovery.locator('.project-backup-preflight')).toContainText('Version 9');
  await expect(recovery.locator('.project-backup-preflight')).toContainText('manifest matches the scanned records');
  await expect(recovery.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);

  await recovery.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(recovery).toHaveCount(0);
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);

  await importBackup(page, dialog, 'recovery-source.jsonl', Buffer.from(contents));
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
  await expect(dialog.locator('.project-list-item').last()).toContainText('Recovery source');
});

test('backup quota recovery opens browser storage diagnostics without replacing existing projects', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Quota recovery existing project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);

  await page.evaluate(() => {
    const prototype = IDBObjectStore.prototype;
    const originalAdd = prototype.add;
    let failNextProjectWrite = true;
    prototype.add = function (...args: Parameters<typeof originalAdd>) {
      if (failNextProjectWrite && this.name === 'projects') {
        failNextProjectWrite = false;
        prototype.add = originalAdd;
        throw new DOMException('Synthetic restore quota exhaustion.', 'QuotaExceededError');
      }
      return Reflect.apply(originalAdd, this, args) as IDBRequest<IDBValidKey>;
    };
  });
  const contents = Buffer.from(JSON.stringify({
    type: 'threadpack_project', version: 1, createdAt: 1,
    project: { name: 'Quota restore source', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
    sessionCount: 0, revisionCount: 0,
  }) + '\n');
  await importBackup(page, dialog, 'quota-restore-source.jsonl', contents);

  const alert = dialog.getByRole('alert');
  await expect(alert).toContainText('Local browser storage ran out of space');
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  const diagnosticsButton = alert.getByRole('button', { name: 'Check browser storage usage', exact: true });
  await diagnosticsButton.click();
  await expect(dialog.getByRole('heading', { name: 'System diagnostics', exact: true })).toBeFocused();
  await expect(dialog.locator('.project-diagnostics-result')).toBeVisible();
});

test('backup restore pause survives reload and offers validated continuation', async ({ page }) => {
  await page.addInitScript(() => {
    const testWindow = window as Window & { __restorePauseReached?: boolean };
    const originalStream = Blob.prototype.stream;
    let matchingStreams = 0;
    Blob.prototype.stream = function () {
      if (!(this instanceof File) || this.name !== 'pausable-source.jsonl') return originalStream.call(this);
      matchingStreams++;
      if (matchingStreams !== 2 || sessionStorage.getItem('threadpack-restore-paused') === 'true') return originalStream.call(this);
      const header = new TextEncoder().encode(JSON.stringify({
        type: 'threadpack_project', version: 1, createdAt: 1,
        project: { name: 'Paused source', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
        sessionCount: 0, revisionCount: 0,
      }) + '\n');
      let emitted = false;
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (!emitted) {
            emitted = true;
            controller.enqueue(header);
            return;
          }
          testWindow.__restorePauseReached = true;
          sessionStorage.setItem('threadpack-restore-paused', 'true');
          await new Promise<void>(() => {});
        },
      });
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Existing project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);

  const header = {
    type: 'threadpack_project', version: 1, createdAt: 1,
    project: { name: 'Paused source', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
    sessionCount: 0, revisionCount: 0,
  };
  const contents = Buffer.from(JSON.stringify(header) + '\n');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'pausable-source.jsonl', mimeType: 'application/x-ndjson', buffer: contents });
  const preview = dialog.getByRole('region', { name: 'Review backup before restoring' });
  const restoreButton = preview.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restoreButton).toBeEnabled();
  await restoreButton.click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __restorePauseReached?: boolean }).__restorePauseReached === true)).toBe(true);
  await preview.getByRole('button', { name: 'Pause restore', exact: true }).click();
  await expect(preview.locator('.project-backup-restore-paused')).toContainText('Restore paused. Verified progress is saved');
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);

  await page.reload();
  const resumedDialog = await openProjects(page);
  await expect(resumedDialog.locator('.project-backup-restore-paused')).toContainText('A saved restore checkpoint is available');
  const recovery = resumedDialog.getByRole('region', { name: 'Interrupted backup restores', exact: true });
  const checkpoint = recovery.locator('li').filter({ hasText: 'Paused source' });
  await expect(checkpoint).toContainText('Validated records saved so far: 1.');
  const resumedChooser = page.waitForEvent('filechooser');
  await checkpoint.getByRole('button', { name: 'Select original backup to continue', exact: true }).click();
  await (await resumedChooser).setFiles({ name: 'pausable-source.jsonl', mimeType: 'application/x-ndjson', buffer: contents });
  const resumedPreview = resumedDialog.getByRole('region', { name: 'Review backup before restoring' });
  const resumeButton = resumedPreview.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(resumeButton).toBeEnabled();
  await resumeButton.click();
  await expect(resumedDialog.locator('.project-list-item')).toHaveCount(2);
  await expect(page.locator('.toast')).toContainText('Interrupted restore resumed and completed.');
});

test('a checkpoint rejects a different backup without deleting its staging', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = Date.now();
    const transaction = db.transaction('projects', 'readwrite');
    transaction.objectStore('projects').put({
      id: 'wrong-backup-checkpoint', name: 'Bound checkpoint', summary: '', importantNotes: '',
      createdAt: now - 10_000, updatedAt: now - 1_000, restoringSince: now - 5_000,
      restoreLeaseToken: 'test-restore-lease', restoreLeaseUntil: now - 1_000,
      restoreSourceChainHash: 'a'.repeat(64), restoreCheckpointRecordCount: 3,
      restoreCheckpointChainHash: 'b'.repeat(64),
      restoreCheckpointRecordCounts: { session: 2, revision: 1, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 },
      restoreResumeUntil: now + 60_000,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  dialog = await openProjects(page);

  const recovery = dialog.getByRole('region', { name: 'Interrupted backup restores', exact: true });
  const checkpoint = recovery.locator('li').filter({ hasText: 'Bound checkpoint' });
  const chooserEvent = page.waitForEvent('filechooser');
  await checkpoint.getByRole('button', { name: 'Select original backup to continue', exact: true }).click();
  const chooser = await chooserEvent;
  const createdAt = 1_700_000_000_000;
  const differentBackup = Buffer.from(JSON.stringify({ type: 'threadpack_project', version: 1, createdAt,
    project: { name: 'Different backup', summary: '', importantNotes: '', createdAt, updatedAt: createdAt },
    sessionCount: 0, revisionCount: 0 }) + '\n');
  await chooser.setFiles({ name: 'different-backup.jsonl', mimeType: 'application/json', buffer: differentBackup });
  const selectedBackup = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(selectedBackup.getByRole('alert')).toContainText('does not match the selected interrupted restore');
  await expect(selectedBackup.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeDisabled();
  await expect(checkpoint).toBeVisible();
  await selectedBackup.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(checkpoint).toBeVisible();
  const checkpointStillExists = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('projects', 'readonly');
    const project = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
      const request = transaction.objectStore('projects').get('wrong-backup-checkpoint');
      request.onsuccess = () => resolve(request.result as Record<string, unknown> | undefined);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return !!project?.restoringSince;
  });
  expect(checkpointStillExists).toBe(true);
});

test('project library metadata and guidance meet readable text contrast', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const dialog = await openProjects(page);
  await expectReadableContrast(dialog.locator('.project-first-setup > p'));
  await dialog.getByLabel('Project name', { exact: true }).fill('Accessible project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expectReadableContrast(dialog.locator('.project-empty-state .project-empty'));
  await expectReadableContrast(dialog.locator('.project-empty-next-step'));
  await expectReadableContrast(dialog.locator('.project-library-footnote').first());
  await expectReadableContrast(dialog.locator('.project-backup-warning'));
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await importConversation(page, 'contrast-session.json', 'Contrast review history.');
  const library = await openProjects(page);
  const projectList = library.locator('.project-list');
  const originalProject = projectList.locator('.project-list-item').first();
  const originalProjectId = await originalProject.getAttribute('data-project-id');
  expect(originalProjectId).toBeTruthy();
  await expectReadableContrast(originalProject.locator('small'));
  await expectReadableContrast(library.locator('.project-detail-heading small'));
  await library.getByRole('button', { name: /Save current conversation/ }).click();
  const session = library.locator('.project-session-item').first();
  await expect(session).toBeVisible();
  await expectReadableContrast(session.locator('.project-session-copy small').first());
  await session.getByRole('button', { name: 'Version history', exact: true }).click();
  await expectReadableContrast(library.locator('.project-history-item span').first());

  await library.locator('.project-create-row input').fill('Second project');
  await library.locator('.project-create-row').getByRole('button', { name: 'Create project', exact: true }).click();
  await projectList.locator(`.project-list-item[data-project-id="${originalProjectId}"]`).click();
  await library.getByRole('button', { name: 'Archive project', exact: true }).click();
  await expectReadableContrast(library.locator('.project-archived-list h3'));
  await expectReadableContrast(library.locator('.project-archived-heading small'));
  await expectReadableContrast(library.locator('.project-archived-item strong'));
  await expectReadableContrast(library.locator('.project-archived-item small'));
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    dialog: document.querySelector<HTMLElement>('.project-dialog')!.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.dialog).toBeLessThanOrEqual(dimensions.viewport);
});

test('correcting a user-authored fact keeps an evidence source usable without project history', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Standalone memory correction');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  let form = dialog.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('constraint');
  await form.locator('input').nth(0).fill('Network boundary');
  await form.locator('textarea').nth(0).fill('The service stays on the private network.');
  await form.locator('select').nth(1).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();

  const original = dialog.locator('.memory-fact.needs-review').filter({ hasText: 'The service stays on the private network.' });
  await expect(original).toBeVisible();
  await original.getByRole('button', { name: 'Correct or replace', exact: true }).click();
  form = dialog.locator('.memory-form');
  await expect(form.locator('select').nth(1)).toHaveValue('user');
  await form.locator('textarea').nth(0).fill('The service stays on the isolated private network.');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.locator('.memory-fact.needs-review')).toHaveCount(2);
  await expect(dialog.getByText('The service stays on the isolated private network.', { exact: true })).toHaveCount(2);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('updating a reviewable task keeps its fact ID and one pending record', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Task update review');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const memory = dialog.locator('.project-memory');
  await expect(memory).toBeVisible();
  await memory.getByRole('button', { name: 'Add fact', exact: true }).click();
  let form = memory.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('task');
  await form.locator('input').nth(0).fill('Prepare release handoff');
  await form.locator('textarea').nth(0).fill('Verify the release bundle before handoff.');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();

  const task = memory.locator('.memory-fact.needs-review')
    .filter({ hasText: 'Verify the release bundle before handoff.' });
  await expect(task).toBeVisible();
  const taskId = await task.getAttribute('data-memory-fact-id');
  if (!taskId) throw new Error('The reviewable task should expose its fact ID.');
  await task.locator('.memory-fact-actions').getByRole('button', { name: 'Update task', exact: true }).click();
  form = memory.locator('.memory-form');
  const updatedStatement = 'Recheck the release bundle before handoff.';
  await form.locator('textarea').nth(0).fill(updatedStatement);
  await form.locator('select').nth(1).selectOption('not-started');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();

  const updatedTask = memory.locator('.memory-fact.needs-review').filter({ hasText: updatedStatement });
  await expect(updatedTask).toHaveCount(1);
  await expect(updatedTask).toHaveAttribute('data-memory-fact-id', taskId);
  await expect(memory.locator('.memory-fact[data-memory-fact-id="' + taskId + '"]')).toHaveCount(1);
  await expect(memory.locator('.memory-fact.needs-review')).toHaveCount(1);
  await expect(updatedTask.locator('.memory-task-progress')).toContainText('Not started');
  await expect(updatedTask.locator('.memory-status')).toContainText('Needs review');
  await expect(updatedTask.locator('.memory-conflict-details')).toHaveCount(0);
});

test('task claim handoff copies fresh lease state and falls back on clipboard denial', async ({ page }) => {
  await page.addInitScript(() => {
    const clipboardMock = { allowed: false, deferred: false, writes: [] as string[], resolvePending: undefined as (() => void) | undefined };
    Object.defineProperty(window, '__taskClaimClipboardMock', { configurable: true, value: clipboardMock });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (contents: string) => {
        if (!clipboardMock.allowed) {
          throw new DOMException('Clipboard access is unavailable.', 'NotAllowedError');
        }
        clipboardMock.writes.push(contents);
        if (clipboardMock.deferred) await new Promise<void>(resolve => { clipboardMock.resolvePending = resolve; });
      } },
    });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Task snapshot copy');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const memory = dialog.locator('.project-memory');
  await memory.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = memory.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('task');
  await form.locator('input').nth(0).fill('Review the candidate package');
  await form.locator('textarea').nth(0).fill('Check current setup and portable evidence before handoff.');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  const task = memory.locator('.memory-fact.needs-review').filter({ hasText: 'Check current setup and portable evidence before handoff.' });
  await expect(task).toBeVisible();
  const taskId = await task.getAttribute('data-memory-fact-id');
  const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  if (!taskId || !projectId) throw new Error('The local project/task fixture is incomplete.');
  const claimId = 'copy-fallback-' + Date.now().toString(36);
  const resultId = claimId + '-result';
  await page.evaluate(async ({ projectId, taskId, claimId, resultId }) => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const now = Date.now();
      const eventId = claimId + '-event';
      const transaction = database.transaction(['claims', 'updates'], 'readwrite');
      transaction.objectStore('claims').add({
        key: projectId + String.fromCharCode(0) + eventId, id: eventId, projectId, claimId, taskId,
        client: 'manual-copy-test', idempotencyKey: claimId + '-key', action: 'claimed', createdAt: now,
        leaseSeconds: 600, expiresAt: now + 600_000,
      });
      transaction.objectStore('updates').add({
        key: projectId + String.fromCharCode(0) + resultId, id: resultId, projectId,
        client: 'manual-copy-test', idempotencyKey: claimId + '-result-key', taskId, claimId, taskRevision: 1,
        category: 'task', taskState: 'in-progress', topic: 'Review the candidate package',
        statement: 'The portable smoke is ready for handoff.', evidenceReference: 'local test fixture',
        evidenceQuote: 'local test fixture', status: 'pending', statusHistory: [{ status: 'pending', changedAt: now }],
        auditHistory: [], createdAt: now,
      });
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('The claim fixture was not stored.'));
      });
    } finally {
      database.close();
    }
  }, { projectId, taskId, claimId, resultId });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  const reopened = await openProjects(page);
  await expect(reopened.getByText(/Snapshot files can include task statements and client labels/)).toBeVisible();
  const claim = reopened.locator('[data-project-task-claim-id="' + claimId + '"]');
  await expect(claim).toBeVisible();
  const resultCard = reopened.locator('[data-project-update-proposal-id="' + resultId + '"]');
  await expect(resultCard).toBeVisible();
  await claim.getByRole('button', { name: 'Open latest task result', exact: true }).click();
  await expect(resultCard).toBeFocused();
  const expiresAt = await page.evaluate(async ({ projectId, claimId }) => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const expiry = Date.now() - 1_000;
      const eventId = claimId + '-event';
      const transaction = database.transaction(['claims'], 'readwrite');
      const store = transaction.objectStore('claims');
      const record = store.get(projectId + String.fromCharCode(0) + eventId);
      record.onsuccess = () => {
        if (!record.result) { transaction.abort(); return; }
        record.result.createdAt = expiry - 600_000;
        record.result.expiresAt = expiry;
        store.put(record.result);
      };
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('Expired-claim fixture was not stored.'));
      });
      return expiry;
    } finally {
      database.close();
    }
  }, { projectId, claimId });
  await claim.getByRole('button', { name: 'Copy task snapshot', exact: true }).click();
  const fallback = claim.getByRole('textbox', { name: 'Copy task snapshot', exact: true });
  await expect(fallback).toHaveValue(/"warning"/);
  const copied = await fallback.inputValue();
  const packet = JSON.parse(copied) as { taskId: string; claimId: string; clientLabel: string; taskStatement: string; claimState: string; active: boolean; expiresAt: number; observedAt: number; warning: string };
  expect(packet).toMatchObject({ taskId, claimId, clientLabel: 'manual-copy-test', taskStatement: 'Check current setup and portable evidence before handoff.', claimState: 'expired', active: false });
  expect(packet.expiresAt).toBe(expiresAt);
  expect(packet.observedAt).toBeGreaterThan(expiresAt);
  expect(packet.warning).toMatch(/untrusted snapshot/i);
  expect(await fallback.evaluate(element => element === document.activeElement
    && (element as HTMLTextAreaElement).selectionStart === 0
    && (element as HTMLTextAreaElement).selectionEnd === (element as HTMLTextAreaElement).value.length)).toBe(true);
  const taskSnapshotDownloadPromise = page.waitForEvent('download');
  await claim.getByRole('button', { name: 'Download task snapshot', exact: true }).click();
  const taskSnapshotDownload = await taskSnapshotDownloadPromise;
  expect(taskSnapshotDownload.suggestedFilename()).toBe('threadpack-task-snapshot.json');
  const downloadedPacket = JSON.parse(await readFile((await taskSnapshotDownload.path())!, 'utf8')) as typeof packet;
  expect(downloadedPacket).toMatchObject({ taskId, claimId, clientLabel: 'manual-copy-test', claimState: 'expired', active: false });
  expect(downloadedPacket.observedAt).toBeGreaterThanOrEqual(packet.observedAt);
  await expect(fallback).toHaveValue(copied);
  await page.evaluate(() => {
    const clipboardMock = (window as Window & { __taskClaimClipboardMock?: { allowed: boolean; deferred: boolean; writes: string[]; resolvePending?: () => void } }).__taskClaimClipboardMock;
    if (!clipboardMock) throw new Error('Clipboard test mock was not initialized.');
    clipboardMock.allowed = true;
    clipboardMock.deferred = true;
  });
  const copyButton = claim.getByRole('button', { name: 'Copy task snapshot', exact: true });
  await copyButton.click();
  await expect(copyButton).toBeDisabled();
  await expect(fallback).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => !!(window as Window & {
    __taskClaimClipboardMock?: { resolvePending?: () => void };
  }).__taskClaimClipboardMock?.resolvePending)).toBe(true);
  await page.evaluate(() => {
    const clipboardMock = (window as Window & { __taskClaimClipboardMock?: { allowed: boolean; deferred: boolean; writes: string[]; resolvePending?: () => void } }).__taskClaimClipboardMock;
    const resolvePending = clipboardMock?.resolvePending;
    if (!resolvePending) throw new Error('Clipboard write did not remain pending.');
    clipboardMock.resolvePending = undefined;
    resolvePending();
  });
  await expect(copyButton).toBeEnabled();
  const successfulWrites = await page.evaluate(() =>
    (window as Window & { __taskClaimClipboardMock?: { allowed: boolean; deferred: boolean; writes: string[]; resolvePending?: () => void } }).__taskClaimClipboardMock?.writes ?? []);
  expect(successfulWrites).toHaveLength(1);
  const successfulPacket = JSON.parse(successfulWrites[0]!) as typeof packet;
  expect(successfulPacket).toMatchObject({ taskId, claimId, clientLabel: 'manual-copy-test', claimState: 'expired', active: false });
  expect(successfulPacket.observedAt).toBeGreaterThan(packet.observedAt);
  expect(successfulPacket.warning).toBe(packet.warning);
});

test('support diagnostics download capability results without project content or names', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('WORKBENCH_CLIPBOARD_SECRET_MARKER'); } },
    });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: undefined });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'How it works', exact: true }).click();
  const help = page.getByRole('dialog');
  await help.getByRole('button', { name: 'Share ThreadPack', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Could not copy. Try again.');
  await help.getByRole('button', { name: 'Close', exact: true }).click();

  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('LOCAL_PROJECT_SECRET_MARKER');
  await dialog.getByLabel('Current status', { exact: true }).fill('LOCAL_PROJECT_STATUS_MARKER');
  await dialog.getByLabel('Important records', { exact: true }).fill('LOCAL_PROJECT_NOTES_MARKER');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const memoryForm = dialog.locator('.memory-form');
  await memoryForm.locator('input').nth(0).fill('Support event coverage');
  await memoryForm.locator('textarea').nth(0).fill('A memory panel error emits only its fixed event code.');
  await memoryForm.getByRole('button', { name: 'Save for review', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Select a saved message as evidence.');
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const stagingWriteVerified = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const existing = await new Promise<boolean>((resolve, reject) => {
      const transaction = database.transaction('projects', 'readwrite');
      const projects = transaction.objectStore('projects');
      projects.put({ id: 'diagnostic-staging-marker', name: 'DIAGNOSTIC_STAGING_SECRET', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1, restoringSince: Date.now() });
      const request = projects.get('diagnostic-staging-marker');
      request.onsuccess = () => resolve(!!request.result);
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
    return existing;
  });
  expect(stagingWriteVerified).toBe(true);
  const stagingProjectExistsBeforeDiagnostics = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const project = await new Promise<unknown>((resolve, reject) => {
      const request = database.transaction('projects', 'readonly').objectStore('projects').get('diagnostic-staging-marker');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return !!project;
  });
  expect(stagingProjectExistsBeforeDiagnostics).toBe(true);

  const projectDetails = dialog.locator('.project-fields');
  await projectDetails.getByLabel('Project name', { exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Save project details', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Project names must contain 1 to 100 characters.');
  await projectDetails.getByLabel('Project name', { exact: true }).fill('LOCAL_PROJECT_SECRET_MARKER');
  await page.evaluate(() => {
    const error = new Error('RUNTIME_ERROR_SECRET_MARKER');
    error.stack = 'RUNTIME_STACK_SECRET_MARKER';
    window.dispatchEvent(new ErrorEvent('error', { message: error.message, error }));
    const rejection = new Event('unhandledrejection');
    Object.defineProperty(rejection, 'reason', { value: new Error('UNHANDLED_REJECTION_SECRET_MARKER') });
    window.dispatchEvent(rejection);
  });

  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  await expect(diagnostics).toContainText('1 active project');
  await expect(diagnostics).toContainText('Local project database');
  await expect(diagnostics.locator('li').filter({ hasText: 'Local project database' }).locator('[data-status="available"]')).toBeVisible();
  await expect(diagnostics.locator('li').filter({ hasText: 'Web Crypto' }).locator('[data-status="available"]')).toBeVisible();
  for (const label of ['Shared project file access', 'Update inbox file access']) {
    const capability = diagnostics.locator('li').filter({ hasText: label });
    await expect(capability.locator('[data-status="unsupported"]')).toBeVisible();
    await expectReadableContrast(capability.locator('[data-status="unsupported"]'));
  }
  const runtimeEvents = diagnostics.getByRole('region', { name: 'Recent application events', exact: true });
  await expect(runtimeEvents.getByText('workbench.operation_error', { exact: true })).toBeVisible();
  await expect(runtimeEvents.getByText('project_memory.operation_error', { exact: true })).toBeVisible();
  await expect(runtimeEvents.getByText('project_library.operation_error', { exact: true })).toBeVisible();
  await expectReadableContrast(runtimeEvents.locator('li').first());

  const backupChooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await backupChooser).setFiles({ name: 'invalid-backup.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from('not a project backup\n') });
  const failedPreflight = dialog.getByRole('region', { name: 'Review backup before restoring' });
  await expect(failedPreflight.locator('.project-backup-preflight-error')).toBeVisible();
  await expect(runtimeEvents.getByText('project_library.operation_error', { exact: true })).toHaveCount(2);
  await failedPreflight.getByRole('button', { name: 'Cancel', exact: true }).click();

  await expect(runtimeEvents.getByText('runtime.javascript_error', { exact: true })).toBeVisible();
  await expect(runtimeEvents.getByText('runtime.unhandled_rejection', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const error = new Error('LATE_RUNTIME_ERROR_SECRET_MARKER');
    window.dispatchEvent(new ErrorEvent('error', { message: error.message, error }));
  });
  await expect(runtimeEvents.getByText('runtime.javascript_error', { exact: true })).toHaveCount(2);

  const supportSummary = diagnostics.getByRole('textbox', { name: 'Issue summary', exact: true });
  const supportSteps = diagnostics.getByRole('textbox', { name: 'Steps to reproduce', exact: true });
  const downloadButton = diagnostics.getByRole('button', { name: 'Download support report', exact: true });
  await expect(downloadButton).toBeDisabled();
  await supportSummary.fill('USER_ENTERED_SUPPORT_SUMMARY_MARKER');
  await expect(downloadButton).toBeDisabled();
  await supportSteps.fill('USER_ENTERED_REPRODUCTION_STEPS_MARKER');
  await expect(diagnostics).toContainText('The downloaded report includes the text you enter here');
  await expect(diagnostics).toContainText('up to 100 fixed event codes with timestamps from this tab');
  const download = page.waitForEvent('download');
  await downloadButton.click();
  const reportPath = await (await download).path();
  expect(reportPath).toBeTruthy();
  const reportText = await readFile(reportPath!, 'utf8');
  const report = JSON.parse(reportText) as {
    format: string; threadpackVersion: string; language: string;
    browser: { userAgent: string; secureContext: boolean };
    issue: { summary: string; reproductionSteps: string };
    diagnostics: { activeProjectCount: number; archivedProjectCount: number; checks: Record<string, string>; includesUserContent: boolean; runtimeEvents: { occurredAt: string; code: string }[] };
    includesProjectContent: boolean; includesUserProvidedText: boolean;
    includesRuntimeEventMessages: boolean; includesStackTraces: boolean;
  };
  expect(report.format).toBe('threadpack.support-report.v2');
  expect(report.threadpackVersion).toMatch(/^\d+\.\d+\.\d+/);
  expect(report.language).toBe('en');
  expect(report.browser.userAgent).toMatch(/^Mozilla\/5\.0/);
  expect(report.diagnostics.activeProjectCount).toBe(1);
  expect(report.diagnostics.archivedProjectCount).toBe(0);
  expect(report.diagnostics.checks.indexedDb).toBe('available');
  expect(report.diagnostics.includesUserContent).toBe(false);
  expect(report.issue.summary).toBe('USER_ENTERED_SUPPORT_SUMMARY_MARKER');
  expect(report.issue.reproductionSteps).toBe('USER_ENTERED_REPRODUCTION_STEPS_MARKER');
  expect(report.includesProjectContent).toBe(false);
  expect(report.includesUserProvidedText).toBe(true);
  expect(report.diagnostics.runtimeEvents.map(event => event.code)).toEqual([
    'workbench.operation_error', 'project_memory.operation_error', 'project_library.operation_error',
    'runtime.javascript_error', 'runtime.unhandled_rejection', 'project_library.operation_error', 'runtime.javascript_error',
  ]);
  expect(report.diagnostics.runtimeEvents.every(event => Number.isFinite(Date.parse(event.occurredAt)))).toBe(true);
  expect(report.includesRuntimeEventMessages).toBe(false);
  expect(report.includesStackTraces).toBe(false);
  expect(reportText).not.toContain('LOCAL_PROJECT_SECRET_MARKER');
  expect(reportText).not.toContain('LOCAL_PROJECT_STATUS_MARKER');
  expect(reportText).not.toContain('LOCAL_PROJECT_NOTES_MARKER');
  expect(reportText).not.toContain('DIAGNOSTIC_STAGING_SECRET');
  expect(reportText).not.toContain('RUNTIME_ERROR_SECRET_MARKER');
  expect(reportText).not.toContain('RUNTIME_STACK_SECRET_MARKER');
  expect(reportText).not.toContain('UNHANDLED_REJECTION_SECRET_MARKER');
  expect(reportText).not.toContain('LATE_RUNTIME_ERROR_SECRET_MARKER');
  expect(reportText).not.toContain('WORKBENCH_CLIPBOARD_SECRET_MARKER');
  expect(reportText).not.toContain('A memory panel error emits only its fixed event code.');
  const privacyLocales = [
    { label: 'English', phrase: 'up to 100 fixed event codes with timestamps from this tab' },
    { label: '简体中文', phrase: '当前标签页最多 100 条固定事件代码和时间' },
    { label: '日本語', phrase: 'このタブで記録した最大 100 件の固定イベントコードと時刻' },
    { label: 'Français', phrase: '100 codes d’événement fixes horodatés de cet onglet' },
    { label: 'Español', phrase: '100 códigos de evento fijos con hora de esta pestaña' },
  ];
  for (const locale of privacyLocales) {
    await page.locator('header select').selectOption({ label: locale.label });
    await expect(page.getByText(locale.phrase, { exact: false })).toBeVisible();
  }
  await page.locator('header select').selectOption({ label: 'English' });
  const englishDiagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await page.evaluate(() => Object.defineProperty(navigator, 'storage', {
    configurable: true,
    get: () => { throw new Error('Injected diagnostics storage access failure.'); },
  }));
  await englishDiagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  await expect(englishDiagnostics.locator('.project-diagnostics-result')).toHaveCount(0);
  await expect(englishDiagnostics.getByRole('button', { name: 'Download support report', exact: true })).toHaveCount(0);
  await expect(dialog.locator('.project-error')).toContainText('Diagnostics could not be completed. Check browser storage settings and try again.');
  const stagingProjectStillExists = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const project = await new Promise<unknown>((resolve, reject) => {
      const request = database.transaction('projects', 'readonly').objectStore('projects').get('diagnostic-staging-marker');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return !!project;
  });
  expect(stagingProjectStillExists).toBe(true);
});

test('project-history search exposes a visible grouped focus indicator', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Keyboard access');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const search = dialog.getByRole('searchbox', { name: 'Search project history…', exact: true });
  await search.focus();

  const focusStyle = await search.evaluate(element => {
    const style = getComputedStyle(element.parentElement!);
    return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineOffset: style.outlineOffset };
  });
  expect(focusStyle).toEqual({ outlineStyle: 'solid', outlineWidth: '2px', outlineOffset: '2px' });
});

test('backup restore guidance fits a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  const dialog = await openProjects(page);
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  const backupCreatedAt = 1_700_000_000_000;
  const previewBackup = Buffer.from(`${JSON.stringify({
    type: 'threadpack_project', version: 1, createdAt: backupCreatedAt,
    project: { name: 'Mobile preview fixture', summary: '', importantNotes: '', createdAt: backupCreatedAt, updatedAt: backupCreatedAt },
    sessionCount: 0, revisionCount: 0,
  })}\n`);
  await (await chooser).setFiles({ name: 'long-backup-name-for-mobile-layout.jsonl', mimeType: 'application/json', buffer: previewBackup });
  const recovery = dialog.getByRole('region', { name: 'Review backup before restoring' });
  await expect(recovery).toBeVisible();
  const migrationPreview = recovery.locator('.project-backup-preflight');
  await expect(migrationPreview).toContainText('AI-origin memory records declared as confirmed: 0.');
  const previewBounds = await migrationPreview.evaluate(element => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(previewBounds.scrollWidth).toBeLessThanOrEqual(previewBounds.clientWidth);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    panel: document.querySelector<HTMLElement>('.project-backup-restore')!.getBoundingClientRect().width,
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.panel).toBeLessThanOrEqual(dimensions.viewport);
});

test('per-memory backup preview pages large record sets without rendering them all at once', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  const now = 1_700_000_000_000;
  const header = { type: 'threadpack_project', version: 2, createdAt: now,
    project: { name: 'Pagination fixture', summary: '', importantNotes: '', createdAt: now, updatedAt: now },
    sessionCount: 0, revisionCount: 0, factCount: 55 };
  const rows = Array.from({ length: 55 }, (_, index) => {
    const data = { id: `private-fact-${index + 1}`, category: 'decision', topic: `PRIVATE_TOPIC_${index + 1}`,
      normalizedTopic: `private topic ${index + 1}`, statement: `PRIVATE_STATEMENT_${index + 1}`, origin: 'user', status: 'needs-review',
      evidence: [{ id: `private-evidence-${index + 1}`, kind: 'user', reference: `PRIVATE_EVIDENCE_${index + 1}`,
        quote: '', recordedAt: now, verification: 'unattached' }], conflictsWith: [], createdAt: now, updatedAt: now };
    return { type: 'memory', data, fingerprint: createHash('sha256').update(JSON.stringify(data), 'utf8').digest('hex') };
  });
  const content = Buffer.from(`${[header, ...rows].map(row => JSON.stringify(row)).join('\n')}\n`);
  await (await chooser).setFiles({ name: 'many-memories.jsonl', mimeType: 'application/json', buffer: content });
  const recovery = dialog.getByRole('region', { name: 'Review backup before restoring' });
  const memoryPreview = recovery.locator('.project-backup-memory-preview');
  await expect(recovery.getByRole('status', { name: 'Backup content scan complete', exact: true })).toBeVisible();
  await memoryPreview.locator('summary').click();
  await expect(memoryPreview.getByRole('listitem')).toHaveCount(50);
  await memoryPreview.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(memoryPreview.getByRole('listitem')).toHaveCount(5);
  await expect(memoryPreview.getByRole('listitem').first()).toContainText('Memory entry 51');
  await expect(memoryPreview.getByRole('listitem').last()).toContainText('Memory entry 55');
  await expect(memoryPreview.getByRole('status')).toHaveCount(0);
  await expect(memoryPreview).not.toContainText('PRIVATE_STATEMENT_51');
});

test('first project setup saves its name and optional details and restores them after reload', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await expect(dialog.getByRole('heading', { name: 'Start your first project' })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Project name', exact: true })).toBeFocused();
  await dialog.getByLabel('Project name', { exact: true }).fill('Product acceptance');
  await dialog.getByLabel('Current status', { exact: true }).fill('Validate the project handoff flow.');
  await dialog.getByLabel('Important records', { exact: true }).fill('Only synthetic project information is stored here.');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const details = dialog.locator('.project-detail');
  await expect(details.getByLabel('Project name', { exact: true })).toHaveValue('Product acceptance');
  await expect(details.getByRole('textbox', { name: 'Current status', exact: true })).toHaveValue('Validate the project handoff flow.');
  await expect(details.getByRole('textbox', { name: 'Important records', exact: true })).toHaveValue('Only synthetic project information is stored here.');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.reload();
  dialog = await openProjects(page);
  const restoredDetails = dialog.locator('.project-detail');
  await expect(restoredDetails.getByLabel('Project name', { exact: true })).toHaveValue('Product acceptance');
  await expect(restoredDetails.getByRole('textbox', { name: 'Current status', exact: true })).toHaveValue('Validate the project handoff flow.');
  await expect(restoredDetails.getByRole('textbox', { name: 'Important records', exact: true })).toHaveValue('Only synthetic project information is stored here.');
});

test('first project setup and backup recovery prompts are localized in all supported interface languages', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  const locales = [
    { label: 'English', projects: 'Projects', dialog: 'Local project library', close: 'Close', heading: 'Start your first project', hint: 'Add a name, then include any status or notes you want to keep with this project. You can change them later.', backup: 'Restore backup', restoreTitle: 'Review backup before restoring', restoreButton: 'Restore as a separate project', cancel: 'Cancel', backupProject: 'Project in backup', recoveryLimit: 'Recovery after process termination, power loss, or disk exhaustion has not been verified.', resumeGuidance: 'ThreadPack verifies the saved prefix before attempting to resume.', migrationText: 'Only ThreadPack project backups v1–v9 are supported.', preflightReady: 'Backup content scan complete', migrationPreview: 'AI-origin memory records declared as confirmed: 1.', previewSummary: 'Review all 1 memory entries', previewEntry: 'Memory entry 1 · Decisions & completed work · AI suggested · Confirmed (source status) → Needs review · Imported confirmation is unauthenticated on this device.', preflightSummary: 'total records', preflightFailed: 'The backup could not be scanned.', preflightRetry: 'Retry scan', diagnostics: 'System diagnostics', runDiagnostics: 'Run diagnostics', issueSummary: 'Issue summary', reproductionSteps: 'Steps to reproduce', downloadReport: 'Download support report' },
    { label: '简体中文', projects: '项目', dialog: '本地项目库', close: '关闭', heading: '创建你的第一个项目', hint: '填写项目名称。当前状态和重要记录可选，之后也能修改。', backup: '恢复备份', restoreTitle: '恢复前检查备份', restoreButton: '恢复为独立项目', cancel: '取消', backupProject: '备份中的项目', recoveryLimit: '进程强制终止、断电或磁盘空间耗尽后的恢复尚未验证。', resumeGuidance: '校验已保存的前缀，再尝试续传。', migrationText: '仅支持 ThreadPack 项目备份 v1–v9。', preflightReady: '备份内容扫描完成', migrationPreview: '备份声明有 1 条 AI 来源记忆为已确认。', previewSummary: '逐条查看 1 条记忆状态', previewEntry: '记忆条目 1 · 已决定与已完成 · AI 提取 · 已确认（源状态） → 需要审查 · 导入的确认在此设备上未认证。', preflightSummary: '记录总数', preflightFailed: '无法扫描此备份。', preflightRetry: '重新扫描', diagnostics: '系统诊断', runDiagnostics: '运行诊断', issueSummary: '问题概述', reproductionSteps: '复现步骤', downloadReport: '下载支持报告' },
    { label: '日本語', projects: 'プロジェクト', dialog: 'ローカルプロジェクトライブラリ', close: '閉じる', heading: '最初のプロジェクトを作成', hint: '名前を入力します。現在の状況と重要な記録は任意で、後から変更できます。', backup: 'バックアップを復元', restoreTitle: '復元前にバックアップを確認', restoreButton: '別のプロジェクトとして復元', cancel: 'キャンセル', backupProject: 'バックアップ内のプロジェクト', recoveryLimit: 'プロセス強制終了、停電、ディスク容量不足後の復旧は未検証です。', resumeGuidance: '保存済みのプレフィックスを検証してから再開を試みます。', migrationText: '対応するのは ThreadPack プロジェクトバックアップ v1～v9 です。', preflightReady: 'バックアップの内容を確認しました', migrationPreview: 'バックアップには AI 由来で確認済みと記録されたメモリが 1 件あります。', previewSummary: '1 件のメモリ項目を確認', previewEntry: 'メモリ項目 1 · 決定事項と完了した作業 · AI が抽出 · 確認済み（ソース状態） → 要確認 · 取り込まれた確認はこの端末では未認証です。', preflightSummary: 'レコード総数', preflightFailed: 'バックアップをスキャンできませんでした。', preflightRetry: '再スキャン', diagnostics: 'システム診断', runDiagnostics: '診断を実行', issueSummary: '問題の概要', reproductionSteps: '再現手順', downloadReport: 'サポートレポートをダウンロード' },
    { label: 'Français', projects: 'Projets', dialog: 'Bibliothèque de projets locale', close: 'Fermer', heading: 'Créez votre premier projet', hint: 'Ajoutez un nom. Le statut et les notes importantes sont facultatifs et modifiables plus tard.', backup: 'Restaurer une sauvegarde', restoreTitle: 'Vérifier la sauvegarde avant restauration', restoreButton: 'Restaurer comme projet distinct', cancel: 'Annuler', backupProject: 'Projet dans la sauvegarde', recoveryLimit: 'La récupération après arrêt du processus, panne de courant ou manque d’espace disque n’a pas été vérifiée.', resumeGuidance: 'ThreadPack vérifie le préfixe enregistré avant de tenter la reprise.', migrationText: 'Seules les sauvegardes de projet ThreadPack v1 à v9 sont prises en charge.', preflightReady: 'Analyse du contenu terminée', migrationPreview: 'Enregistrements mémoire d’origine IA déclarés confirmés : 1.', previewSummary: 'Examiner les 1 entrées mémoire', previewEntry: 'Entrée mémoire 1 · Décisions et travail terminé · Extrait par IA · Confirmé (statut source) → À vérifier · La confirmation importée n’est pas authentifiée sur cet appareil.', preflightSummary: 'nombre total d’enregistrements', preflightFailed: 'La sauvegarde n’a pas pu être analysée.', preflightRetry: 'Réessayer l’analyse', diagnostics: 'Diagnostic du système', runDiagnostics: 'Lancer le diagnostic', issueSummary: 'Résumé du problème', reproductionSteps: 'Étapes de reproduction', downloadReport: 'Télécharger le rapport de support' },
    { label: 'Español', projects: 'Proyectos', dialog: 'Biblioteca local de proyectos', close: 'Cerrar', heading: 'Crea tu primer proyecto', hint: 'Añade un nombre. El estado y las notas importantes son opcionales y se pueden cambiar después.', backup: 'Restaurar copia', restoreTitle: 'Revisa la copia antes de restaurarla', restoreButton: 'Restaurar como proyecto independiente', cancel: 'Cancelar', backupProject: 'Proyecto en la copia', recoveryLimit: 'No se ha verificado la recuperación tras la terminación del proceso, un corte de energía o la falta de espacio en disco.', resumeGuidance: 'ThreadPack verifica el prefijo guardado antes de intentar reanudar.', migrationText: 'Solo se admiten copias de proyectos ThreadPack v1–v9.', preflightReady: 'Análisis del contenido completado', migrationPreview: 'Registros de memoria de origen IA declarados como confirmados: 1.', previewSummary: 'Revisar las 1 entradas de memoria', previewEntry: 'Entrada de memoria 1 · Decisiones y trabajo completado · Extraído por IA · Confirmado (estado de origen) → Pendiente de revisión · La confirmación importada no está autenticada en este dispositivo.', preflightSummary: 'total de registros', preflightFailed: 'No se pudo analizar la copia.', preflightRetry: 'Reintentar análisis', diagnostics: 'Diagnóstico del sistema', runDiagnostics: 'Ejecutar diagnóstico', issueSummary: 'Resumen del problema', reproductionSteps: 'Pasos para reproducirlo', downloadReport: 'Descargar informe de soporte' },
  ];

  for (const locale of locales) {
    await languagePicker.selectOption({ label: locale.label });
    await page.getByRole('button', { name: locale.projects, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: locale.dialog, exact: true });
    await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
    await expect(dialog.getByRole('heading', { name: locale.heading, exact: true })).toBeVisible();
    await expect(dialog.getByText(locale.hint, { exact: true })).toBeVisible();
    const diagnostics = dialog.getByRole('region', { name: locale.diagnostics, exact: true });
    await expect(diagnostics.getByRole('button', { name: locale.runDiagnostics, exact: true })).toBeVisible();
    await diagnostics.getByRole('button', { name: locale.runDiagnostics, exact: true }).click();
    await expect(diagnostics.getByRole('textbox', { name: locale.issueSummary, exact: true })).toBeVisible();
    await expect(diagnostics.getByRole('textbox', { name: locale.reproductionSteps, exact: true })).toBeVisible();
    await expect(diagnostics.getByRole('button', { name: locale.downloadReport, exact: true })).toBeDisabled();
    const backupCreatedAt = 1_700_000_000_000;
    const memoryData = { id: 'PRIVATE_PREVIEW_MEMORY_ID', category: 'decision', topic: 'PRIVATE_PREVIEW_TOPIC', normalizedTopic: 'release policy',
      statement: 'PRIVATE_PREVIEW_STATEMENT', origin: 'ai', status: 'confirmed', evidence: [{ id: 'PRIVATE_PREVIEW_EVIDENCE_ID', kind: 'user',
        reference: 'PRIVATE_PREVIEW_EVIDENCE_REFERENCE', quote: '', recordedAt: backupCreatedAt, verification: 'unattached' }],
      conflictsWith: [], createdAt: backupCreatedAt, updatedAt: backupCreatedAt };
    const memoryRecord = { type: 'memory', data: memoryData,
      fingerprint: createHash('sha256').update(JSON.stringify(memoryData), 'utf8').digest('hex') };
    const legacyBackup = Buffer.from(`${JSON.stringify({
      type: 'threadpack_project', version: 2, createdAt: backupCreatedAt, factCount: 1,
      project: { name: 'Localized restore fixture', summary: '', importantNotes: '', createdAt: backupCreatedAt, updatedAt: backupCreatedAt },
      sessionCount: 0, revisionCount: 0,
    })}\n${JSON.stringify(memoryRecord)}\n`);
    await dialog.getByLabel(locale.backup, { exact: true }).setInputFiles({ name: 'restore-copy.jsonl', mimeType: 'application/x-ndjson', buffer: legacyBackup });
    const recovery = dialog.getByRole('region', { name: locale.restoreTitle, exact: true });
    const preflightSummary = recovery.locator('.project-backup-preflight');
    await expect(preflightSummary).toContainText(locale.preflightReady);
    await expect(preflightSummary.getByRole('status', { name: locale.preflightReady, exact: true })).toBeVisible();
    await expect(preflightSummary.locator('p').first()).toContainText(locale.preflightSummary);
    await expect(recovery.getByRole('button', { name: locale.restoreButton, exact: true })).toBeEnabled();
    await expect(recovery).toContainText(locale.migrationText);
    await expect(recovery).toContainText(locale.resumeGuidance);
    await expect(recovery).toContainText(locale.recoveryLimit);
    await expect(recovery.locator('dl')).toContainText(locale.backupProject);
    await expect(recovery.locator('dl')).toContainText('Localized restore fixture');
    await expect(recovery).toContainText(locale.migrationPreview);
    const memoryPreview = recovery.locator('.project-backup-memory-preview');
    await expect(memoryPreview.getByRole('listitem')).toBeHidden();
    await memoryPreview.getByText(locale.previewSummary, { exact: true }).click();
    await expect(memoryPreview.getByRole('listitem')).toHaveText(locale.previewEntry);
    await expect(memoryPreview).not.toContainText('PRIVATE_PREVIEW_MEMORY_ID');
    await expect(memoryPreview).not.toContainText('PRIVATE_PREVIEW_TOPIC');
    await expect(memoryPreview).not.toContainText('PRIVATE_PREVIEW_STATEMENT');
    await expect(memoryPreview).not.toContainText('PRIVATE_PREVIEW_EVIDENCE_REFERENCE');
    await recovery.getByRole('button', { name: locale.cancel, exact: true }).click();

    const damagedChooser = page.waitForEvent('filechooser');
    await dialog.locator('.project-library-heading').getByRole('button', { name: locale.backup, exact: true }).click();
    await (await damagedChooser).setFiles({ name: 'invalid-copy.jsonl', mimeType: 'application/json', buffer: Buffer.from('{') });
    const damagedRecovery = dialog.getByRole('region', { name: locale.restoreTitle, exact: true });
    await expect(damagedRecovery.getByRole('alert')).toContainText(locale.preflightFailed);
    await expect(damagedRecovery.getByRole('button', { name: locale.restoreButton, exact: true })).toBeDisabled();
    await damagedRecovery.getByRole('button', { name: locale.preflightRetry, exact: true }).click();
    await expect(damagedRecovery.getByRole('alert')).toContainText(locale.preflightFailed);
    await damagedRecovery.getByRole('button', { name: locale.cancel, exact: true }).click();
    await dialog.getByRole('button', { name: locale.close, exact: true }).click();
  }
});

test('empty-project next steps are localized and return to the workbench in every supported language', async ({ browser }) => {
  const locales = [
    { label: 'English', projects: 'Projects', dialog: 'Local project library', projectName: 'Project name', create: 'Create project', close: 'Close', nextStep: 'To add project history, return to the workbench, import a conversation, then save it here.', returnLabel: 'Return to workbench' },
    { label: '简体中文', projects: '项目', dialog: '本地项目库', projectName: '项目名称', create: '新建项目', close: '关闭', nextStep: '要添加项目历史，请返回工作台，导入一段对话，再保存到此项目。', returnLabel: '返回工作台' },
    { label: '日本語', projects: 'プロジェクト', dialog: 'ローカルプロジェクトライブラリ', projectName: 'プロジェクト名', create: 'プロジェクトを作成', close: '閉じる', nextStep: '履歴を追加するには、ワークベンチに戻って会話を読み込み、このプロジェクトに保存してください。', returnLabel: 'ワークベンチに戻る' },
    { label: 'Français', projects: 'Projets', dialog: 'Bibliothèque de projets locale', projectName: 'Nom du projet', create: 'Créer un projet', close: 'Fermer', nextStep: 'Pour ajouter un historique, revenez à l’atelier, importez une conversation, puis enregistrez-la ici.', returnLabel: 'Retourner à l’atelier' },
    { label: 'Español', projects: 'Proyectos', dialog: 'Biblioteca local de proyectos', projectName: 'Nombre del proyecto', create: 'Crear proyecto', close: 'Cerrar', nextStep: 'Para añadir historial, vuelve al espacio de trabajo, importa una conversación y guárdala aquí.', returnLabel: 'Volver al espacio de trabajo' },
  ];

  for (const [index, locale] of locales.entries()) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: locale.label });
      await page.getByRole('button', { name: locale.projects, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: locale.dialog, exact: true });
      await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
      await dialog.getByLabel(locale.projectName, { exact: true }).fill(`Empty project ${index + 1}`);
      await dialog.getByRole('button', { name: locale.create, exact: true }).click();
      const emptyState = dialog.locator('.project-empty-state');
      await expect(emptyState.getByText(locale.nextStep, { exact: true })).toBeVisible();
      const guidance = emptyState.getByText(locale.nextStep, { exact: true });
      const guidanceColor = await guidance.evaluate(element => getComputedStyle(element).color);
      expect(guidanceColor).not.toBe('rgb(135, 149, 169)');
      await emptyState.getByRole('button', { name: locale.returnLabel, exact: true }).click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await context.close();
    }
  }
});

test('an archived project keeps the quick-create flow and stays available for restoration', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Archived project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();

  await expect(dialog.getByRole('heading', { name: 'Start your first project' })).toHaveCount(0);
  await expect(dialog.locator('.project-create-row')).toBeVisible();
  await expect(dialog.getByRole('region', { name: 'Archived projects' })).toContainText('Archived project');
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toContainText('Archived project');
});

test('project history survives reloads, deduplicates imports, restores versions and verifies backups', async ({ page }) => {
  await page.goto('/');
  await importConversation(page, 'source-v1.json', 'ORIGINAL_VERSION_ONE_SEARCH_MARKER');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Long-running project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toContainText('Long-running project');
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 1');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await importConversation(page, 'source-v1-duplicate.json', 'ORIGINAL_VERSION_ONE_SEARCH_MARKER');
  dialog = await openProjects(page);
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 1');
  await expect(dialog.locator('.project-session-item')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.reload();
  dialog = await openProjects(page);
  await expect(dialog.locator('.project-list-item')).toContainText('Long-running project');
  await expect(dialog.locator('.project-session-item')).toContainText('Durable project history');
  await dialog.getByLabel('Search project history…', { exact: true }).fill('ORIGINAL_VERSION_ONE_SEARCH_MARKER');
  await expect(dialog.locator('.project-session-item')).toContainText('Matched in conversation content');
  await dialog.getByLabel('Search project history…', { exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await importConversation(page, 'source-v2.json', 'UPDATED_VERSION_TWO_MARKER');
  dialog = await openProjects(page);
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 2');
  await dialog.getByLabel('Search project history…', { exact: true }).fill('ORIGINAL_VERSION_ONE_SEARCH_MARKER');
  await expect(dialog.locator('.project-session-item')).toContainText('Matched in conversation content');
  await dialog.getByLabel('Search project history…', { exact: true }).fill('');

  const historyButton = dialog.getByRole('button', { name: 'Version history', exact: true });
  await historyButton.click();
  const history = dialog.locator('.project-history');
  await expect(history).toContainText('Version 1');
  await expect(history).toContainText('Version 2');
  await history.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 3');

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backup = await download;
  const backupPath = await backup.path();
  expect(backupPath).toBeTruthy();
  const { readFile } = await import('node:fs/promises');
  const backupText = await readFile(backupPath!, 'utf8');
  expect(backupText).toContain('UPDATED_VERSION_TWO_MARKER');
  expect(backupText).toContain('ORIGINAL_VERSION_ONE_SEARCH_MARKER');

  const lines = backupText.trim().split('\n');
  const firstRevision = JSON.parse(lines[2]!) as { type: string; data: { content: string } };
  firstRevision.data.content += 'corruption';
  lines[2] = JSON.stringify(firstRevision);
  await importBackup(page, dialog, 'corrupt-project.jsonl', Buffer.from(lines.join('\n') + '\n'));
  await expect(dialog.getByRole('alert')).toContainText('integrity check');
  await expect(dialog.getByRole('alert')).toContainText('Existing project data was not replaced.');
  const corruptReview = dialog.getByRole('region', { name: 'Review backup before restoring' });
  await expect(corruptReview).toContainText('corrupt-project.jsonl');
  await expect(corruptReview.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await corruptReview.getByRole('button', { name: 'Cancel', exact: true }).click();

  await importBackup(page, dialog, 'project-backup.jsonl', Buffer.from(backupText));
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
  await expect(dialog.locator('.project-session-item')).toContainText('Version 3');
  await dialog.getByRole('button', { name: 'Version history', exact: true }).click();
  await expect(dialog.locator('.project-history')).toContainText('Version 1');
  await dialog.locator('.project-session-item').getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('.file-details > strong')).toHaveText('threadpack-session.jsonl');
  await expect(page.locator('.message-content').first()).toContainText('ORIGINAL_VERSION_ONE_SEARCH_MARKER');
});

test('unchanged session imports refresh source metadata without adding a revision', async ({ page }) => {
  await page.goto('/');
  const source = JSON.stringify({ id: 'stable-metadata-session', title: 'Stable title',
    messages: [{ id: 'same-message', role: 'user', content: 'Same normalized session body.' }] });
  const importFile = (name: string) => page.getByLabel('Import file', { exact: true }).setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(source),
  });
  await importFile('initial-export.json');
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Metadata project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 1');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await importFile('renamed-export.json');
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 1');

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await download).path();
  expect(backupPath).toBeTruthy();
  const backup = (await readFile(backupPath!, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line) as {
    type: string; data: Record<string, unknown>;
  });
  const savedSession = backup.find(record => record.type === 'session')!.data;
  const currentRevision = backup.find(record => record.type === 'revision')!.data;
  expect(savedSession.sourceName).toBe('renamed-export.json');
  expect(currentRevision.sourceName).toBe('renamed-export.json');
  expect(savedSession.currentVersion).toBe(1);
  expect(backup.filter(record => record.type === 'revision')).toHaveLength(1);
});

test('project records stay isolated and deleting a project removes its history', async ({ page }) => {
  await page.addInitScript(() => {
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown> };
    windowWithHost.threadpackHost = {
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
    };
  });
  await page.goto('/');
  await importConversation(page, 'isolated.json', 'PROJECT_ALPHA_PRIVATE_MARKER');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Project Alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toHaveCount(1);

  await dialog.getByLabel('Project name', { exact: true }).first().fill('Project Beta');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.getByText('No conversations saved in this project.', { exact: true })).toBeVisible();
  await dialog.getByLabel('Search project history…', { exact: true }).fill('PROJECT_ALPHA_PRIVATE_MARKER');
  await expect(dialog.locator('.project-session-item')).toHaveCount(0);
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const setupGuide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await setupGuide.getByLabel('MCP launch mode').selectOption('desktop');
  await setupGuide.locator('.mcp-setup-fields').first().locator('select').nth(1).selectOption('workbuddy');
  const savedSetupMarker = 'MCP_DELETE_BETA_SETUP_MARKER';
  await setupGuide.getByLabel('Full shared backup path', { exact: true }).fill(`D:\\ThreadPack\\${savedSetupMarker}-backup.jsonl`);
  await setupGuide.getByLabel('Client config path (optional)', { exact: true }).fill(`D:\\ThreadPack\\${savedSetupMarker}-config.json`);
  await setupGuide.getByLabel('Optional metadata-only connection log', { exact: true }).fill(`D:\\ThreadPack\\${savedSetupMarker}-events.jsonl`);
  await setupGuide.getByLabel('Remember this backup path on this device', { exact: true }).check();
  await expect.poll(() => page.evaluate(marker => {
    for (let index = 0; index < localStorage.length; index++) {
      const value = localStorage.getItem(localStorage.key(index) ?? '');
      if (value?.includes(marker)) return true;
    }
    return false;
  }, savedSetupMarker)).toBe(true);
  const deletedProjectId = await dialog.locator('.project-list-item.active').getAttribute('data-project-id');
  const retainedProjectId = await dialog.locator('.project-list-item').filter({ hasText: 'Project Alpha' }).getAttribute('data-project-id');
  expect(deletedProjectId).toBeTruthy();
  expect(retainedProjectId).toBeTruthy();
  const deletedCursorKeys = [managedTaskFingerprintKey(deletedProjectId!, 'workbuddy', 'task:one'),
    managedProbeBaselineKey(deletedProjectId!, 'workbuddy')];
  const retainedCursorKeys = [managedTaskFingerprintKey(retainedProjectId!, 'codex', 'task:one'),
    managedProbeBaselineKey(retainedProjectId!, 'codex')];
  await page.evaluate(keys => { for (const key of keys) localStorage.setItem(key, 'synthetic-cursor'); },
    [...deletedCursorKeys, ...retainedCursorKeys]);

  await dialog.getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(dialog.locator('.project-confirm')).toContainText('This project’s saved MCP target, paths, task anchors, and probe baselines are removed from this device.');
  await dialog.locator('.project-confirm').getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect.poll(() => page.evaluate(marker => {
    const values = Array.from({ length: localStorage.length }, (_, index) => localStorage.getItem(localStorage.key(index) ?? '') ?? '');
    return !values.some(value => value.includes(marker) || value === 'workbuddy');
  }, savedSetupMarker)).toBe(true);
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), deletedCursorKeys)).toEqual([null, null]);
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), retainedCursorKeys))
    .toEqual(['synthetic-cursor', 'synthetic-cursor']);
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await expect(dialog.locator('.project-list-item')).toContainText('Project Alpha');
  await expect(dialog.locator('.project-session-item')).toHaveCount(1);
});

test('project snapshots and backups retain inactive conversation branches', async ({ page }) => {
  await page.goto('/');
  const source = {
    id: 'branch-session', title: 'Branch preservation', current_node: 'active-answer', mapping: {
      root: { parent: null, message: { id: 'root-message', author: { role: 'user' }, content: { parts: ['Branch question.'] } } },
      'active-answer': { parent: 'root', message: { id: 'active-message', author: { role: 'assistant' }, content: { parts: ['ACTIVE_BRANCH_MARKER'] } } },
      'alternate-answer': { parent: 'root', message: { id: 'alternate-message', author: { role: 'assistant' }, content: { parts: ['INACTIVE_BRANCH_MARKER'] } } },
    },
  };
  await page.getByLabel('Import file', { exact: true }).setInputFiles({
    name: 'branched-chat.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)),
  });
  await expect(page.locator('.messages-list')).toHaveAttribute('aria-busy', 'false');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Branched project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('2 · Version 1');

  await dialog.getByLabel('Search project history…', { exact: true }).fill('INACTIVE_BRANCH_MARKER');
  await expect(dialog.locator('.project-session-item')).toContainText('Matched in conversation content');
  await dialog.getByLabel('Search project history…', { exact: true }).fill('');

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backup = await download;
  const backupPath = await backup.path();
  expect(backupPath).toBeTruthy();
  const { readFile } = await import('node:fs/promises');
  const backupText = await readFile(backupPath!, 'utf8');
  expect(backupText).toContain('INACTIVE_BRANCH_MARKER');

  await importBackup(page, dialog, 'branched-project-backup.jsonl', Buffer.from(backupText));
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
  await dialog.getByRole('button', { name: /Branched project/ }).last().click();
  await dialog.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('.message-content').filter({ hasText: 'ACTIVE_BRANCH_MARKER' })).toHaveCount(1);
  await expect(page.locator('.message-content').filter({ hasText: 'INACTIVE_BRANCH_MARKER' })).toHaveCount(0);
});

test('project library fits a narrow viewport without horizontal page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).first().fill('Mobile project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-detail')).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    dialog: document.querySelector<HTMLElement>('.project-dialog')!.getBoundingClientRect().width,
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.dialog).toBeLessThanOrEqual(dimensions.viewport);
  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  const supportFields = [
    diagnostics.getByRole('textbox', { name: 'Issue summary', exact: true }),
    diagnostics.getByRole('textbox', { name: 'Steps to reproduce', exact: true }),
  ];
  for (const field of supportFields) {
    const bounds = await field.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth };
    });
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(360);
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.clientWidth);
  }
});

test('disabling IndexedDB reports a project-library error while temporary processing remains available', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined }));
  await page.goto('/');
  await importConversation(page, 'temporary.json', 'TEMPORARY_WORKFLOW_MARKER');
  const dialog = await openProjects(page);
  await expect(dialog.getByRole('alert')).toContainText('Local project storage is unavailable');
  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  await expect(diagnostics.locator('li').filter({ hasText: 'Local project database' })).toContainText('Unavailable');
  await diagnostics.getByRole('textbox', { name: 'Issue summary', exact: true }).fill('IndexedDB is unavailable');
  await diagnostics.getByRole('textbox', { name: 'Steps to reproduce', exact: true }).fill('Disable IndexedDB, then open the project library.');
  const download = page.waitForEvent('download');
  await diagnostics.getByRole('button', { name: 'Download support report', exact: true }).click();
  const reportPath = await (await download).path();
  expect(reportPath).toBeTruthy();
  const supportReport = JSON.parse(await readFile(reportPath!, 'utf8')) as {
    diagnostics: { checks: { indexedDb: string }; activeProjectCount: number | null; includesUserContent: boolean };
    issue: { summary: string; reproductionSteps: string }; includesProjectContent: boolean;
  };
  expect(supportReport.diagnostics.checks.indexedDb).toBe('unavailable');
  expect(supportReport.diagnostics.activeProjectCount).toBeNull();
  expect(supportReport.diagnostics.includesUserContent).toBe(false);
  expect(supportReport.issue.summary).toBe('IndexedDB is unavailable');
  expect(supportReport.includesProjectContent).toBe(false);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('.message-content').filter({ hasText: 'TEMPORARY_WORKFLOW_MARKER' })).toHaveCount(1);
});

test('archiving a project preserves its identity and history and allows restoration', async ({ page }) => {
  await page.goto('/');
  await importConversation(page, 'archived-session.json', 'ARCHIVED_PROJECT_HISTORY_MARKER');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Keep this project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Durable project history');
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(0);
  await expect(dialog.getByRole('region', { name: 'Archived projects', exact: true })).toContainText('Keep this project');
  await page.reload();
  const restoredDialog = await openProjects(page);
  await expect(restoredDialog.locator('.project-list-item')).toHaveCount(0);
  const archived = restoredDialog.getByRole('region', { name: 'Archived projects', exact: true });
  const archivedItem = archived.locator('.project-archived-item[data-project-id="' + projectId + '"]');
  await expect(archivedItem).toContainText('Keep this project');
  await archivedItem.getByRole('button', { name: 'Restore', exact: true }).click();

  const restored = restoredDialog.locator('.project-list-item');
  await expect(restored).toHaveCount(1);
  await expect(restored).toHaveAttribute('data-project-id', projectId!);
  await expect(restoredDialog.locator('.project-session-item')).toContainText('Durable project history');
  await expect(restoredDialog.locator('.project-session-item')).toContainText('Version 1');
});

test('MCP setup guide generates and downloads a project-scoped client config safely', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const pageWindow = window as Window & { __threadpackClipboardText?: string };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { pageWindow.__threadpackClipboardText = text; } },
    });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('MCP guide project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const projectLibrary = page.locator('.project-library');
  const setupGuide = projectLibrary.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const workbuddySafetyWarning = setupGuide.locator('.mcp-setup-security-warning');
  const workbuddySecurityGuide = setupGuide.locator('.mcp-setup-workbuddy-security-guide');
  const workbuddySecurityGuideLink = workbuddySecurityGuide.locator('a');
  const workbuddyConfigLocation = setupGuide.locator('.mcp-setup-workbuddy-config-location');
  const workbuddyMcpDocsLink = workbuddyConfigLocation.locator('a');
  const jsonMergeNotice = setupGuide.locator('.mcp-setup-json-merge-notice');
  const codexMergeNotice = setupGuide.locator('.mcp-setup-toml-merge-notice');
  const workbuddySafetyConfirmationPrompt = setupGuide.locator('.mcp-setup-workbuddy-confirmation');
  const jsonMergeEntryCopy = setupGuide.locator('[data-action="copy-json-merge-entry"]');
  await expect(workbuddySafetyWarning).toHaveCount(0);
  await setupGuide.locator('select').nth(1).selectOption('workbuddy');
  await expect(workbuddySafetyWarning).toContainText('do not restrict WorkBuddy');
  await expect(workbuddySafetyWarning).toContainText('disable broad or full-drive access');
  await expect(workbuddySecurityGuide).toContainText('keep Sandbox Security enabled');
  await expect(workbuddySecurityGuideLink).toHaveAttribute('href', 'https://www.workbuddy.ai/docs/ide/User-guide/Security-Center');
  await expect(workbuddyConfigLocation).toContainText('%USERPROFILE%\\.codebuddy\\.mcp.json');
  await expect(workbuddyMcpDocsLink).toHaveAttribute('href', 'https://www.workbuddy.ai/docs/enterprise/222639541654876160');
  await expect(jsonMergeNotice).toContainText('merge the threadpack entry into mcpServers');
  await expect(workbuddySafetyConfirmationPrompt).toContainText('I have limited WorkBuddy file/workspace access');
  for (const language of [
    { label: '简体中文', warning: '不能限制 WorkBuddy', guide: '安全中心沙箱开启', location: '推荐用户级配置', merge: '已有 JSON MCP 配置时', confirmation: '已将 WorkBuddy 文件/工作区访问限制' },
    { label: '日本語', warning: 'WorkBuddy 内蔵のファイル', guide: 'Security Center のサンドボックスを有効', location: 'ユーザー設定は', merge: '既存の JSON MCP 設定では', confirmation: 'ファイル/ワークスペース権限をこのプロジェクトに限定' },
    { label: 'Français', warning: 'ne limitent pas les outils', guide: 'gardez le bac à sable Security Center activé', location: 'configuration utilisateur', merge: 'Pour un fichier de configuration JSON MCP existant', confirmation: 'J’ai limité l’accès fichiers/espace de travail de WorkBuddy' },
    { label: 'Español', warning: 'No restringen las herramientas', guide: 'mantén activado el sandbox de Security Center', location: 'configuración de usuario', merge: 'En configuraciones JSON MCP existentes', confirmation: 'He limitado el acceso de archivos/espacio de trabajo' },
  ]) {
    await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: language.label });
    if (!await setupGuide.evaluate(element => (element as HTMLDetailsElement).open)) await setupGuide.locator('summary').click();
    await expect(workbuddySafetyWarning).toContainText(language.warning);
    await expect(workbuddySecurityGuide).toContainText(language.guide);
    await expect(workbuddyConfigLocation).toContainText(language.location);
    await expect(jsonMergeNotice).toContainText(language.merge);
    await expect(workbuddySafetyConfirmationPrompt).toContainText(language.confirmation);
  }
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: 'English' });
  await setupGuide.locator('select').nth(1).selectOption('codex');
  await expect(codexMergeNotice).toContainText('replace only the [mcp_servers.threadpack] section');
  for (const language of [
    { label: '简体中文', text: '已有 Codex config.toml 时' },
    { label: '日本語', text: '既存の Codex config.toml では' },
    { label: 'Français', text: 'Dans un config.toml Codex existant' },
    { label: 'Español', text: 'En un config.toml de Codex existente' },
  ]) {
    await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: language.label });
    if (!await setupGuide.evaluate(element => (element as HTMLDetailsElement).open)) await setupGuide.locator('summary').click();
    await expect(codexMergeNotice).toContainText(language.text);
  }
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: 'English' });
  await expect(workbuddySafetyWarning).toHaveCount(0);
  await dialog.getByLabel('ThreadPack CLI command').fill('C:\\Tools\\ThreadPack\\threadpack.cmd');
  await dialog.getByLabel('Full shared backup path').fill('C:\\Project Data\\project-state.jsonl');
  const snippet = dialog.getByLabel('Configuration snippet');
  const readonlyValue = await snippet.inputValue();
  expect(readonlyValue).toMatch(/^\[mcp_servers\.threadpack\]/);
  expect(readonlyValue).toContain('"--project-id"');
  expect(readonlyValue).toContain(projectId!);
  expect(readonlyValue).toContain('"--read-only"');
  const readOnlyDownloadEvent = page.waitForEvent('download');
  await setupGuide.locator('[data-action="download-mcp-config"]').click();
  const readOnlyDownload = await readOnlyDownloadEvent;
  expect(readOnlyDownload.suggestedFilename()).toBe('threadpack-codex-mcp.toml');
  const readOnlyDownloadPath = testInfo.outputPath('threadpack-codex-read-only.toml');
  await readOnlyDownload.saveAs(readOnlyDownloadPath);
  const downloadedReadOnlyValue = await readFile(readOnlyDownloadPath, 'utf8');
  expect(downloadedReadOnlyValue).toBe(readonlyValue);
  expect(downloadedReadOnlyValue).not.toContain('A'.repeat(43));
  expect(readonlyValue).toContain('C:\\\\Project Data\\\\project-state.jsonl');

  await dialog.getByLabel('Optional metadata-only connection log').fill('C:\\Project Data\\threadpack-mcp-log.jsonl');
  const loggedValue = await snippet.inputValue();
  expect(loggedValue).toContain('"--connection-log"');
  expect(loggedValue).toContain('C:\\\\Project Data\\\\threadpack-mcp-log.jsonl');

  await dialog.getByLabel('Optional metadata-only connection log').fill('C:\\Project Data\\log.jsonl"\r\n[attacker]');
  const escapedValue = await snippet.inputValue();
  expect(escapedValue).toContain('log.jsonl\\" [attacker]');
  expect(escapedValue).not.toContain('\r\n[attacker]');
  await dialog.getByLabel('Optional metadata-only connection log').fill('C:\\Project Data\\threadpack-mcp-log.jsonl');

  await dialog.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await dialog.getByLabel('Client registry path').fill('C:\\Project Data\\mcp-clients.json');
  await dialog.getByLabel('Token environment variable').fill('PATH');
  expect(await snippet.inputValue()).toContain('Complete the client ID, registry path');
  await dialog.getByLabel('Token environment variable').fill('THREADPACK_CLIENT_TOKEN');
  await dialog.getByLabel('Allow candidate updates').check();
  const writableValue = await snippet.inputValue();
  expect(writableValue).toContain('"--client-id", "codex"');
  expect(writableValue).toContain('"--client-registry"');
  expect(writableValue).toContain('C:\\\\Project Data\\\\mcp-clients.json');
  expect(writableValue).toContain('"--allow-candidate-updates"');
  expect(writableValue).toContain('THREADPACK_CLIENT_TOKEN');
  expect(writableValue).not.toContain('A'.repeat(43));
  expect(writableValue).not.toContain('"env"');
  expect(writableValue).not.toContain('[mcp_servers.threadpack.env]');
  expect(writableValue).not.toContain('"--read-only"');

  await dialog.getByLabel('Embed the token in the generated client configuration').check();
  await expect(setupGuide).toContainText('downloaded file');
  expect(await snippet.inputValue()).toContain('Complete the client ID, registry path');
  await dialog.getByLabel('One-time client token').fill('A'.repeat(43));
  const embeddedValue = await snippet.inputValue();
  expect(embeddedValue).toContain('A'.repeat(43));
  expect(embeddedValue).toContain('[mcp_servers.threadpack.env]');
  const embeddedDownloadEvent = page.waitForEvent('download');
  await setupGuide.locator('[data-action="download-mcp-config"]').click();
  const embeddedDownload = await embeddedDownloadEvent;
  expect(embeddedDownload.suggestedFilename()).toBe('threadpack-codex-mcp.toml');
  const embeddedDownloadPath = testInfo.outputPath('threadpack-codex-authenticated.toml');
  await embeddedDownload.saveAs(embeddedDownloadPath);
  const downloadedEmbeddedValue = await readFile(embeddedDownloadPath, 'utf8');
  expect(downloadedEmbeddedValue).toBe(embeddedValue);
  expect(downloadedEmbeddedValue).toContain('A'.repeat(43));
  await dialog.getByLabel('Embed the token in the generated client configuration').uncheck();
  expect(await snippet.inputValue()).not.toContain('A'.repeat(43));
  const tokenClearedDownloadEvent = page.waitForEvent('download');
  await setupGuide.locator('[data-action="download-mcp-config"]').click();
  const tokenClearedDownload = await tokenClearedDownloadEvent;
  expect(tokenClearedDownload.suggestedFilename()).toBe('threadpack-codex-mcp.toml');
  const tokenClearedDownloadPath = testInfo.outputPath('threadpack-codex-token-cleared.toml');
  await tokenClearedDownload.saveAs(tokenClearedDownloadPath);
  expect(await readFile(tokenClearedDownloadPath, 'utf8')).not.toContain('A'.repeat(43));

  await dialog.getByLabel('Allow candidate updates').uncheck();
  await dialog.getByLabel('Allow task coordination').check();
  const taskValue = await snippet.inputValue();
  expect(taskValue).toContain('"--allow-task-coordination"');
  expect(taskValue).not.toContain('"--allow-candidate-updates"');

  await dialog.getByLabel('Client format').selectOption('workbuddy');
  const workbuddyExport = setupGuide.locator('[data-action="download-mcp-config"]');
  const workbuddyCopy = setupGuide.getByRole('button', { name: 'Copy snippet', exact: true });
  await expect(workbuddyExport).toBeDisabled();
  await expect(workbuddyCopy).toBeDisabled();
  await expect(snippet).toHaveValue(/Confirm WorkBuddy’s file\/workspace access is limited to this project/);
  const workbuddySafetyConfirmation = dialog.getByLabel('I have limited WorkBuddy file/workspace access to this project and disabled broad or full-drive access.');
  await workbuddySafetyConfirmation.check();
  await expect(workbuddyExport).toBeEnabled();
  await expect(workbuddyCopy).toBeEnabled();
  await expect(jsonMergeEntryCopy).toBeEnabled();
  const jsonValue = await snippet.inputValue();
  await jsonMergeEntryCopy.click();
  const copiedMergeEntry = await page.evaluate(() => (window as Window & { __threadpackClipboardText?: string }).__threadpackClipboardText ?? '');
  expect(JSON.parse(copiedMergeEntry)).toEqual({ threadpack: JSON.parse(jsonValue).mcpServers.threadpack });
  expect(JSON.parse(jsonValue).mcpServers.threadpack.command).toBe('C:\\Tools\\ThreadPack\\threadpack.cmd');
  const jsonArguments = JSON.parse(jsonValue).mcpServers.threadpack.args as string[];
  expect(jsonArguments).toContain('--project-id');
  expect(jsonArguments).toContain('--allow-task-coordination');
  expect(jsonArguments).toContain('workbuddy');
  expect(jsonArguments).toContain('--client-registry');
  expect(jsonArguments).toContain('THREADPACK_CLIENT_TOKEN');
  expect(JSON.parse(jsonValue).mcpServers.threadpack.env).toBeUndefined();
  expect(jsonValue).not.toContain('A'.repeat(43));
  const workbuddyDownloadEvent = page.waitForEvent('download');
  await setupGuide.locator('[data-action="download-mcp-config"]').click();
  const workbuddyDownload = await workbuddyDownloadEvent;
  expect(workbuddyDownload.suggestedFilename()).toBe('threadpack-workbuddy-mcp.json');
  const workbuddyDownloadPath = testInfo.outputPath('threadpack-workbuddy-mcp.json');
  await workbuddyDownload.saveAs(workbuddyDownloadPath);
  const downloadedWorkbuddyValue = await readFile(workbuddyDownloadPath, 'utf8');
  expect(JSON.parse(downloadedWorkbuddyValue)).toEqual(JSON.parse(jsonValue));
  expect(downloadedWorkbuddyValue).not.toContain('A'.repeat(43));
  for (const clientFormat of ['claude-code', 'generic']) {
    await dialog.getByLabel('Client format').selectOption(clientFormat);
    const clientConfiguration = JSON.parse(await snippet.inputValue()) as { mcpServers: { threadpack: { command: string; args: string[] } } };
    expect(clientConfiguration.mcpServers.threadpack.command).toBe('C:\\Tools\\ThreadPack\\threadpack.cmd');
    expect(clientConfiguration.mcpServers.threadpack.args).toContain('--project-id');
    expect(clientConfiguration.mcpServers.threadpack.args).toContain(projectId!);
    await expect(jsonMergeNotice).toBeVisible();
    await expect(jsonMergeEntryCopy).toBeEnabled();
    await jsonMergeEntryCopy.click();
    const copiedClientMergeEntry = await page.evaluate(() => (window as Window & { __threadpackClipboardText?: string }).__threadpackClipboardText ?? '');
    expect(JSON.parse(copiedClientMergeEntry)).toEqual({ threadpack: clientConfiguration.mcpServers.threadpack });
  }
  await dialog.getByLabel('Client format').selectOption('workbuddy');
  await expect(workbuddySafetyConfirmation).not.toBeChecked();
  await expect(workbuddyExport).toBeDisabled();
  await expect(workbuddyCopy).toBeDisabled();
  await expect(jsonMergeEntryCopy).toBeDisabled();
});

test('MCP activity panel summarizes selected log metadata without exposing raw client fields', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('MCP activity summary');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = page.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const panel = guide.locator('.mcp-observed-activity');
  await expect(panel).toContainText('does not show a current connection or authenticate a client');
  const timestamp = '2026-12-30T23:45:00.000Z';
  const log = [
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'server_started', timestamp },
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'client_initialize_received', timestamp,
      clientName: 'private-client-name', localClientPrincipalId: 'private-principal-id' },
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'tool_call', timestamp,
      toolName: 'threadpack_project_context', query: 'private query text', token: 'private-secret', path: 'D:\\private-project' },
  ].map(record => JSON.stringify(record)).join('\n') + '\n';
  await panel.getByLabel('Select a metadata log file', { exact: true }).setInputFiles({
    name: 'mcp-connection.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(log),
  });
  const summary = panel.getByRole('status');
  await expect(summary).toContainText('Tool call observed');
  await expect(summary.locator('time')).toHaveAttribute('datetime', timestamp);
  const visibleSummary = (await summary.textContent()) ?? '';
  for (const secret of ['private-client-name', 'private-principal-id', 'threadpack_project_context', 'private query text', 'private-secret', 'private-project']) {
    expect(visibleSummary).not.toContain(secret);
  }
});

test('MCP setup guide restores the saved client connection-log path for its project', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('MCP path persistence');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const setupGuide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const clientTarget = setupGuide.locator('.mcp-setup-fields').first().locator('select').nth(1);
  await clientTarget.selectOption('workbuddy');
  const connectionLogPath = 'D:\\ThreadPack\\client-activity.jsonl';
  const backupPath = 'D:\\ThreadPack\\saved-project-backup.jsonl';
  await setupGuide.getByLabel('Full shared backup path', { exact: true }).fill(backupPath);
  await setupGuide.getByLabel('Optional metadata-only connection log', { exact: true }).fill(connectionLogPath);
  const rememberBackupPath = setupGuide.getByLabel('Remember this backup path on this device', { exact: true });
  await expect(rememberBackupPath).not.toBeChecked();
  await expect.poll(() => page.evaluate(expectedPath => {
    for (let index = 0; index < localStorage.length; index++) {
      const raw = localStorage.getItem(localStorage.key(index) ?? '');
      if (!raw) continue;
      try {
        const value = JSON.parse(raw) as { desktopConfigPath?: unknown; connectionLogPath?: unknown; backupPath?: unknown };
        if (value.connectionLogPath === expectedPath) return value;
      } catch {
      }
    }
    return null;
  }, connectionLogPath)).toEqual({ desktopConfigPath: '', connectionLogPath });
  await rememberBackupPath.check();
  await expect.poll(() => page.evaluate(expectedPath => {
    for (let index = 0; index < localStorage.length; index++) {
      const raw = localStorage.getItem(localStorage.key(index) ?? '');
      if (!raw) continue;
      try {
        const value = JSON.parse(raw) as { backupPath?: unknown; rememberBackupPath?: unknown };
        if (value.rememberBackupPath === true && value.backupPath === expectedPath) return value;
      } catch {
      }
    }
    return null;
  }, backupPath)).toEqual({ desktopConfigPath: '', connectionLogPath, rememberBackupPath: true, backupPath });

  await page.reload();
  const reopenedDialog = await openProjects(page);
  await reopenedDialog.locator(`.project-list-item[data-project-id="${projectId}"]`).click();
  await reopenedDialog.getByText('MCP client setup guide', { exact: true }).click();
  await expect(reopenedDialog.locator('.mcp-setup-guide:not(.mcp-client-manager)')
    .locator('.mcp-setup-fields').first().locator('select').nth(1)).toHaveValue('workbuddy');
  await expect(reopenedDialog.locator('.mcp-setup-guide:not(.mcp-client-manager)')
    .getByLabel('Optional metadata-only connection log', { exact: true })).toHaveValue(connectionLogPath);
  const reopenedSetupGuide = reopenedDialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await expect(reopenedSetupGuide.getByLabel('Full shared backup path', { exact: true })).toHaveValue(backupPath);
  await expect(reopenedSetupGuide.getByLabel('Remember this backup path on this device', { exact: true })).toBeChecked();
});

test('desktop MCP setup guide probes only read-only project reachability and sanitizes its receipt', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: { backupPath: string; projectId: string }[] = [];
    const windowWithProbe = window as Window & {
      __desktopProbeCalls?: typeof calls;
      threadpackHost?: Record<string, unknown>;
    };
    windowWithProbe.__desktopProbeCalls = calls;
    windowWithProbe.threadpackHost = {
      getManagedMcpProbeAvailability: async () => ({ status: 'available', managedMcpProbeAvailable: true }),
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      probeDesktopMcp: async (backupPath: string, projectId: string) => {
        calls.push({ backupPath, projectId });
        if (calls.length > 1) throw new Error('PRIVATE_PATH_AND_CONTEXT_SENTINEL');
        return { status: 'ready', projectId, sourceVersion: 'a'.repeat(64), readOnly: true, externalClientIdentityVerified: false };
      },
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Desktop MCP probe project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('MCP launch mode').selectOption('desktop');
  const backup = guide.getByLabel('Full shared backup path');
  await expect(guide.getByRole('button', { name: 'Test packaged MCP (read-only)', exact: true })).toBeDisabled();
  const backupPath = 'C:\\Project Data\\shared project.jsonl';
  await backup.fill(backupPath);
  const probeButton = guide.locator('button[data-action="probe-desktop-mcp"]');
  await expect(probeButton).toBeEnabled();
  await probeButton.click();
  const status = guide.locator('.mcp-desktop-probe-status');
  await expect(probeButton).toHaveAttribute('data-state', 'ready');
  await expect(status).toContainText('Read-only MCP handshake succeeded for this project.');
  await expect(status).toContainText('Snapshot aaaaaaaaaaaaaaaa');
  await expect(status).not.toContainText(backupPath);
  await expect(status).not.toContainText('PRIVATE_PATH_AND_CONTEXT_SENTINEL');
  expect(await page.evaluate(() => (window as Window & { __desktopProbeCalls?: { backupPath: string; projectId: string }[] })
    .__desktopProbeCalls)).toEqual([{ backupPath, projectId }]);

  await backup.fill('C:\\Project Data\\different project.jsonl');
  await expect(status).toHaveCount(0);
  await probeButton.click();
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveText('The packaged MCP check could not read this project backup. Verify the path and project ID.');
  await expect(guide.locator('.mcp-desktop-probe-status')).not.toContainText('PRIVATE_PATH_AND_CONTEXT_SENTINEL');
  await dialog.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await dialog.getByLabel('Client registry path').fill('C:\\Project Data\\mcp-clients.json');
  await expect(probeButton).toBeDisabled();
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
});

test('desktop MCP setup guide checks a local client config without disclosing secrets', async ({ page }) => {
  await page.addInitScript(() => {
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>; __configCheckCalls?: unknown[][] };
    windowWithHost.__configCheckCalls = [];
    windowWithHost.threadpackHost = {
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\\\ThreadPack\\\\ThreadPack.exe',
        argsPrefix: ['C:\\\\ThreadPack\\\\resources\\\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      checkMcpClientConfig: async (...args: unknown[]) => { windowWithHost.__configCheckCalls!.push(args); return {
        status: 'ready', format: 'json', state: 'protected', entryState: 'arguments-match',
        commandPresent: true, embeddedToken: true, readyForCurrentProcess: true,
        configPath: 'PRIVATE_CONFIG_PATH', token: 'PRIVATE_TOKEN',
        connectionLog: { state: 'ready', bytes: 99, observation: {
          lastObservedAt: '2026-12-23T10:00:00.000Z', clientName: 'WorkBuddy', clientVersion: '5.11.3',
          protocolVersion: '2024-11-05', declaredCapabilities: ['tools'], methods: ['initialize', 'tools/call'],
          toolNames: ['threadpack_project_context'],
        } },
      }; },
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Desktop config check project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('MCP launch mode').selectOption('desktop');
  await guide.getByLabel('Full shared backup path').fill('C:\\\\Project Data\\\\config-check.jsonl');
  const checkButton = guide.locator('button[data-action="check-mcp-client-config"]');
  await guide.getByLabel('Client config path (optional)').fill('C:/Project Data/workbuddy.toml');
  await guide.getByLabel('Optional metadata-only connection log').fill('C:/Project Data/client-events.jsonl');
  await expect(checkButton).toBeEnabled();
  await checkButton.click();
  const status = guide.locator('.mcp-desktop-probe-status:not(.mcp-connection-log-status)');
  await expect(status).toContainText('Local config check: json · protected · arguments-match · ready');
  await expect(status).not.toContainText('PRIVATE_CONFIG_PATH');
  await expect(status).not.toContainText('PRIVATE_TOKEN');
  expect(await page.evaluate(() => (window as Window & { __configCheckCalls?: unknown[][] }).__configCheckCalls))
    .toHaveLength(1);
  expect((await page.evaluate(() => (window as Window & { __configCheckCalls?: unknown[][] }).__configCheckCalls))?.[0]?.[2])
    .toBe('C:/Project Data/workbuddy.toml');
  expect((await page.evaluate(() => (window as Window & { __configCheckCalls?: unknown[][] }).__configCheckCalls))?.[0]?.[3])
    .toBe('C:/Project Data/client-events.jsonl');
  await expect(guide.locator('.mcp-connection-log-status'))
    .toContainText('Unverified client-declared metadata: WorkBuddy 5.11.3');
  await expect(guide.locator('.mcp-connection-log-status')).toContainText('threadpack_project_context');
  await dialog.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await expect(checkButton).toBeDisabled();
});

test('desktop MCP setup guide ignores a config receipt after its inspected paths change', async ({ page }) => {
  await page.addInitScript(() => {
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>; __resolveConfigCheck?: (receipt: unknown) => void };
    windowWithHost.threadpackHost = {
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      checkMcpClientConfig: async () => new Promise<unknown>(resolve => { windowWithHost.__resolveConfigCheck = resolve; }),
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Config check stale response project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('MCP launch mode').selectOption('desktop');
  await guide.getByLabel('Full shared backup path').fill('C:\\Project Data\\config-check.jsonl');
  const configPath = guide.getByLabel('Client config path (optional)');
  await configPath.fill('C:/Project Data/old-client.json');
  const checkButton = guide.locator('button[data-action="check-mcp-client-config"]');
  await checkButton.click();
  await expect(checkButton).toHaveAttribute('data-state', 'checking');
  await configPath.fill('C:/Project Data/new-client.json');
  await expect(checkButton).toHaveAttribute('data-state', 'idle');
  await page.evaluate(() => {
    const windowWithHost = window as Window & { __resolveConfigCheck?: (receipt: unknown) => void };
    windowWithHost.__resolveConfigCheck?.({ status: 'ready', format: 'json', state: 'protected', entryState: 'arguments-match',
      commandPresent: true, embeddedToken: false, readyForCurrentProcess: true,
      connectionLog: { state: 'new', bytes: 0, observation: null } });
  });
  await page.waitForTimeout(50);
  await expect(checkButton).toHaveAttribute('data-state', 'idle');
  await expect(guide.locator('.mcp-desktop-probe-status:not(.mcp-connection-log-status)')).toHaveCount(0);
});

for (const detection of ['installed', 'manual-cli', 'unavailable', 'failure'] as const) {
  test(`MCP setup launch detection handles ${detection} safely`, async ({ page }) => {
    await page.addInitScript(() => {
      const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>;
        __resolveLaunch?: (configuration: unknown) => void; __rejectLaunch?: (reason: Error) => void };
      windowWithHost.threadpackHost = {
        getMcpLaunchConfiguration: () => new Promise<unknown>((resolve, reject) => {
          windowWithHost.__resolveLaunch = resolve;
          windowWithHost.__rejectLaunch = reject;
        }),
      };
    });
    await page.goto('/');
    const dialog = await openProjects(page);
    await dialog.getByLabel('Project name', { exact: true }).fill(`Runtime detection ${detection}`);
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
    await dialog.getByText('MCP client setup guide', { exact: true }).click();
    const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
    const launchMode = guide.getByLabel('MCP launch mode');
    const snippet = guide.getByLabel('Configuration snippet', { exact: true });
    const downloadButton = guide.locator('button[data-action="download-mcp-config"]');
    await guide.getByLabel('Full shared backup path', { exact: true }).fill('C:/Projects/shared.jsonl');
    await expect(launchMode).toHaveValue('desktop');
    await expect(downloadButton).toBeDisabled();
    await expect(snippet).toHaveValue('');
    await expect(guide.locator('.mcp-setup-steps')).toContainText('No separate Node.js or ThreadPack CLI installation is needed.');
    if (detection === 'manual-cli') await launchMode.selectOption('cli');
    await page.evaluate(async detection => {
      const windowWithHost = window as Window & { __resolveLaunch?: (configuration: unknown) => void; __rejectLaunch?: (reason: Error) => void };
      if (detection === 'failure') windowWithHost.__rejectLaunch?.(new Error('PRIVATE_RUNTIME_DETECTION_FAILURE'));
      else windowWithHost.__resolveLaunch?.(detection === 'unavailable' ? null : { command: 'C:/ThreadPack/ThreadPack.exe',
        argsPrefix: ['C:/ThreadPack/resources/mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } });
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }, detection);
    await expect(launchMode).toHaveValue(detection === 'installed' ? 'desktop' : 'cli');
    await expect(downloadButton).toBeEnabled();
    await expect(snippet).toHaveValue(/--read-only/);
    if (detection === 'installed') {
      expect(await snippet.inputValue()).toContain('command = "C:/ThreadPack/ThreadPack.exe"');
      await expect(snippet).toHaveValue(/ELECTRON_RUN_AS_NODE/);
      await expect(guide.locator('.mcp-setup-steps')).not.toContainText('Install the ThreadPack CLI');
    } else {
      await expect(snippet).toHaveValue(/command = "threadpack"/);
      await expect(snippet).not.toHaveValue(/ELECTRON_RUN_AS_NODE/);
      await expect(guide.locator('.mcp-setup-steps')).toContainText('Install the ThreadPack CLI');
    }
    if (detection === 'unavailable' || detection === 'failure') {
      await expect(launchMode.locator('option[value="desktop"]')).toHaveCount(0);
      await expect(guide).toContainText('The desktop MCP launch configuration is unavailable. Use the CLI mode.');
    }
    await expect(guide).not.toContainText('PRIVATE_RUNTIME_DETECTION_FAILURE');
  });
}

test('MCP launch mode remembers an explicit CLI choice per project and client', async ({ page }) => {
  await page.addInitScript(() => {
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown> };
    windowWithHost.threadpackHost = {
      getMcpLaunchConfiguration: async () => ({ command: 'C:/ThreadPack/ThreadPack.exe',
        argsPrefix: ['C:/ThreadPack/resources/mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
    };
  });
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Per-client MCP launch mode');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  let guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const launchMode = guide.getByLabel('MCP launch mode');
  const clientTarget = guide.locator('.mcp-setup-fields').first().locator('select').nth(1);
  await expect(launchMode).toHaveValue('desktop');
  await clientTarget.selectOption('workbuddy');
  await expect(launchMode).toHaveValue('desktop');
  await launchMode.selectOption('cli');
  await expect(launchMode).toHaveValue('cli');
  await page.reload();
  dialog = await openProjects(page);
  await dialog.locator('.project-list-item').filter({ hasText: 'Per-client MCP launch mode' }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const reopenedLaunchMode = guide.getByLabel('MCP launch mode');
  const reopenedClientTarget = guide.locator('.mcp-setup-fields').first().locator('select').nth(1);
  await expect(reopenedClientTarget).toHaveValue('workbuddy');
  await expect(reopenedLaunchMode).toHaveValue('cli');
  await reopenedClientTarget.selectOption('codex');
  await expect(reopenedLaunchMode).toHaveValue('desktop');
  await reopenedClientTarget.selectOption('workbuddy');
  await expect(reopenedLaunchMode).toHaveValue('cli');
});

for (const operation of ['config', 'probe'] as const) {
  test(`desktop MCP ${operation} retries ignore old receipts after an A-to-B-to-A path change`, async ({ page }) => {
    await page.addInitScript(() => {
      type PendingCheck = { projectId: string; resolve: (receipt: unknown) => void; reject: (reason: Error) => void };
      const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>; __pendingLocalMcpChecks?: PendingCheck[] };
      windowWithHost.__pendingLocalMcpChecks = [];
      const queueCheck = (projectId: string) => new Promise<unknown>((resolve, reject) => {
        windowWithHost.__pendingLocalMcpChecks!.push({ projectId, resolve, reject });
      });
      windowWithHost.threadpackHost = {
        getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
          argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
        checkMcpClientConfig: async (_backupPath: string, projectId: string) => queueCheck(projectId),
        probeDesktopMcp: async (_backupPath: string, projectId: string) => queueCheck(projectId),
      };
    });
    await page.goto('/');
    const dialog = await openProjects(page);
    await dialog.getByLabel('Project name', { exact: true }).fill(`Desktop ${operation} retry project`);
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
    await dialog.getByText('MCP client setup guide', { exact: true }).click();
    const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
    await guide.getByLabel('MCP launch mode').selectOption('desktop');
    const backupPath = guide.getByLabel('Full shared backup path', { exact: true });
    const originalPath = 'C:/Project Data/original.jsonl';
    await backupPath.fill(originalPath);
    const button = guide.locator(operation === 'config'
      ? 'button[data-action="check-mcp-client-config"]' : 'button[data-action="probe-desktop-mcp"]');
    await button.click();
    await expect(button).toHaveAttribute('data-state', 'checking');
    await backupPath.fill('C:/Project Data/other.jsonl');
    await expect(button).toHaveAttribute('data-state', 'idle');
    await backupPath.fill(originalPath);
    await expect(button).toHaveAttribute('data-state', 'idle');
    await button.click();
    await expect(button).toHaveAttribute('data-state', 'checking');

    async function settleCheck(requestIndex: number, outcome: 'ready' | 'failed') {
      await page.evaluate(async ({ requestIndex, outcome, operation }) => {
        type PendingCheck = { projectId: string; resolve: (receipt: unknown) => void; reject: (reason: Error) => void };
        const request = (window as Window & { __pendingLocalMcpChecks?: PendingCheck[] }).__pendingLocalMcpChecks?.[requestIndex];
        if (!request) throw new Error('Missing pending local MCP check');
        if (outcome === 'failed') request.reject(new Error('PRIVATE_OLD_CHECK_FAILURE'));
        else request.resolve(operation === 'config'
          ? { status: 'ready', format: 'json', state: 'protected', entryState: 'arguments-match', readyForCurrentProcess: true,
            connectionLog: { state: 'new', bytes: 0, observation: null } }
          : { status: 'ready', projectId: request.projectId, sourceVersion: 'c'.repeat(64), readOnly: true, externalClientIdentityVerified: false });
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }, { requestIndex, outcome, operation });
    }

    await settleCheck(0, 'ready');
    await expect(button).toHaveAttribute('data-state', 'checking');
    await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
    await settleCheck(1, 'failed');
    await expect(button).toHaveAttribute('data-state', 'failed');
    await expect(guide).not.toContainText('PRIVATE_OLD_CHECK_FAILURE');
    await button.click();
    await expect(button).toHaveAttribute('data-state', 'checking');
    await settleCheck(2, 'ready');
    await expect(button).toHaveAttribute('data-state', 'ready');
    await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(1);
  });
}

test('desktop MCP setup guide probes the managed authenticated launcher and reports snapshot continuation', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: unknown[][] = [];
    let probeNumber = 0;
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>; __managedProbeCalls?: unknown[][] };
    windowWithHost.__managedProbeCalls = calls;
    windowWithHost.threadpackHost = {
      getManagedMcpProbeAvailability: async () => ({ status: 'available', managedMcpProbeAvailable: true }),
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      probeManagedMcpClient: async (...args: unknown[]) => {
        calls.push(args);
        probeNumber++;
        if (probeNumber === 4) throw new Error('The local path C:\\private\\backup.jsonl and PRIVATE_TOKEN must not be exposed. TP-MCP-PROBE-REGISTRY');
        return { status: 'ready', projectId: args[1], sourceVersion: probeNumber === 2 ? 'b'.repeat(64) : 'a'.repeat(64),
          sourceChanged: probeNumber === 1 ? null : true, permissions: { candidateUpdates: args[5], taskCoordination: args[6] },
          localClientPrincipalAuthenticated: true, externalClientIdentityVerified: false, expectedConfirmed: null,
          expectedTaskAvailable: args[9] ? true : null, expectedTaskFingerprints: null,
          backupPath: 'PRIVATE_BACKUP_PATH', token: 'PRIVATE_TOKEN', facts: ['PRIVATE_FACT'] };
      },
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Managed client probe project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const backupPath = 'C:\\Project Data\\managed-client.jsonl';
  await guide.getByLabel('Full shared backup path').fill(backupPath);
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  const registryPath = 'C:\\Users\\owner\\.threadpack-mcp\\portable\\clients.json';
  await guide.getByLabel('Registered client ID').fill('workbuddy');
  await guide.getByLabel('Client registry path').fill(registryPath);
  await guide.getByLabel('Token environment variable').fill('THREADPACK_CLIENT_TOKEN');
  const probeButton = guide.locator('button[data-action="probe-managed-mcp-client"]');
  await expect(probeButton).toBeEnabled();
  await probeButton.click();
  const status = guide.locator('.mcp-desktop-probe-status');
  await expect(status).toContainText('Local client authenticated and read snapshot aaaaaaaaaaaaaaaa (initial snapshot; no fact assertion requested; no task assertion requested).');
  await expect(status).toContainText('External client identity remains unverified.');
  await expect(status).not.toContainText(registryPath);
  await expect(status).not.toContainText('PRIVATE_');
  await probeButton.click();
  await expect(status).toContainText('Local client authenticated and read snapshot bbbbbbbbbbbbbbbb (snapshot advanced since the prior probe; no fact assertion requested; no task assertion requested).');
  await probeButton.click();
  await expect(status).toContainText('Local client authenticated and read snapshot aaaaaaaaaaaaaaaa (snapshot advanced since the prior probe; no fact assertion requested; no task assertion requested).');
  const calls = await page.evaluate(() => (window as Window & { __managedProbeCalls?: unknown[][] }).__managedProbeCalls);
  expect(calls).toEqual([
    [backupPath, projectId, 'workbuddy', registryPath, 'THREADPACK_CLIENT_TOKEN', false, false, undefined, undefined, undefined, false],
    [backupPath, projectId, 'workbuddy', registryPath, 'THREADPACK_CLIENT_TOKEN', false, false, 'a'.repeat(64), undefined, undefined, false],
    [backupPath, projectId, 'workbuddy', registryPath, 'THREADPACK_CLIENT_TOKEN', false, false, 'b'.repeat(64), undefined, undefined, false],
  ]);
  await probeButton.click();
  await expect(probeButton).toHaveAttribute('data-state', 'failed');
  await expect(status).toContainText('TP-MCP-PROBE-REGISTRY');
  await expect(status).not.toContainText('C:\\private\\backup.jsonl');
  await expect(status).not.toContainText('PRIVATE_TOKEN');
});

test('CLI managed MCP probe verifies a selected authenticated fact and rejects a mismatched receipt', async ({ page }) => {
  const confirmedStatement = 'The local MCP client must read the confirmed project snapshot.';
  await page.addInitScript(() => {
    const calls: unknown[][] = [];
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>; __managedProbeCalls?: unknown[][] };
    windowWithHost.__managedProbeCalls = calls;
    windowWithHost.threadpackHost = {
      getManagedMcpProbeAvailability: async () => ({ status: 'available', managedMcpProbeAvailable: true }),
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      probeManagedMcpClient: async (...args: unknown[]) => {
        calls.push(args);
        return { status: 'ready', projectId: args[1], sourceVersion: 'd'.repeat(64),
          sourceChanged: args[7] ? false : null, permissions: { candidateUpdates: args[5], taskCoordination: args[6] },
          localClientPrincipalAuthenticated: true, externalClientIdentityVerified: false,
          expectedConfirmed: calls.length === 1, expectedTaskAvailable: args[9] ? true : null, expectedTaskFingerprints: null, backupPath: 'PRIVATE_BACKUP_PATH',
          token: 'PRIVATE_TOKEN', facts: ['PRIVATE_FACT'] };
      },
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Confirmed fact CLI probe project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await setupLocalProjectTrust(page, dialog);
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const memoryForm = dialog.locator('.memory-form');
  await memoryForm.locator('select').nth(0).selectOption('constraint');
  await memoryForm.locator('input').nth(0).fill('MCP snapshot');
  await memoryForm.locator('textarea').nth(0).fill(confirmedStatement);
  await memoryForm.locator('select').nth(1).selectOption('user');
  await memoryForm.getByRole('button', { name: 'Confirm and save', exact: true }).click();
  const confirmedFact = dialog.locator('.memory-fact.confirmed').filter({ hasText: confirmedStatement });
  await expect(confirmedFact).toContainText('Signed by this project’s local trusted key');
  const confirmedFactId = await confirmedFact.getAttribute('data-memory-fact-id');
  expect(confirmedFactId).toBeTruthy();

  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('MCP launch mode').selectOption('cli');
  const backupPath = 'C:\\Project Data\\confirmed-fact-cli-probe.jsonl';
  const registryPath = 'C:\\Users\\owner\\.threadpack-mcp\\portable\\clients.json';
  await guide.getByLabel('Full shared backup path').fill(backupPath);
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await guide.getByLabel('Registered client ID').fill('workbuddy');
  await guide.getByLabel('Client registry path').fill(registryPath);
  await guide.getByLabel('Token environment variable').fill('THREADPACK_CLIENT_TOKEN');
  const expectedFactSelector = guide.getByRole('combobox', { name: 'Expected confirmed fact (optional)', exact: true });
  await expect(expectedFactSelector.locator('option')).toHaveCount(2);
  await expectedFactSelector.selectOption({ label: 'constraint · MCP snapshot' });
  expect(await expectedFactSelector.inputValue()).toBe(confirmedFactId);

  const probeButton = guide.locator('button[data-action="probe-managed-mcp-client"]');
  await expect(probeButton).toBeEnabled();
  await probeButton.click();
  const status = guide.locator('.mcp-desktop-probe-status');
  await expect(probeButton).toHaveAttribute('data-state', 'ready');
  await expect(status).toContainText('Local client authenticated and read snapshot dddddddddddddddd (initial snapshot; selected fact is confirmed in the snapshot).');
  await expect(status).not.toContainText(backupPath);
  await expect(status).not.toContainText('PRIVATE_');
  await expect(status).not.toContainText(confirmedStatement);
  await expect(status).not.toContainText(confirmedFactId!);

  await probeButton.click();
  await expect(probeButton).toHaveAttribute('data-state', 'failed');
  await expect(status).toHaveText('The managed MCP launcher could not complete a read-only probe.');
  const calls = await page.evaluate(() => (window as Window & { __managedProbeCalls?: unknown[][] }).__managedProbeCalls);
  expect(calls).toEqual([
    [backupPath, projectId, 'workbuddy', registryPath, 'THREADPACK_CLIENT_TOKEN', false, false, undefined, confirmedFactId, undefined, false],
    [backupPath, projectId, 'workbuddy', registryPath, 'THREADPACK_CLIENT_TOKEN', false, false, 'd'.repeat(64), confirmedFactId, undefined, false],
  ]);
});

test('CLI managed MCP probe resumes a validated local snapshot cursor', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: unknown[][] = [];
    const windowWithHost = window as Window & { threadpackHost?: Record<string, unknown>; __managedProbeCalls?: unknown[][] };
    windowWithHost.__managedProbeCalls = calls;
    windowWithHost.threadpackHost = {
      getManagedMcpProbeAvailability: async () => ({ status: 'available', managedMcpProbeAvailable: true }),
      probeManagedMcpClient: async (...args: unknown[]) => {
        calls.push(args);
        return { status: 'ready', projectId: args[1], sourceVersion: 'f'.repeat(64),
          sourceChanged: typeof args[7] === 'string' ? args[7] !== 'f'.repeat(64) : null,
          permissions: { candidateUpdates: args[5], taskCoordination: args[6] },
          localClientPrincipalAuthenticated: true, externalClientIdentityVerified: false, expectedConfirmed: null,
          expectedTaskAvailable: args[9] ? true : null, expectedTaskFingerprints: null };
      },
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Persisted managed probe cursor project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await page.evaluate(id => localStorage.setItem('threadpack:mcp-probe:v1:' + id + ':workbuddy', 'e'.repeat(64)), projectId);
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('Full shared backup path').fill('C:\\Project Data\\cursor.jsonl');
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await guide.getByLabel('Registered client ID').fill('workbuddy');
  await guide.getByLabel('Client registry path').fill('C:\\Users\\owner\\.threadpack-mcp\\portable\\clients.json');
  await guide.getByLabel('Token environment variable').fill('THREADPACK_CLIENT_TOKEN');
  const probeButton = guide.locator('button[data-action="probe-managed-mcp-client"]');
  await probeButton.click();
  const status = guide.locator('.mcp-desktop-probe-status');
  await expect(status).toContainText('Local client authenticated and read snapshot ffffffffffffffff (snapshot advanced since the prior probe; no fact assertion requested; no task assertion requested).');
  const recordedCalls = await page.evaluate(() => (window as Window & { __managedProbeCalls?: unknown[][] }).__managedProbeCalls);
  expect(recordedCalls).toEqual([[
    'C:\\Project Data\\cursor.jsonl', projectId, 'workbuddy', 'C:\\Users\\owner\\.threadpack-mcp\\portable\\clients.json',
    'THREADPACK_CLIENT_TOKEN', false, false, 'e'.repeat(64), undefined, undefined, false,
  ]]);
  expect(await page.evaluate(id => localStorage.getItem('threadpack:mcp-probe:v1:' + id + ':workbuddy'), projectId)).toBe('f'.repeat(64));
});

test('managed MCP probe asserts one unfinished confirmed task without revealing its contents', async ({ page }) => {
  const taskStatement = 'Resume the protected local task from its saved evidence anchor.';
  await page.addInitScript(() => {
    const calls: unknown[][] = [];
    let taskProbeCount = 0;
    const hostWindow = window as Window & { threadpackHost?: Record<string, unknown>; __taskProbeCalls?: unknown[][] };
    hostWindow.__taskProbeCalls = calls;
    hostWindow.threadpackHost = {
      getManagedMcpProbeAvailability: async () => ({ status: 'available', managedMcpProbeAvailable: true }),
      probeManagedMcpClient: async (...args: unknown[]) => {
        calls.push(args);
        taskProbeCount++;
        return { status: 'ready', projectId: args[1], sourceVersion: '9'.repeat(64),
          sourceChanged: typeof args[7] === 'string' ? false : null, expectedConfirmed: null, expectedTaskAvailable: args[9] ? true : null,
          expectedTaskFingerprints: args[9] && taskProbeCount < 3
            ? { messageFingerprint: 'a'.repeat(64), revisionFingerprint: 'b'.repeat(64), quoteFingerprint: 'c'.repeat(64) } : null,
          permissions: { candidateUpdates: args[5], taskCoordination: args[6] },
          localClientPrincipalAuthenticated: true, externalClientIdentityVerified: false,
          taskStatement: 'PRIVATE_TASK_STATEMENT', backupPath: 'PRIVATE_BACKUP_PATH', token: 'PRIVATE_TOKEN' };
      },
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Task probe project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  if (!projectId) throw new Error('The managed task probe project ID was not rendered.');
  await setupLocalProjectTrust(page, dialog);
  await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  const form = dialog.locator('.memory-form');
  await form.locator('select').nth(0).selectOption('task');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('input').nth(0).fill('Backup continuity');
  await form.locator('textarea').nth(0).fill(taskStatement);
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Confirm and save', exact: true }).click();
  const taskFact = dialog.locator('.memory-fact.confirmed').filter({ hasText: taskStatement });
  await expect(taskFact).toContainText('Signed by this project’s local trusted key');
  const taskId = await taskFact.getAttribute('data-memory-fact-id');
  if (!taskId) throw new Error('The confirmed task ID was not rendered.');
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const backupPath = 'C:\Project Data\task-probe.jsonl';
  const registryPath = 'C:\Users\owner\.threadpack-mcp\portable\clients.json';
  await guide.getByLabel('Full shared backup path').fill(backupPath);
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await guide.getByLabel('Registered client ID').fill('workbuddy');
  await guide.getByLabel('Client registry path').fill(registryPath);
  await guide.getByLabel('Token environment variable').fill('THREADPACK_CLIENT_TOKEN');
  const taskSelector = guide.getByRole('combobox', { name: 'Expected task (optional)', exact: true });
  await expect(taskSelector.locator('option')).toHaveCount(2);
  await taskSelector.selectOption({ label: 'task · Backup continuity · in-progress' });
  expect(await taskSelector.inputValue()).toBe(taskId);
  await guide.getByLabel('Require an active claim for this configured client', { exact: true }).check();
  const probe = guide.locator('button[data-action="probe-managed-mcp-client"]');
  await probe.click();
  const status = guide.locator('.mcp-desktop-probe-status');
  await expect(probe).toHaveAttribute('data-state', 'ready');
  await expect(status).toContainText('selected task has an active claim for this client · message fingerprint aaaaaaaaaaaa · first local anchor comparison');
  await expect(status).not.toContainText(taskStatement);
  await expect(status).not.toContainText('a'.repeat(64));
  await expect(status).not.toContainText('PRIVATE_');
  await expect(status).not.toContainText(backupPath);
  await probe.click();
  await expect(status).toContainText('selected task has an active claim for this client · message fingerprint aaaaaaaaaaaa · matches prior local anchor');
  await probe.click();
  await expect(status).toContainText('selected task has an active claim for this client · no bound message anchor · differs from prior local anchor');
  const calls = await page.evaluate(() => (window as Window & { __taskProbeCalls?: unknown[][] }).__taskProbeCalls);
  const expectedCall = [backupPath, await dialog.locator('.project-list-item').getAttribute('data-project-id'),
    'workbuddy', registryPath, 'THREADPACK_CLIENT_TOKEN', false, false, undefined, undefined, taskId, true];
  expect(calls).toEqual([expectedCall, [...expectedCall.slice(0, 7), '9'.repeat(64), ...expectedCall.slice(8)],
    [...expectedCall.slice(0, 7), '9'.repeat(64), ...expectedCall.slice(8)]]);

  await page.reload();
  const resumedDialog = await openProjects(page);
  await resumedDialog.getByText('MCP client setup guide', { exact: true }).click();
  const resumedGuide = resumedDialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await resumedGuide.getByLabel('Full shared backup path').fill(backupPath);
  await resumedGuide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await resumedGuide.getByLabel('Registered client ID').fill('workbuddy');
  await resumedGuide.getByLabel('Client registry path').fill(registryPath);
  await resumedGuide.getByLabel('Token environment variable').fill('THREADPACK_CLIENT_TOKEN');
  await resumedGuide.getByRole('combobox', { name: 'Expected task (optional)', exact: true })
    .selectOption({ label: 'task · Backup continuity · in-progress' });
  await resumedGuide.getByLabel('Require an active claim for this configured client', { exact: true }).check();
  await resumedGuide.locator('button[data-action="probe-managed-mcp-client"]').click();
  await expect(resumedGuide.locator('.mcp-desktop-probe-status'))
    .toContainText('message fingerprint aaaaaaaaaaaa · differs from prior local anchor');

  await page.evaluate(({ id, selectedTaskId }) => localStorage.setItem(
    ['threadpack:mcp-task-anchor:v1', id, 'workbuddy', selectedTaskId].map(encodeURIComponent).join(':'), 'x'.repeat(1024)),
  { id: projectId, selectedTaskId: taskId });
  await resumedGuide.locator('button[data-action="probe-managed-mcp-client"]').click();
  await expect(resumedGuide.locator('.mcp-desktop-probe-status'))
    .toContainText('message fingerprint aaaaaaaaaaaa · first local anchor comparison');
  await resumedGuide.locator('button[data-action="forget-task-anchor-cursor"]').click();
  await expect(resumedGuide.locator('.mcp-task-cursor-status')).toContainText('Local task comparison was forgotten');
  const cursorKey = ['threadpack:mcp-task-anchor:v1', projectId, 'workbuddy', taskId].map(encodeURIComponent).join(':');
  expect(await page.evaluate(key => localStorage.getItem(key), cursorKey)).toBeNull();
  await resumedGuide.locator('button[data-action="probe-managed-mcp-client"]').click();
  await expect(resumedGuide.locator('.mcp-desktop-probe-status'))
    .toContainText('no bound message anchor · first local anchor comparison');
});

test('desktop MCP setup guide discards a delayed managed-client probe after settings change', async ({ page }) => {
  await page.addInitScript(() => {
    const windowWithHost = window as Window & {
      threadpackHost?: Record<string, unknown>;
      __finishManagedProbe?: () => void;
    };
    windowWithHost.threadpackHost = {
      getManagedMcpProbeAvailability: async () => ({ status: 'available', managedMcpProbeAvailable: true }),
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      probeManagedMcpClient: (backupPath: string, projectId: string, _clientId: string, _registryPath: string,
        _tokenEnvironment: string, candidateUpdates: boolean, taskCoordination: boolean) => new Promise(resolveProbe => {
        windowWithHost.__finishManagedProbe = () => resolveProbe({ status: 'ready', projectId, sourceVersion: 'c'.repeat(64),
          sourceChanged: null, permissions: { candidateUpdates, taskCoordination }, localClientPrincipalAuthenticated: true,
          externalClientIdentityVerified: false, backupPath, token: 'PRIVATE_TOKEN_SENTINEL' });
      }),
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Stale managed client probe project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('MCP launch mode').selectOption('desktop');
  await guide.getByLabel('Full shared backup path').fill('C:\\Project Data\\stale-client-probe.jsonl');
  await guide.getByLabel('Authenticate this local MCP client', { exact: true }).check();
  await guide.getByLabel('Registered client ID').fill('workbuddy');
  await guide.getByLabel('Client registry path').fill('C:\\Users\\owner\\.threadpack-mcp\\portable\\clients.json');
  const probeButton = guide.locator('button[data-action="probe-managed-mcp-client"]');
  await probeButton.click();
  await expect(probeButton).toHaveAttribute('data-state', 'checking');
  await guide.getByLabel('Registered client ID').fill('codex');
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
  await guide.getByLabel('Registered client ID').fill('workbuddy');
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
  await page.evaluate(() => (window as Window & { __finishManagedProbe?: () => void }).__finishManagedProbe?.());
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
});

test('desktop MCP setup guide discards a delayed probe after its project settings change', async ({ page }) => {
  const failurePath = 'C:\\Project Data\\offline project.jsonl';
  await page.addInitScript(() => {
    const windowWithProbe = window as Window & {
      threadpackHost?: Record<string, unknown>;
      __finishDesktopProbe?: (fails: boolean) => void;
    };
    windowWithProbe.threadpackHost = {
      getMcpLaunchConfiguration: async () => ({ command: 'C:\\ThreadPack\\ThreadPack.exe',
        argsPrefix: ['C:\\ThreadPack\\resources\\mcp-server-cli.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } }),
      probeDesktopMcp: (backupPath: string, projectId: string) => new Promise((resolveProbe, rejectProbe) => {
        windowWithProbe.__finishDesktopProbe = fails => {
          if (fails) rejectProbe(new Error('private offline error'));
          else resolveProbe({ status: 'ready', projectId, sourceVersion: 'b'.repeat(64), readOnly: true, externalClientIdentityVerified: false, backupPath });
        };
      }),
    };
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Delayed desktop probe project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  await guide.getByLabel('MCP launch mode').selectOption('desktop');
  const backup = guide.getByLabel('Full shared backup path');
  await backup.fill('C:\\Project Data\\first project.jsonl');
  const probeButton = guide.locator('button[data-action="probe-desktop-mcp"]');
  await expect(probeButton).toBeEnabled();
  await probeButton.click();
  await expect(probeButton).toHaveAttribute('data-state', 'checking');
  await backup.fill('C:\\Project Data\\second project.jsonl');
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
  await page.evaluate(() => (window as Window & { __finishDesktopProbe?: (fails: boolean) => void }).__finishDesktopProbe?.(false));
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
  await backup.fill(failurePath);
  await probeButton.click();
  await expect(probeButton).toHaveAttribute('data-state', 'checking');
  await backup.fill('C:\\Project Data\\latest project.jsonl');
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
  await page.evaluate(() => (window as Window & { __finishDesktopProbe?: (fails: boolean) => void }).__finishDesktopProbe?.(true));
  await expect(guide.locator('.mcp-desktop-probe-status')).toHaveCount(0);
  await expect(probeButton).toHaveAttribute('data-state', 'idle');
});

test('MCP setup guide steps are localized and keyboard-operable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Localized MCP setup project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  const locales = [
    { label: 'English', dialog: 'Local project library', title: 'MCP client setup guide', heading: 'Apply and check this configuration', install: 'Install the ThreadPack CLI where the MCP client will run', paths: 'Choose a local backup path', apply: 'Copy the snippet into the selected client', check: 'Run threadpack mcp --check with the same options', download: 'Download config file' },
    { label: '简体中文', dialog: '本地项目库', title: 'MCP 客户端配置引导', heading: '应用并检查此配置', install: '在 MCP 客户端运行的设备上安装 ThreadPack CLI', paths: '选择本地备份路径', apply: '将配置片段复制到所选客户端', check: '使用相同参数运行 threadpack mcp --check', download: '下载配置文件' },
    { label: '日本語', dialog: 'ローカルプロジェクトライブラリ', title: 'MCP クライアント設定ガイド', heading: '設定の適用と確認', install: 'MCP クライアントを実行する環境に ThreadPack CLI をインストール', paths: 'ローカルバックアップのパスを選びます', apply: '生成した設定を選択したクライアントの MCP 設定にコピー', check: '同じオプションで threadpack mcp --check を実行します', download: '設定ファイルをダウンロード' },
    { label: 'Français', dialog: 'Bibliothèque de projets locale', title: 'Guide de configuration du client MCP', heading: 'Appliquer et vérifier cette configuration', install: 'Installez le CLI ThreadPack dans l’environnement où le client MCP s’exécutera', paths: 'Choisissez un chemin de sauvegarde local', apply: 'Copiez l’extrait dans la configuration MCP du client choisi', check: 'Exécutez threadpack mcp --check avec les mêmes options', download: 'Télécharger le fichier de configuration' },
    { label: 'Español', dialog: 'Biblioteca local de proyectos', title: 'Guía de configuración del cliente MCP', heading: 'Aplica y comprueba esta configuración', install: 'Instala ThreadPack CLI en el entorno donde se ejecutará el cliente MCP', paths: 'Elige una ruta local para la copia', apply: 'Copia el fragmento en la configuración MCP del cliente elegido', check: 'Ejecuta threadpack mcp --check con las mismas opciones', download: 'Descargar archivo de configuración' },
  ];

  for (const locale of locales) {
    await languagePicker.selectOption({ label: locale.label });
    dialog = page.getByRole('dialog', { name: locale.dialog, exact: true });
    const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
    const summary = guide.locator('summary');
    await expect(summary).toHaveText(locale.title);
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(guide).toHaveJSProperty('open', true);
    const instructions = guide.locator('.mcp-setup-steps');
    await expect(instructions.locator('h3')).toHaveText(locale.heading);
    const steps = instructions.locator('li');
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(0)).toContainText(locale.install);
    await expect(steps.nth(1)).toContainText(locale.paths);
    await expect(steps.nth(2)).toContainText(locale.apply);
    await expect(steps.nth(3)).toContainText(locale.check);
    await expect(guide.locator('[data-action="download-mcp-config"]')).toHaveText(locale.download);
    await expect(guide.locator('.mcp-setup-note').last()).toContainText('--client-config');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(guide).not.toHaveJSProperty('open', true);
  }
});

test('MCP setup guide reviews a bounded pasted check receipt without retaining private fields', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const testWindow = window as Window & { __copiedMcpCheckReceipt?: string };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => { testWindow.__copiedMcpCheckReceipt = text; },
    } });
  });
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('MCP check receipt review');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  const guide = dialog.locator('.mcp-setup-guide:not(.mcp-client-manager)');
  const receiptInput = guide.getByRole('textbox', { name: 'Paste local MCP check output (JSON)', exact: true });
  await receiptInput.fill(JSON.stringify({
    status: 'ready', transport: 'stdio', serverVersion: '1.7.2-rc.1',
    projectId: 'private-project-marker', filePath: 'private-path-marker',
    backup: { valid: true, bytes: 400, sessions: 2, facts: 3 },
    inbox: { state: 'valid', records: 1, path: 'private-inbox-marker' },
    access: { candidateUpdates: true, taskCoordination: false, localClientPrincipalAuthenticated: true,
      localClientPrincipalId: 'private-principal-marker', clientLabel: 'private-client-marker', token: 'private-token-marker' },
    tools: ['threadpack_project_context', 'private-tool-marker'],
    connectionLog: { observation: { clientName: 'private-name-marker' } },
  }));
  await guide.getByRole('button', { name: 'Review result', exact: true }).click();
  await expect(receiptInput).toHaveValue('');
  const summary = guide.locator('.mcp-check-result-summary');
  await expect(summary).toContainText('Pasted report: ready');
  await expect(summary).toContainText('1.7.2-rc.1');
  await expect(summary).toContainText('2 sessions');
  await expect(summary).toContainText('threadpack_project_context');
  await expect(summary).toContainText('ThreadPack local registered credential: authenticated');
  await expect(summary).toContainText('does not verify the external client account or user');
  await expect(summary).not.toContainText(/private-(project|path|inbox|principal|client|token|name|tool)-marker/);
  await guide.getByRole('button', { name: 'Copy redacted summary', exact: true }).click();
  await expect(guide.locator('.mcp-check-result-summary small[role="status"]')
    .filter({ hasText: 'Redacted summary copied.' })).toBeVisible();
  const copiedReadyReceipt = await page.evaluate(() => (window as Window & { __copiedMcpCheckReceipt?: string }).__copiedMcpCheckReceipt ?? '');
  expect(copiedReadyReceipt).not.toMatch(/private-(project|path|inbox|principal|client|token|name|tool)-marker/);
  expect(JSON.parse(copiedReadyReceipt).status).toBe('ready');
  await guide.locator('select').nth(1).selectOption('workbuddy');
  await expect(summary).toHaveCount(0);
  const backupPathInput = guide.getByLabel('Full shared backup path', { exact: true });
  await receiptInput.fill(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'BACKUP_NOT_FOUND', message: 'private backup path' },
  }));
  await guide.getByRole('button', { name: 'Review result', exact: true }).click();
  await expect(summary).toContainText('The configured project backup was not found.');
  await guide.getByRole('button', { name: 'Go to project backup path', exact: true }).click();
  await expect(backupPathInput).toBeFocused();
  const inboxPathInput = guide.getByLabel('Optional update inbox path', { exact: true });
  await receiptInput.fill(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'INVALID_UPDATE_INBOX', message: 'private inbox diagnostic' },
  }));
  await guide.getByRole('button', { name: 'Review result', exact: true }).click();
  await expect(summary).toContainText('Check that the update inbox contains valid ThreadPack JSONL records.');
  await guide.getByRole('button', { name: 'Go to update inbox path', exact: true }).click();
  await expect(inboxPathInput).toBeFocused();
  await receiptInput.fill(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'CLIENT_AUTHENTICATION_FAILED', message: 'private credential error' },
  }));
  await guide.getByRole('button', { name: 'Review result', exact: true }).click();
  await expect(summary).toContainText('Check the registered client ID, registry permissions and token environment value.');
  await guide.getByRole('button', { name: 'Copy redacted summary', exact: true }).click();
  const copiedAuthenticationFailure = await page.evaluate(() => (window as Window & { __copiedMcpCheckReceipt?: string }).__copiedMcpCheckReceipt ?? '');
  expect(JSON.parse(copiedAuthenticationFailure)).toEqual({ status: 'failed', code: 'CLIENT_AUTHENTICATION_FAILED' });
  await guide.getByRole('button', { name: 'Open registered client credentials', exact: true }).click();
  const clientManager = dialog.locator('.mcp-client-manager');
  await expect(clientManager).toHaveJSProperty('open', true);
  await expect(clientManager.locator('summary')).toBeFocused();
  await clientManager.locator('summary').click();
  await expect(clientManager).toHaveJSProperty('open', false);
  await guide.getByRole('button', { name: 'Open registered client credentials', exact: true }).click();
  await expect(clientManager).toHaveJSProperty('open', true);
});
