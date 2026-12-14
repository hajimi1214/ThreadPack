import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setupLocalProjectTrust } from './helpers/project-trust';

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

test('creating a project with the current conversation saves and selects that project', async ({ page }) => {
  await page.goto('/');
  await importConversation(page, 'create-from-current-session.json', 'Create the project from this imported conversation.');
  const dialog = await openProjects(page);
  const projectName = 'Conversation starter project';
  await dialog.getByLabel('Project name', { exact: true }).fill(projectName);
  await dialog.getByRole('button', { name: 'Create project with current conversation', exact: true }).click();

  const createdProject = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(createdProject).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText(projectName);
  const savedSession = dialog.locator('.project-session-item');
  await expect(savedSession).toHaveCount(1);
  await expect(savedSession).toContainText('Durable project history');
  await expect(savedSession.locator('.project-session-copy small')).toContainText(/·\s*1\s*·\s*Version 1\s*·/);
});

test('a created project stays visible and selected when the follow-up project-list read fails', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  const otherProjectName = 'Other selected project';
  await dialog.getByLabel('Project name', { exact: true }).fill(otherProjectName);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveAttribute('aria-pressed', 'true');

  const projectName = 'Created before refresh failure';
  await dialog.getByLabel('Project name', { exact: true }).fill(projectName);
  await page.evaluate(() => {
    const originalGetAll = IDBObjectStore.prototype.getAll;
    const originalAdd = IDBObjectStore.prototype.add;
    let failProjectListRead = false;
    IDBObjectStore.prototype.add = function (...args: Parameters<IDBObjectStore['add']>) {
      const request = originalAdd.apply(this, args);
      if (this.name === 'projects' && this.transaction.mode === 'readwrite') {
        request.addEventListener('success', () => { failProjectListRead = true; }, { once: true });
      }
      return request;
    };
    IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
      if (failProjectListRead && this.name === 'projects' && this.transaction.mode === 'readonly') {
        failProjectListRead = false;
        IDBObjectStore.prototype.getAll = originalGetAll;
        IDBObjectStore.prototype.add = originalAdd;
        throw new DOMException('Synthetic post-create project-list read failure.', 'UnknownError');
      }
      return originalGetAll.apply(this, args);
    };
  });

  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const createdProject = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(createdProject).toBeVisible();
  await expect(createdProject).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.project-first-setup')).toHaveCount(0);
  await expect(dialog.getByRole('alert')).toContainText(`Project “${projectName}” was created, but the follow-up refresh did not complete.`);

  await otherProject.click();
  await expect(otherProject).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByTestId('project-create-refresh-retry').click();
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await expect(dialog.getByTestId('project-create-refresh-retry')).toHaveCount(0);
  await expect(createdProject).toBeVisible();
  await expect(otherProject).toHaveAttribute('aria-pressed', 'true');
});

test('a failed initial project-list read does not offer first-project setup and can be retried', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Preserved project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.evaluate(() => {
    const originalGetAll = IDBObjectStore.prototype.getAll;
    let failNextProjectRead = true;
    IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
      if (failNextProjectRead && this.name === 'projects' && this.transaction.mode === 'readonly') {
        failNextProjectRead = false;
        IDBObjectStore.prototype.getAll = originalGetAll;
        throw new DOMException('Synthetic initial project-list read failure.', 'UnknownError');
      }
      return originalGetAll.apply(this, args);
    };
  });

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await expect(dialog.getByRole('alert')).toContainText('Could not load the project library.');
  await expect(dialog.locator('.project-first-setup')).toHaveCount(0);
  await expect(dialog.locator('.project-create-row')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Create project', exact: true })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Retry loading', exact: true }).click();
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  const preserved = dialog.locator('.project-list-item').filter({ hasText: 'Preserved project' });
  await expect(preserved).toHaveAttribute('data-project-id', projectId!);
  await expect(dialog.locator('.project-library-read-error')).toHaveCount(0);
  await expect(dialog.locator('.project-first-setup')).toHaveCount(0);
});

test('the project library refreshes after becoming visible and clears stale delete confirmation', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await expect(dialog.locator('.project-first-setup')).toBeVisible();

  const otherPage = await page.context().newPage();
  try {
    await otherPage.goto('/');
    const otherDialog = await openProjects(otherPage);
    await otherDialog.getByLabel('Project name', { exact: true }).fill('Created in another tab');
    await otherDialog.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(otherDialog.locator('.project-list-item').filter({ hasText: 'Created in another tab' })).toBeVisible();

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    const createdProject = dialog.locator('.project-list-item').filter({ hasText: 'Created in another tab' });
    await expect(createdProject).toBeVisible();
    await expect(dialog.locator('.project-first-setup')).toHaveCount(0);

    const projectId = await createdProject.getAttribute('data-project-id');
    expect(projectId).toBeTruthy();
    await createdProject.click();
    await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
    const archived = dialog.getByRole('region', { name: 'Archived projects', exact: true });
    const archivedProject = archived.locator(`.project-archived-item[data-project-id="${projectId}"]`);
    await expect(archivedProject).toBeVisible();
    await archivedProject.getByRole('button', { name: 'Delete project', exact: true }).click();
    await expect(archivedProject.locator('.project-confirm')).toBeVisible();

    await otherPage.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const otherArchived = otherDialog.getByRole('region', { name: 'Archived projects', exact: true });
    const otherArchivedProject = otherArchived.locator(`.project-archived-item[data-project-id="${projectId}"]`);
    await expect(otherArchivedProject).toBeVisible();
    await otherArchivedProject.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(otherDialog.locator(`.project-list-item[data-project-id="${projectId}"]`)).toBeVisible();
    await otherDialog.getByRole('button', { name: 'Archive project', exact: true }).click();
    await expect(otherArchivedProject).toBeVisible();

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(archivedProject).toBeVisible();
    await expect(archivedProject.locator('.project-confirm')).toHaveCount(0);
  } finally {
    await otherPage.close();
  }
});

test('canceling the live shared-file picker leaves the project disconnected without an error', async ({ page }) => {
  await page.addInitScript(() => {
    const browser = globalThis as unknown as { FileSystemFileHandle?: { prototype: Record<string, unknown> } };
    if (!browser.FileSystemFileHandle) {
      Object.defineProperty(globalThis, 'FileSystemFileHandle', { configurable: true, value: class {} });
      browser.FileSystemFileHandle = (globalThis as unknown as { FileSystemFileHandle: { prototype: Record<string, unknown> } }).FileSystemFileHandle;
    }
    Object.assign(browser.FileSystemFileHandle.prototype, {
      getFile: async () => undefined,
      createWritable: async () => undefined,
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
    });
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => { throw new DOMException('The user canceled the file picker.', 'AbortError'); },
    });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Picker cancellation project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const sharedState = dialog.getByLabel('Connect live local state');
  await expect(sharedState).toHaveAttribute('aria-busy', 'false');
  const connectButton = sharedState.getByRole('button', { name: 'Connect live local state', exact: true });
  await expect(connectButton).toBeEnabled();
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 5_000 });
  await connectButton.click();
  await expect(connectButton).toBeEnabled();

  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.toast.toast-error')).toHaveCount(0);
  await expect(sharedState).toContainText('Choose a new empty file in a location you control.');
  await expect(sharedState).not.toContainText('Shared file is current.');
});

test('a failed interrupted-restore checkpoint read can be retried without closing the project library', async ({ page }) => {
  await page.goto('/');
  await openProjects(page);
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  await page.evaluate(() => {
    const testWindow = window as Window & { __restoreCheckpointReadAttempts?: number; __restoreCheckpointReadFailureInjected?: boolean };
    const originalGetAll = IDBObjectStore.prototype.getAll;
    testWindow.__restoreCheckpointReadAttempts = 0;
    testWindow.__restoreCheckpointReadFailureInjected = false;
    IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
      if (this.name === 'projects' && this.transaction.mode === 'readonly') {
        testWindow.__restoreCheckpointReadAttempts = (testWindow.__restoreCheckpointReadAttempts ?? 0) + 1;
        if (!testWindow.__restoreCheckpointReadFailureInjected) {
          testWindow.__restoreCheckpointReadFailureInjected = true;
          throw new DOMException('Synthetic interrupted-restore checkpoint read failure.', 'UnknownError');
        }
      }
      return originalGetAll.apply(this, args);
    };
  });
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('zh');
  const checkpointError = page.locator('.project-dialog .project-error[role="alert"]').filter({
    hasText: '无法检查是否有中断的备份恢复。',
  });
  await expect(checkpointError).toContainText('无法检查是否有中断的备份恢复。');
  const retry = checkpointError.getByRole('button', { name: '重试读取', exact: true });
  await expect(retry).toBeEnabled();
  expect(await page.evaluate(() => (window as Window & { __restoreCheckpointReadFailureInjected?: boolean })
    .__restoreCheckpointReadFailureInjected)).toBe(true);
  const attemptsBeforeRetry = await page.evaluate(() => (window as Window & { __restoreCheckpointReadAttempts?: number })
    .__restoreCheckpointReadAttempts ?? 0);

  await retry.click();
  await expect(checkpointError).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as Window & { __restoreCheckpointReadAttempts?: number })
    .__restoreCheckpointReadAttempts ?? 0)).toBeGreaterThan(attemptsBeforeRetry);
});

test('an inactive restore checkpoint opens the original-backup picker and survives cancellation', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = Date.now();
    const transaction = db.transaction('projects', 'readwrite');
    transaction.objectStore('projects').put({
      id: 'resume-picker-checkpoint', name: 'Picker resume checkpoint', summary: '', importantNotes: '',
      createdAt: now - 10_000, updatedAt: now - 1_000, restoringSince: now - 5_000,
      restoreLeaseToken: 'synthetic-lease', restoreLeaseUntil: now - 1_000,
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
  const checkpoint = recovery.locator('li').filter({ hasText: 'Picker resume checkpoint' });
  await expect(checkpoint).toContainText('Validated records saved so far: 2.');
  await expect(checkpoint.getByRole('button', { name: 'Discard partial import', exact: true })).toBeVisible();
  await checkpoint.getByRole('button', { name: 'Discard partial import', exact: true }).click();
  const confirmation = checkpoint.getByRole('group', { name: 'Confirm partial import removal', exact: true });
  await expect(confirmation).toBeVisible();

  const changedCheckpointPage = await page.context().newPage();
  try {
    await changedCheckpointPage.goto('/');
    await changedCheckpointPage.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('threadpack-project-library', 7);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const now = Date.now();
      const transaction = db.transaction('projects', 'readwrite');
      transaction.objectStore('projects').put({
        id: 'resume-picker-checkpoint', name: 'Picker resume checkpoint', summary: '', importantNotes: '',
        createdAt: now - 10_000, updatedAt: now - 500, restoringSince: now - 5_000,
        restoreLeaseToken: 'synthetic-lease', restoreLeaseUntil: now - 1_000,
        restoreSourceChainHash: 'a'.repeat(64), restoreCheckpointRecordCount: 4,
        restoreCheckpointChainHash: 'c'.repeat(64),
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

    await page.evaluate(() => {
      const testWindow = window as Window & { __restoreCheckpointReadComplete?: number };
      const originalGetAll = IDBObjectStore.prototype.getAll;
      testWindow.__restoreCheckpointReadComplete = 0;
      IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
        const request = originalGetAll.apply(this, args);
        if (this.name === 'projects' && this.transaction.mode === 'readonly') {
          request.addEventListener('success', () => {
            testWindow.__restoreCheckpointReadComplete = (testWindow.__restoreCheckpointReadComplete ?? 0) + 1;
          });
        }
        return request;
      };
    });
    const checkpointReadsBeforeRefresh = await page.evaluate(() => (window as Window & { __restoreCheckpointReadComplete?: number })
      .__restoreCheckpointReadComplete ?? 0);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => page.evaluate(() => (window as Window & { __restoreCheckpointReadComplete?: number })
      .__restoreCheckpointReadComplete ?? 0)).toBeGreaterThan(checkpointReadsBeforeRefresh);
    await expect(checkpoint).toContainText('Validated records saved so far: 4.');
    await expect(confirmation).toHaveCount(0);

    await checkpoint.getByRole('button', { name: 'Discard partial import', exact: true }).click();
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  } finally {
    await changedCheckpointPage.close();
  }

  const chooserEvent = page.waitForEvent('filechooser');
  await checkpoint.getByRole('button', { name: 'Select original backup to continue', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('Choose the original backup for “Picker resume checkpoint”');
  const chooser = await chooserEvent;
  const backupCreatedAt = 1_700_000_000_000;
  const differentBackup = Buffer.from(`${JSON.stringify({ type: 'threadpack_project', version: 1, createdAt: backupCreatedAt,
    project: { name: 'Different backup', summary: '', importantNotes: '', createdAt: backupCreatedAt, updatedAt: backupCreatedAt },
    sessionCount: 0, revisionCount: 0 })}\n`);
  await chooser.setFiles({ name: 'different-backup.jsonl', mimeType: 'application/json', buffer: differentBackup });
  const selectedBackup = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(selectedBackup.getByRole('alert')).toContainText('does not match the selected interrupted restore');
  await expect(selectedBackup.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeDisabled();
  await expect(checkpoint).toBeVisible();
  await selectedBackup.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(checkpoint).toBeVisible();
  const cancelChooserEvent = page.waitForEvent('filechooser');
  await checkpoint.getByRole('button', { name: 'Select original backup to continue', exact: true }).click();
  const cancelChooser = await cancelChooserEvent;
  expect(cancelChooser.isMultiple()).toBe(false);
  await cancelChooser.element().dispatchEvent('cancel');

  await expect(checkpoint.getByRole('button', { name: 'Select original backup to continue', exact: true })).toBeVisible();
  await expect(checkpoint.getByRole('button', { name: 'Discard partial import', exact: true })).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);

  const ordinaryChooserEvent = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await ordinaryChooserEvent).setFiles({ name: 'different-backup.jsonl', mimeType: 'application/json', buffer: differentBackup });
  const ordinaryImport = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(ordinaryImport.getByRole('status', { name: 'Backup content scan complete', exact: true })).toBeVisible();
  await expect(ordinaryImport.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await ordinaryImport.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Different backup' })).toBeVisible();
  await expect(checkpoint).toBeVisible();

  const otherPage = await page.context().newPage();
  try {
    await otherPage.goto('/');
    await otherPage.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('threadpack-project-library', 7);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = db.transaction('projects', 'readwrite');
      transaction.objectStore('projects').delete('resume-picker-checkpoint');
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      db.close();
    });

    await page.evaluate(() => {
      const testWindow = window as Window & { __restoreCheckpointReadComplete?: number };
      const originalGetAll = IDBObjectStore.prototype.getAll;
      testWindow.__restoreCheckpointReadComplete = 0;
      IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
        const request = originalGetAll.apply(this, args);
        if (this.name === 'projects' && this.transaction.mode === 'readonly') {
          request.addEventListener('success', () => {
            testWindow.__restoreCheckpointReadComplete = (testWindow.__restoreCheckpointReadComplete ?? 0) + 1;
          });
        }
        return request;
      };
    });
    const checkpointReadsBeforeRefresh = await page.evaluate(() => (window as Window & { __restoreCheckpointReadComplete?: number })
      .__restoreCheckpointReadComplete ?? 0);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => page.evaluate(() => (window as Window & { __restoreCheckpointReadComplete?: number })
      .__restoreCheckpointReadComplete ?? 0)).toBeGreaterThan(checkpointReadsBeforeRefresh + 2);
    await expect(checkpoint).toHaveCount(0);
  } finally {
    await otherPage.close();
  }
});

test('an open project library removes an expired restore checkpoint without a visibility change', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-11T00:00:00.000Z') });
  await page.goto('/');
  let dialog = await openProjects(page);
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = Date.now();
    const transaction = db.transaction('projects', 'readwrite');
    transaction.objectStore('projects').put({
      id: 'timer-expiry-checkpoint', name: 'Timer expiry checkpoint', summary: '', importantNotes: '',
      createdAt: now - 10_000, updatedAt: now - 1_000, restoringSince: now - 5_000,
      restoreLeaseToken: 'synthetic-lease', restoreLeaseUntil: now - 1_000,
      restoreSourceChainHash: 'a'.repeat(64), restoreCheckpointRecordCount: 1,
      restoreCheckpointChainHash: 'b'.repeat(64),
      restoreCheckpointRecordCounts: { session: 1, revision: 0, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 },
      restoreResumeUntil: now + 1_000,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  });

  dialog = await openProjects(page);
  const recovery = dialog.getByRole('region', { name: 'Interrupted backup restores', exact: true });
  const checkpoint = recovery.locator('li').filter({ hasText: 'Timer expiry checkpoint' });
  await expect(checkpoint).toContainText('Validated records saved so far: 1.');

  await page.evaluate(() => {
    const testWindow = window as Window & { __restoreCheckpointReadComplete?: number };
    const originalGetAll = IDBObjectStore.prototype.getAll;
    testWindow.__restoreCheckpointReadComplete = 0;
    IDBObjectStore.prototype.getAll = function (...args: Parameters<IDBObjectStore['getAll']>) {
      const request = originalGetAll.apply(this, args);
      if (this.name === 'projects' && this.transaction.mode === 'readonly') {
        request.addEventListener('success', () => {
          testWindow.__restoreCheckpointReadComplete = (testWindow.__restoreCheckpointReadComplete ?? 0) + 1;
        });
      }
      return request;
    };
  });
  const checkpointReadsBeforeExpiry = await page.evaluate(() => (window as Window & { __restoreCheckpointReadComplete?: number })
    .__restoreCheckpointReadComplete ?? 0);

  await page.clock.fastForward(1_001);
  await expect.poll(() => page.evaluate(() => (window as Window & { __restoreCheckpointReadComplete?: number })
    .__restoreCheckpointReadComplete ?? 0)).toBeGreaterThan(checkpointReadsBeforeExpiry);
  await expect(recovery).toHaveCount(0);
});

test('project list previews the status entered during first-project setup', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Status preview project');
  await dialog.getByLabel('Current status', { exact: true }).fill('Preparing the first project handoff.');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const project = dialog.locator('.project-list-item').filter({ hasText: 'Status preview project' });
  await expect(project).toContainText('Preparing the first project handoff.');
});

test('a later project can save optional status and important notes during creation', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('First project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'First project' })).toBeVisible();

  const createRow = dialog.locator('.project-create-row');
  const importantRecordQuery = 'quartz lantern 7391';
  await createRow.getByLabel('Project name', { exact: true }).fill('Second project');
  const optionalDetails = dialog.locator('.project-create-details');
  await optionalDetails.locator('summary').click();
  await optionalDetails.getByLabel('Current status', { exact: true }).fill('Preparing the second project handoff.');
  await optionalDetails.getByLabel('Important records', { exact: true }).fill(`Keep ${importantRecordQuery} with this project's local notes.`);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const project = dialog.locator('.project-list-item').filter({ hasText: 'Second project' });
  await expect(project).toContainText('Preparing the second project handoff.');
  const projectDetails = dialog.locator('.project-detail .project-fields');
  await expect(projectDetails.getByLabel('Important records', { exact: true })).toHaveValue(`Keep ${importantRecordQuery} with this project's local notes.`);
  const secondProjectId = await project.getAttribute('data-project-id');
  expect(secondProjectId).toBeTruthy();
  expect(`Second project Preparing the second project handoff. ${secondProjectId}`.toLocaleLowerCase()).not.toContain(importantRecordQuery);

  await dialog.locator('.project-list-item').filter({ hasText: 'First project' }).click();
  const search = dialog.getByRole('searchbox', { name: 'Search projects…', exact: true });
  await search.fill('Preparing the second project handoff.');
  await expect(dialog.locator('.project-list-item:not(.search-pinned)')).toHaveCount(1);
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Second project' })).toBeVisible();
  await search.fill(importantRecordQuery);
  await expect(dialog.locator('.project-list-item:not(.search-pinned)')).toHaveCount(1);
  await expect(project).toBeVisible();
});

test('project detail save is enabled only for unsaved changes', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Project detail save state');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const details = dialog.locator('.project-detail .project-fields');
  const save = details.getByRole('button', { name: 'Save project details', exact: true });
  const status = details.getByLabel('Current status', { exact: true });
  await expect(status).toBeVisible();
  await expect(save).toBeDisabled();

  await status.fill('A changed project status.');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.locator('.toast')).toContainText('Project details saved.');
  await expect(save).toBeDisabled();
});

test('unsaved project details remain isolated when switching projects', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Draft project alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const alphaId = await dialog.locator('.project-list-item').filter({ hasText: 'Draft project alpha' }).getAttribute('data-project-id');
  expect(alphaId).toBeTruthy();

  await dialog.locator('.project-create-row').getByLabel('Project name', { exact: true }).fill('Draft project beta');
  await dialog.locator('.project-create-row').getByRole('button', { name: 'Create project', exact: true }).click();
  const betaId = await dialog.locator('.project-list-item').filter({ hasText: 'Draft project beta' }).getAttribute('data-project-id');
  expect(betaId).toBeTruthy();

  await dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`).click();
  const details = dialog.locator('.project-detail .project-fields');
  const status = details.getByLabel('Current status', { exact: true });
  await status.fill('Unsaved alpha-only draft.');
  await expect(details.getByRole('button', { name: 'Save project details', exact: true })).toBeEnabled();

  await dialog.locator(`.project-list-item[data-project-id="${betaId}"]`).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Draft project beta');
  await dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`).click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Draft project alpha');
  await expect(status).toHaveValue('Unsaved alpha-only draft.');
});

test('stale project detail edits cannot overwrite changes saved in another tab and can reload latest details', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Concurrent project details');
  await dialog.getByLabel('Current status', { exact: true }).fill('Initial project status.');
  await dialog.getByLabel('Important records', { exact: true }).fill('Initial project notes.');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const project = dialog.locator('.project-list-item').filter({ hasText: 'Concurrent project details' });
  const projectId = await project.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  const details = dialog.locator('.project-detail .project-fields');
  const status = details.getByLabel('Current status', { exact: true });
  await status.fill('Unsaved draft from the first tab.');

  const otherPage = await page.context().newPage();
  try {
    await otherPage.goto('/');
    const otherDialog = await openProjects(otherPage);
    const otherProject = otherDialog.locator(`.project-list-item[data-project-id="${projectId}"]`);
    await expect(otherProject).toBeVisible();
    await otherProject.click();
    const otherDetails = otherDialog.locator('.project-detail .project-fields');
    await otherDetails.getByLabel('Current status', { exact: true }).fill('Saved status from the second tab.');
    await otherDetails.getByLabel('Important records', { exact: true }).fill('Saved notes from the second tab.');
    await otherDetails.getByRole('button', { name: 'Save project details', exact: true }).click();

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(dialog.getByRole('alert').filter({ hasText: /changed|conflict|newer/i })).toBeVisible();
    await expect(status).toHaveValue('Unsaved draft from the first tab.');
    const save = details.getByRole('button', { name: 'Save project details', exact: true });
    await expect(save).toBeDisabled();

    const storedDetails = await page.evaluate(async id => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('threadpack-project-library', 7);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<{ summary: string; importantNotes: string }>((resolve, reject) => {
          const request = database.transaction('projects', 'readonly').objectStore('projects').get(id);
          request.onsuccess = () => resolve({ summary: request.result.summary, importantNotes: request.result.importantNotes });
          request.onerror = () => reject(request.error);
        });
      } finally { database.close(); }
    }, projectId!);
    expect(storedDetails).toEqual({
      summary: 'Saved status from the second tab.',
      importantNotes: 'Saved notes from the second tab.',
    });

    await dialog.getByRole('button', { name: 'Reload latest project details', exact: true }).click();
    await expect(details.getByLabel('Current status', { exact: true })).toHaveValue('Saved status from the second tab.');
    await expect(details.getByLabel('Important records', { exact: true })).toHaveValue('Saved notes from the second tab.');
  } finally {
    await otherPage.close();
  }
});

test('project search filters active and archived projects without showing first-project setup', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Alpha project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Alpha project' })).toBeVisible();

  await dialog.getByLabel('Project name', { exact: true }).fill('Beta project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Beta project' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  await expect(dialog.locator('.project-archived-item')).toContainText('Beta project');

  const search = dialog.getByRole('searchbox', { name: 'Search projects…', exact: true });
  await search.fill('beta');
  await expect(dialog.locator('.project-list-item')).toHaveCount(0);
  await expect(dialog.locator('.project-archived-item')).toHaveCount(1);
  await expect(dialog.getByRole('status').filter({ hasText: 'Search results: 0 active, 1 archived.' })).toBeAttached();

  await search.fill('alpha');
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Alpha project' })).toBeVisible();
  await expect(dialog.locator('.project-archived-item')).toHaveCount(0);
  await expect(dialog.getByRole('status').filter({ hasText: 'Search results: 1 active, 0 archived.' })).toBeAttached();

  await search.fill('no matching project');
  await expect(dialog.locator('.project-list').getByRole('status')).toContainText('No projects match this search.');
  await expect(dialog.locator('.project-list-item')).toHaveCount(0);
  await expect(dialog.locator('.project-archived-item')).toHaveCount(0);
  await expect(dialog.locator('.project-first-setup')).toHaveCount(0);

  await search.fill('no matching project');
  await dialog.locator('.project-list').getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await expect(dialog.locator('.project-archived-item')).toHaveCount(1);
});

test('Escape clears the project search and keeps focus on the search box', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Alpha escape search project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByLabel('Project name', { exact: true }).fill('Beta escape search project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const search = dialog.getByRole('searchbox', { name: 'Search projects…', exact: true });
  await search.fill('Beta escape');
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Beta escape search project' })).toBeVisible();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Alpha escape search project' })).toHaveCount(0);

  await search.press('Escape');

  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Alpha escape search project' })).toBeVisible();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Beta escape search project' })).toBeVisible();
});

test('project library search finds an active project by a partial project ID', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Project found by identifier');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const project = dialog.locator('.project-list-item').filter({ hasText: 'Project found by identifier' });
  const projectId = await project.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  expect(projectId!.length).toBeGreaterThan(12);
  const partialId = projectId!.slice(4, 12);
  expect('Project found by identifier'.toLocaleLowerCase()).not.toContain(partialId.toLocaleLowerCase());

  const search = dialog.getByRole('searchbox', { name: 'Search projects…', exact: true });
  await search.fill(partialId);
  await expect(project).toBeVisible();
});

test('project search keeps the selected project visible when it does not match', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Selected Alpha project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const selectedId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(selectedId).toBeTruthy();

  await dialog.getByLabel('Project name', { exact: true }).fill('Search Beta project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Search Beta project' })).toBeVisible();
  await dialog.locator(`.project-list-item[data-project-id="${selectedId}"]`).click();

  const search = dialog.getByRole('searchbox', { name: 'Search projects…', exact: true });
  await search.fill('Search Beta');
  await expect(dialog.locator('.project-list-item').filter({ hasText: 'Search Beta project' })).toBeVisible();
  const selectedProject = dialog.locator(`.project-list-item[data-project-id="${selectedId}"]`);
  await expect(selectedProject).toBeVisible();
  await expect(selectedProject).toContainText('Selected project · not in search results');
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Selected Alpha project');

  await search.fill('no matching project');
  await expect(selectedProject).toBeVisible();
  await expect(dialog.locator('.project-list').getByRole('status')).toHaveCount(0);
  await expect(dialog.locator('.project-list').getByRole('button', { name: 'Clear filters', exact: true })).toHaveCount(0);
});

test('same-name projects show distinct short IDs in active and archived lists', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Shared project name');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);

  await dialog.getByLabel('Project name', { exact: true }).fill('Shared project name');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const activeItems = dialog.locator('.project-list-item');
  await expect(activeItems).toHaveCount(2);
  const activeIds = await activeItems.evaluateAll(items => items.map(item => item.getAttribute('data-project-id')));
  expect(activeIds[0]).toBeTruthy();
  expect(activeIds[1]).toBeTruthy();
  expect(activeIds[0]).not.toBe(activeIds[1]);
  const readDisplayedId = async (item: Locator) => {
    const texts = await item.locator('small').allTextContents();
    const id = texts.map(text => text.match(/Project ID:\s*([^\s]+)/i)?.[1]).find(Boolean);
    expect(id).toBeTruthy();
    expect(id!.length).toBeGreaterThanOrEqual(8);
    return id!;
  };
  const displayedActiveIds = await Promise.all([readDisplayedId(activeItems.nth(0)), readDisplayedId(activeItems.nth(1))]);
  expect(displayedActiveIds[0]).not.toBe(displayedActiveIds[1]);
  expect(activeIds[0]!.startsWith(displayedActiveIds[0]!)).toBe(true);
  expect(activeIds[1]!.startsWith(displayedActiveIds[1]!)).toBe(true);

  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  const archivedItem = dialog.locator('.project-archived-item');
  await expect(archivedItem).toHaveCount(1);
  const archivedId = await archivedItem.getAttribute('data-project-id');
  expect(archivedId).toBeTruthy();
  const displayedArchivedId = await readDisplayedId(archivedItem);
  expect(archivedId!.startsWith(displayedArchivedId)).toBe(true);

  await expect(activeItems).toHaveCount(1);
  const remainingActiveId = await activeItems.getAttribute('data-project-id');
  expect(remainingActiveId).toBeTruthy();
  expect(remainingActiveId).not.toBe(archivedId);
  const displayedRemainingId = await readDisplayedId(activeItems);
  expect(remainingActiveId!.startsWith(displayedRemainingId)).toBe(true);
});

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

test('backup restore cannot dismiss the library and can pause before resuming', async ({ page }) => {
  await page.goto('/');
  await importConversation(page, 'pause-restore-session.json', 'Keep the restore dialog mounted while its import is running.');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Pause restore source');
  await dialog.getByRole('button', { name: 'Create project with current conversation', exact: true }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Durable project history');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await download).path();
  expect(backupPath).toBeTruthy();
  const backup = await readFile(backupPath!, 'utf8');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'pause-restore.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backup) });
  const recovery = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(recovery.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    const prototype = File.prototype as unknown as { stream: () => ReadableStream<Uint8Array> };
    const original = prototype.stream;
    (window as unknown as { __originalFileStream?: typeof original }).__originalFileStream = original;
    prototype.stream = function () {
      const reader = original.call(this).getReader();
      let pending: Uint8Array | undefined;
      let offset = 0;
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (!pending || offset >= pending.length) {
            const next = await reader.read();
            if (next.done) { controller.close(); return; }
            pending = next.value;
            offset = 0;
          }
          const chunk = pending;
          if (!chunk) { controller.close(); return; }
          await new Promise(resolve => setTimeout(resolve, 20));
          const end = Math.min(offset + 128, chunk.length);
          controller.enqueue(chunk.slice(offset, end));
          offset = end;
        },
        cancel(reason) { return reader.cancel(reason); },
      });
    };
  });

  await recovery.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  await expect(recovery.getByRole('button', { name: 'Pause restore', exact: true })).toBeVisible();
  await expect(close).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.locator('.dialog-backdrop').click({ position: { x: 4, y: 4 } });
  await expect(dialog).toBeVisible();

  await recovery.getByRole('button', { name: 'Pause restore', exact: true }).click();
  await expect(recovery.getByRole('status')).toContainText('Restore paused after validating');
  await expect(close).toBeEnabled();
  await recovery.getByRole('button', { name: 'Resume restore', exact: true }).click();
  await expect(dialog.locator('#project-backup-completion')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    const prototype = File.prototype as unknown as { stream: () => ReadableStream<Uint8Array> };
    const original = (window as unknown as { __originalFileStream?: typeof prototype.stream }).__originalFileStream;
    if (original) prototype.stream = original;
  });
});

test('backup restore can stop waiting for an active lease and retry after it expires', async ({ page }) => {
  await page.goto('/');
  await importConversation(page, 'lease-wait-restore.json', 'Wait safely for another tab before resuming this backup. '.repeat(500));
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Lease wait recovery source');
  await dialog.getByRole('button', { name: 'Create project with current conversation', exact: true }).click();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await download).path();
  expect(backupPath).toBeTruthy();
  const backup = await readFile(backupPath!, 'utf8');

  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'lease-wait-restore.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backup) });
  const recovery = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true });
  await expect(recovery.getByRole('button', { name: 'Restore as a separate project', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    const prototype = File.prototype as unknown as { stream: () => ReadableStream<Uint8Array> };
    const original = prototype.stream;
    (window as unknown as { __leaseWaitOriginalFileStream?: typeof original }).__leaseWaitOriginalFileStream = original;
    prototype.stream = function () {
      const reader = original.call(this).getReader();
      let pending: Uint8Array | undefined;
      let offset = 0;
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (!pending || offset >= pending.length) {
            const next = await reader.read();
            if (next.done) { controller.close(); return; }
            pending = next.value;
            offset = 0;
          }
          if (!pending) { controller.close(); return; }
          await new Promise(resolve => setTimeout(resolve, 10));
          const end = Math.min(offset + 128, pending.length);
          controller.enqueue(pending.slice(offset, end));
          offset = end;
        },
        cancel(reason) { return reader.cancel(reason); },
      });
    };
  });
  await recovery.getByRole('button', { name: 'Restore as a separate project', exact: true }).click();
  await recovery.getByRole('button', { name: 'Pause restore', exact: true }).click();
  await expect(recovery.getByRole('status')).toContainText('Restore paused after validating');
  await page.evaluate(() => {
    const prototype = File.prototype as unknown as { stream: () => ReadableStream<Uint8Array> };
    const original = (window as unknown as { __leaseWaitOriginalFileStream?: typeof prototype.stream }).__leaseWaitOriginalFileStream;
    if (original) prototype.stream = original;
  });

  const setSyntheticLease = (expired: boolean) => page.evaluate(async expiredLease => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('projects', 'readwrite');
    const projects = transaction.objectStore('projects');
    const request = projects.getAll();
    request.onsuccess = () => {
      const staging = (request.result as { id: string; restoringSince?: number; restoreLeaseUntil?: number }[])
        .find(project => project.restoringSince !== undefined);
      if (!staging) { transaction.abort(); return; }
      staging.restoreLeaseUntil = Date.now() + (expiredLease ? -1 : 60_000);
      projects.put(staging);
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic restore lease update was aborted.'));
    });
    db.close();
  }, expired);

  await setSyntheticLease(false);
  await recovery.getByRole('button', { name: 'Resume restore', exact: true }).click();
  await expect(recovery.getByText('Another tab is restoring this backup.', { exact: false })).toBeVisible();
  await recovery.getByRole('button', { name: 'Stop waiting', exact: true }).click();
  await expect(recovery.getByRole('status')).toContainText('Stopped waiting. The other tab’s restore is unchanged');

  await setSyntheticLease(true);
  await recovery.getByRole('button', { name: 'Resume restore', exact: true }).click();
  await expect(dialog.locator('#project-backup-completion')).toBeVisible({ timeout: 30_000 });
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
});

test('backup restore failure explains recovery and keeps the source available for retry', async ({ page }) => {
  await page.goto('/');
  await importConversation(page, 'restore-failure-source.json', 'Keep this source project intact after a failed restore.');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Restore failure source');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 1');

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await download).path();
  expect(backupPath).toBeTruthy();
  const backup = await readFile(backupPath!, 'utf8');
  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'retryable-restore.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backup) });

  const recovery = dialog.getByRole('region', { name: 'Review backup before restoring' });
  const restoreButton = recovery.getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(recovery.locator('.project-backup-preflight')).toContainText('Version 9');
  await page.evaluate(() => {
    const originalAdd = IDBObjectStore.prototype.add;
    let injected = false;
    IDBObjectStore.prototype.add = function (value: unknown, key?: IDBValidKey) {
      const request = Reflect.apply(originalAdd, this, key === undefined ? [value] : [value, key]);
      if (!injected && this.name === 'sessions') {
        injected = true;
        IDBObjectStore.prototype.add = originalAdd;
        (window as unknown as { __restoreFault?: string }).__restoreFault = 'synthetic mid-restore storage failure';
        throw new Error('synthetic mid-restore storage failure');
      }
      return request;
    };
  });

  await restoreButton.click();
  const alert = dialog.locator('.project-error[role="alert"]');
  await expect(alert).toContainText('The backup could not be restored. Existing project data was not replaced. Keep this file and try again.');
  const details = alert.getByText('Technical details', { exact: true });
  await expect(details).toBeVisible();
  await details.click();
  await expect(alert).toContainText('synthetic mid-restore storage failure');
  expect(await page.evaluate(() => (window as unknown as { __restoreFault?: string }).__restoreFault))
    .toBe('synthetic mid-restore storage failure');
  await expect(recovery).toContainText('retryable-restore.jsonl');
  const retryButton = recovery.getByRole('button', { name: 'Retry restoring this backup', exact: true });
  await expect(retryButton).toHaveAttribute('data-testid', 'project-backup-restore-retry');
  await expect(retryButton).toBeEnabled();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await expect(dialog.locator('.project-list-item')).toContainText('Restore failure source');
  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: '简体中文' });
  const localizedDialog = page.getByRole('dialog', { name: '本地项目库', exact: true });
  await expect(localizedDialog.locator('.project-error[role="alert"]'))
    .toContainText('无法恢复此备份。现有项目数据未被替换。请保留此文件并重试。');
  await expect(localizedDialog.locator('.project-error[role="alert"]')).toContainText('技术详情');

  await page.getByLabel('Language / 语言', { exact: true }).selectOption({ label: 'English' });
  const retryDialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  const retryRecovery = retryDialog.getByRole('region', { name: 'Review backup before restoring' });
  await retryRecovery.getByRole('button', { name: 'Retry restoring this backup', exact: true }).click();
  await expect(retryDialog.locator('.project-list-item')).toHaveCount(2);
  await expect(retryDialog.locator('.project-backup-completion')).toContainText('The backup was restored and validated as a separate project.');
  await expect(retryDialog.locator('.project-error[role="alert"]')).toHaveCount(0);
});

test('backup restore shows a localized migration result with verified source and target counts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await importConversation(page, 'migration-summary.json', 'The release checklist must stay local.');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Migration summary source');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await dialog.getByRole('button', { name: /Save current conversation/ }).click();
  await expect(dialog.locator('.project-session-item')).toContainText('Version 1');

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download backup', exact: true }).click();
  const backupPath = await (await download).path();
  expect(backupPath).toBeTruthy();
  const backup = await readFile(backupPath!, 'utf8');
  await importBackup(page, dialog, 'migration-summary-copy.jsonl', Buffer.from(backup));

  const completion = page.locator('.project-dialog .project-backup-completion');
  await expect(completion).toBeVisible();
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  const locales = [
    { label: 'English', dialog: 'Local project library', title: 'Backup import result', outcome: 'The backup was restored and validated as a separate project.', project: 'Migration summary source', versionLabel: 'Migration path', records: 'Version 9, total records: 4. Sessions: 1, history entries: 1, memory entries: 0, candidate updates: 0, task events: 0, trust records: 0, migrations: 0.', integrity: 'All records and the v9 manifest passed verification.', trust: 'Imported confirmations and lifecycle signatures remain untrusted on this device.', dismiss: 'Dismiss result' },
    { label: '简体中文', dialog: '本地项目库', title: '备份导入结果', outcome: '备份已完成校验，并恢复为独立项目。', project: 'Migration summary source', versionLabel: '迁移路径', records: '格式 v9，记录总数 4。会话 1，历史版本 1，记忆 0，候选更新 0，任务事件 0，信任记录 0，迁移记录 0。', integrity: '所有记录和 v9 清单均已通过验证。', trust: '导入的确认和生命周期签名在此设备上仍未建立信任。', dismiss: '关闭结果' },
    { label: '日本語', dialog: 'ローカルプロジェクトライブラリ', title: 'バックアップの取り込み結果', outcome: 'バックアップの検証が完了し、別のプロジェクトとして復元されました。', project: 'Migration summary source', versionLabel: '移行経路', records: '形式 v9、レコード総数 4。会話 1、履歴 1、メモリ 0、候補更新 0、タスクイベント 0、信頼記録 0、移行記録 0。', integrity: 'すべてのレコードと v9 マニフェストを検証しました。', trust: '取り込まれた確認とライフサイクル署名は、この端末では未信頼のままです。', dismiss: '結果を閉じる' },
    { label: 'Français', dialog: 'Bibliothèque de projets locale', title: 'Résultat de l’importation', outcome: 'La sauvegarde a été validée et restaurée dans un projet distinct.', project: 'Migration summary source', versionLabel: 'Parcours de migration', records: 'Format v9, nombre total d’enregistrements : 4. Sessions : 1, éléments d’historique : 1, faits mémoire : 0, mises à jour candidates : 0, événements de tâche : 0, éléments de confiance : 0, migrations : 0.', integrity: 'Tous les enregistrements et le manifeste v9 ont été vérifiés.', trust: 'Les confirmations importées et les signatures du cycle de vie restent non fiables sur cet appareil.', dismiss: 'Fermer le résultat' },
    { label: 'Español', dialog: 'Biblioteca local de proyectos', title: 'Resultado de la importación', outcome: 'La copia se validó y se restauró como proyecto independiente.', project: 'Migration summary source', versionLabel: 'Ruta de migración', records: 'Formato v9, total de registros: 4. Sesiones: 1, elementos de historial: 1, datos de memoria: 0, actualizaciones candidatas: 0, eventos de tarea: 0, registros de confianza: 0, migraciones: 0.', integrity: 'Se verificaron todos los registros y el manifiesto v9.', trust: 'Las confirmaciones importadas y las firmas del ciclo de vida siguen sin confianza en este dispositivo.', dismiss: 'Cerrar resultado' },
  ];
  for (const locale of locales) {
    await languagePicker.selectOption({ label: locale.label });
    const localizedDialog = page.getByRole('dialog', { name: locale.dialog, exact: true });
    await expect(localizedDialog.locator('.project-backup-completion')).toBeVisible();
    await expect(completion.getByRole('heading', { name: locale.title, exact: true })).toBeVisible();
    await expect(completion.getByRole('status')).toHaveText(locale.outcome);
    await expect(completion.locator('dl')).toContainText(locale.project);
    await expect(completion.locator('dl > div').nth(1).locator('dt')).toHaveText(locale.versionLabel);
    await expect(completion.locator('dl > div').nth(1).locator('dd')).toHaveText('v9 → v9');
    await expect(completion).toContainText(locale.records);
    await expect(completion).toContainText(locale.integrity);
    await expect(completion).toContainText(locale.trust);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await languagePicker.selectOption({ label: 'English' });

  await page.evaluate(() => {
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = function () {
      URL.createObjectURL = originalCreateObjectURL;
      throw new Error('Synthetic receipt download failure.');
    };
  });
  await completion.getByRole('button', { name: 'Download JSON receipt', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Could not download the migration receipt. The result is still available; try again.');
  const receiptDownload = page.waitForEvent('download');
  await completion.getByRole('button', { name: 'Download JSON receipt', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  const receiptPath = await (await receiptDownload).path();
  expect(receiptPath).toBeTruthy();
  const receiptText = await readFile(receiptPath!, 'utf8');
  const receipt = JSON.parse(receiptText) as Record<string, unknown>;
  expect(receipt).toMatchObject({
    format: 'threadpack.migration-receipt.v1', outcome: 'restored',
    sourceVersion: 9, targetVersion: 9, totalRecords: 4,
    recordCounts: { session: 1, revision: 1, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 },
    recordValidation: 'verified-during-this-restore', manifestStatus: 'verified',
    trustDisposition: 'untrusted-import', signed: false,
    authenticatesBackupSource: false, verifiesRealWorldClaims: false,
  });
  expect(receipt.completedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
  expect(receiptText).not.toContain('The release checklist must stay local.');
  expect(receiptText).not.toMatch(/backupPath|evidenceQuote|token|sourceChainHash/i);
  await completion.getByRole('button', { name: 'Dismiss result', exact: true }).click();
  await expect(completion).toBeHidden();
  await dialog.getByLabel('Restore backup', { exact: true }).setInputFiles({
    name: 'migration-summary-retry.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(backup),
  });
  await expect(dialog.getByRole('region', { name: 'Review backup before restoring' })).toBeVisible();
  await expect(completion).toBeHidden();
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'View last result', exact: true }).click();
  await expect(completion).toBeVisible();
  const reopenedReceiptDownload = page.waitForEvent('download');
  await completion.getByRole('button', { name: 'Download JSON receipt', exact: true }).click();
  const reopenedReceiptPath = await (await reopenedReceiptDownload).path();
  expect(reopenedReceiptPath).toBeTruthy();
  expect(JSON.parse(await readFile(reopenedReceiptPath!, 'utf8'))).toEqual(receipt);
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
  const reportPreview = diagnostics.locator('details.project-support-report-preview');
  await expect(reportPreview).toBeVisible();
  await reportPreview.locator('summary').click();
  const previewText = await reportPreview.locator('pre').textContent();
  expect(previewText).toBeTruthy();
  const previewReport = JSON.parse(previewText!) as {
    format: string;
    issue: { summary: string; reproductionSteps: string };
  };
  expect(previewReport.format).toBe('threadpack.support-report.v2');
  expect(previewReport.issue.summary).toBe('USER_ENTERED_SUPPORT_SUMMARY_MARKER');
  expect(previewReport.issue.reproductionSteps).toBe('USER_ENTERED_REPRODUCTION_STEPS_MARKER');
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
  expect(report).toEqual(previewReport);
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
  const diagnosticsAfterStorageGetterFailure = englishDiagnostics.locator('.project-diagnostics-result');
  await expect(diagnosticsAfterStorageGetterFailure).toBeVisible();
  await expect(diagnosticsAfterStorageGetterFailure.locator('li').filter({ hasText: 'Browser storage estimate' }).locator('strong'))
    .toHaveAttribute('data-status', 'unavailable');
  await expect(englishDiagnostics).toContainText('Persistent browser storage Unavailable');
  await expect(englishDiagnostics).not.toContainText('Persistent storage requests are not supported in this browser.');
  await expect(englishDiagnostics.getByRole('button', { name: 'Download support report', exact: true })).toBeEnabled();
  await expect(dialog.locator('.project-error[role="alert"]')).toHaveCount(0);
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

test('a support-report download failure preserves diagnostics and can be retried', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  await expect(diagnostics.locator('.project-diagnostics-result')).toBeVisible();
  await diagnostics.getByRole('textbox', { name: 'Issue summary', exact: true }).fill('Report download retry');
  await diagnostics.getByRole('textbox', { name: 'Steps to reproduce', exact: true }).fill('Temporarily fail URL.createObjectURL.');
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: () => {
        Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: original });
        throw new Error('Synthetic support-report URL failure.');
      },
    });
  });
  const downloadButton = diagnostics.getByRole('button', { name: 'Download support report', exact: true });
  await downloadButton.click();
  await expect(dialog.locator('.project-error[role="alert"]')).toContainText('Could not download the support report.');
  await expect(diagnostics.locator('.project-diagnostics-result')).toBeVisible();
  const retryButton = diagnostics.getByRole('button', { name: 'Retry loading', exact: true });
  await expect(retryButton).toHaveAttribute('data-testid', 'project-support-report-retry');
  await expect(retryButton).toBeEnabled();

  const download = page.waitForEvent('download');
  await retryButton.click();
  expect((await download).suggestedFilename()).toMatch(/^threadpack-support-report-.*\.json$/);
  await expect(dialog.locator('.project-error[role="alert"]')).toHaveCount(0);
});

test('storage estimate rejection is reported unavailable in diagnostics and support report', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true,
      value: async () => { throw new Error('Injected storage estimate rejection.'); },
    });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  const storageEstimate = diagnostics.locator('li').filter({ hasText: 'Browser storage estimate' }).locator('strong');
  await expect.soft(storageEstimate).toHaveAttribute('data-status', 'unavailable');

  await diagnostics.getByRole('textbox', { name: 'Issue summary', exact: true }).fill('Storage estimate rejects');
  await diagnostics.getByRole('textbox', { name: 'Steps to reproduce', exact: true }).fill('Open system diagnostics with storage estimate rejecting.');
  const download = page.waitForEvent('download');
  await diagnostics.getByRole('button', { name: 'Download support report', exact: true }).click();
  const reportPath = await (await download).path();
  expect(reportPath).toBeTruthy();
  const report = JSON.parse(await readFile(reportPath!, 'utf8')) as {
    diagnostics: { checks: Record<string, string> };
  };
  expect.soft(report.diagnostics.checks.storageEstimate).toBe('unavailable');
});

test('missing storage estimate API is reported unsupported in diagnostics', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: undefined });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  const storageEstimate = diagnostics.locator('li').filter({ hasText: 'Browser storage estimate' }).locator('strong');
  await expect(storageEstimate).toHaveAttribute('data-status', 'unsupported');
  await expect(diagnostics.locator('.project-backup-warning[role="status"]')).toHaveCount(0);
});

test('diagnostics warns when estimated browser storage reaches 90 percent of quota', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true,
      value: async () => ({ usage: 900, quota: 1_000 }),
    });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  const storageEstimate = diagnostics.locator('li').filter({ hasText: 'Browser storage estimate' }).locator('strong');
  await expect(storageEstimate).toHaveAttribute('data-status', 'available');
  await expect(diagnostics.locator('.project-backup-warning[role="status"]')).toBeVisible();
});

test('diagnostics downloads a backup of the selected project', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Selected backup project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const selectedProject = dialog.locator('.project-list-item').filter({ hasText: 'Selected backup project' });
  const selectedProjectId = await selectedProject.getAttribute('data-project-id');
  expect(selectedProjectId).toBeTruthy();

  await dialog.locator('.project-create-row input').fill('Other backup project');
  await dialog.locator('.project-create-row').getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
  await selectedProject.click();

  const diagnostics = dialog.getByRole('region', { name: 'System diagnostics', exact: true });
  await diagnostics.getByRole('button', { name: 'Run diagnostics', exact: true }).click();
  const backupButton = diagnostics.getByRole('button', { name: 'Download backup of selected project', exact: true });
  await expect(backupButton).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await backupButton.click();
  const backupDownload = await downloadPromise;
  expect(backupDownload.suggestedFilename()).toBe(`threadpack-project-${selectedProjectId!.slice(0, 8)}-Selected backup project.jsonl`);
  const backupPath = await backupDownload.path();
  expect(backupPath).toBeTruthy();
  const backupText = await readFile(backupPath!, 'utf8');
  const backupProject = JSON.parse(backupText.split('\n')[0]!) as {
    type: string; projectId: string; project: { name: string };
  };

  expect(backupProject).toMatchObject({
    type: 'threadpack_project', projectId: selectedProjectId, project: { name: 'Selected backup project' },
  });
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

  const setupGuide = dialog.locator('.mcp-setup-guide');
  await expect(setupGuide).toHaveJSProperty('open', true);
  await expect(setupGuide.locator(':scope > summary')).toBeFocused();
  const details = dialog.locator('.project-detail');
  await expect(dialog.getByTestId('project-task-claims-empty')).toHaveText('No task claim activity has been recorded for this project.');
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

test('the task workbench creates a reviewable task and shows its lifecycle and claim state', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  if (!await dialog.locator('.project-list-item').count()) {
    await dialog.getByLabel('Project name', { exact: true }).first().fill('Task workbench project');
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  }

  await expect(dialog.getByTestId('project-task-claims-empty')).toBeVisible();
  const memory = dialog.locator('.project-memory');
  await memory.getByRole('button', { name: 'Tasks', exact: true }).click();
  const workbench = memory.locator('.project-task-workbench');
  await expect(workbench).toBeVisible();
  await expect(workbench).toContainText('Claim leases coordinate work but do not verify client identity.');

  await memory.getByRole('button', { name: 'Add task', exact: true }).click();
  const form = memory.locator('.memory-form');
  await expect(form.locator('select').nth(0)).toHaveValue('task');
  await form.locator('input').nth(0).fill('Prepare release handoff');
  await form.locator('textarea').nth(0).fill('Verify the release bundle before handoff.');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();

  const task = memory.locator('.memory-fact.needs-review').filter({ hasText: 'Verify the release bundle before handoff.' });
  await expect(task).toBeVisible();
  await expect(task.locator('.memory-task-progress')).toContainText('In progress');
  await expect(task.locator('.memory-status')).toContainText('Needs review');
  await expect(workbench.getByRole('button', { name: 'Current tasks', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const taskId = await task.getAttribute('data-fact-id');
  if (!taskId) throw new Error('The reviewable task should expose its fact id.');
  await task.locator('.memory-fact-actions').getByRole('button', { name: 'Update task', exact: true }).click();
  const taskEditForm = memory.locator('.memory-form');
  const updatedTaskStatement = 'Recheck the release bundle before handoff.';
  await taskEditForm.locator('textarea').nth(0).fill(updatedTaskStatement);
  await taskEditForm.locator('select').nth(1).selectOption('not-started');
  await taskEditForm.getByRole('button', { name: 'Save for review', exact: true }).click();

  const updatedTask = memory.locator('.memory-fact.needs-review').filter({ hasText: updatedTaskStatement });
  await expect(updatedTask).toHaveCount(1);
  await expect(updatedTask).toHaveAttribute('data-fact-id', taskId);
  await expect(memory.locator(`.memory-fact[data-fact-id="${taskId}"]`)).toHaveCount(1);
  await expect(updatedTask.locator('.memory-task-progress')).toContainText('Not started');
  await expect(updatedTask.locator('.memory-status')).toContainText('Needs review');
  await expect(updatedTask.locator('.memory-conflict-details')).toHaveCount(0);

  await setupLocalProjectTrust(page, dialog);
  await updatedTask.locator('.memory-fact-actions').getByRole('button', { name: 'Confirm', exact: true }).click();
  const confirmedTask = memory.locator('.memory-fact.confirmed').filter({ hasText: updatedTaskStatement });
  await expect(confirmedTask).toBeVisible();
  await expect(confirmedTask.locator('.memory-task-progress')).toContainText('Not started');
  await expect(confirmedTask).toContainText('Signed by this project’s local trusted key');
  await expect(confirmedTask).not.toContainText('authenticated client identity');

  await memory.getByRole('button', { name: 'Add task', exact: true }).click();
  const completedReviewForm = memory.locator('.memory-form');
  await completedReviewForm.locator('input').nth(0).fill('Archive completed release handoff');
  await completedReviewForm.locator('textarea').nth(0).fill('This completed task must stay current until review confirms it.');
  await completedReviewForm.locator('select').nth(1).selectOption('done');
  await completedReviewForm.locator('select').nth(2).selectOption('user');
  await completedReviewForm.getByRole('button', { name: 'Save for review', exact: true }).click();

  const completedReviewCandidate = memory.locator('.memory-fact.needs-review')
    .filter({ hasText: 'This completed task must stay current until review confirms it.' });
  await expect(completedReviewCandidate).toBeVisible();
  await expect(completedReviewCandidate).toBeFocused();
  await expect(completedReviewCandidate.locator('.memory-task-progress')).toContainText('Done');
  await expect(workbench.getByRole('button', { name: 'Current tasks', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(confirmedTask).toBeVisible();

  await completedReviewCandidate.getByRole('button', { name: 'Confirm', exact: true }).click();
  const completedTask = memory.locator('.memory-fact.confirmed')
    .filter({ hasText: 'This completed task must stay current until review confirms it.' });
  await expect(completedTask).toHaveCount(0);
  await expect(confirmedTask).toBeVisible();
  await workbench.getByRole('button', { name: 'Task history', exact: true }).click();
  await expect(completedTask).toBeVisible();
  await expect(confirmedTask).toHaveCount(0);
  const memoryBrowse = memory.locator('.memory-browse');
  const conflictsOnly = memoryBrowse.getByRole('checkbox', { name: 'Unresolved conflicts only' });
  const clearBrowse = memoryBrowse.getByRole('button', { name: 'Clear filters', exact: true });
  await expect(clearBrowse).toHaveCount(0);
  await conflictsOnly.check();
  await expect(memoryBrowse.getByLabel('Memory type')).toHaveValue('task');
  await expect(clearBrowse).toBeVisible();
  await conflictsOnly.uncheck();
  await expect(workbench.getByRole('button', { name: 'Task history', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(completedTask).toBeVisible();
  await expect(clearBrowse).toHaveCount(0);
  await workbench.getByRole('button', { name: 'Current tasks', exact: true }).click();

  await memory.getByRole('button', { name: 'Add task', exact: true }).click();
  const rejectionForm = memory.locator('.memory-form');
  await rejectionForm.locator('input').nth(0).fill('Retire obsolete demo task');
  await rejectionForm.locator('textarea').nth(0).fill('This demo task should remain in history after rejection.');
  await rejectionForm.locator('select').nth(1).selectOption('not-started');
  await rejectionForm.locator('select').nth(2).selectOption('user');
  await rejectionForm.getByRole('button', { name: 'Save for review', exact: true }).click();

  const rejectionCandidate = memory.locator('.memory-fact').filter({ hasText: 'This demo task should remain in history after rejection.' });
  await expect(rejectionCandidate.locator('.memory-status')).toContainText('Needs review');
  await rejectionCandidate.getByRole('button', { name: 'Reject', exact: true }).click();
  await rejectionCandidate.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  const rejectedTask = memory.locator('.memory-fact.rejected').filter({ hasText: 'This demo task should remain in history after rejection.' });
  await expect(rejectedTask).toHaveCount(0);
  await workbench.getByRole('button', { name: 'Task history', exact: true }).click();
  await expect(rejectedTask).toBeVisible();
  await expect(confirmedTask).toHaveCount(0);
  await workbench.getByRole('button', { name: 'Current tasks', exact: true }).click();
  await expect(confirmedTask).toBeVisible();
  await expect(rejectedTask).toHaveCount(0);
  await expect(dialog.getByTestId('project-task-claims-empty')).toBeVisible();
});

test('the decision register preserves review and separates current decisions from terminal history', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  if (!await dialog.locator('.project-list-item').count()) {
    await dialog.getByLabel('Project name', { exact: true }).first().fill('Decision register project');
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  }

  const memory = dialog.locator('.project-memory');
  await memory.getByRole('button', { name: 'Decisions', exact: true }).click();
  const register = memory.locator('.project-decision-register');
  await expect(register).toBeVisible();
  await memory.getByRole('button', { name: 'Add decision', exact: true }).click();

  const form = memory.locator('.memory-form');
  await expect(form.locator('select').nth(0)).toHaveValue('decision');
  await form.locator('input').nth(0).fill('Use signed release manifests');
  await form.locator('textarea').nth(0).fill('Every release candidate must include a verified manifest.');
  await form.locator('select').nth(1).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();

  const reviewDecision = memory.locator('.memory-fact.needs-review')
    .filter({ hasText: 'Every release candidate must include a verified manifest.' });
  await expect(reviewDecision).toBeVisible();
  await expect(reviewDecision.locator('.memory-status')).toContainText('Needs review');
  await expect(register.getByRole('button', { name: 'Current decisions', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await setupLocalProjectTrust(page, dialog);
  await reviewDecision.locator('.memory-fact-actions').getByRole('button', { name: 'Confirm', exact: true }).click();
  const confirmedDecision = memory.locator('.memory-fact.confirmed')
    .filter({ hasText: 'Every release candidate must include a verified manifest.' });
  await expect(confirmedDecision).toBeVisible();

  await memory.getByRole('button', { name: 'Add decision', exact: true }).click();
  const rejectionForm = memory.locator('.memory-form');
  await rejectionForm.locator('input').nth(0).fill('Keep unsigned release manifests');
  await rejectionForm.locator('textarea').nth(0).fill('This rejected choice must stay in decision history.');
  await rejectionForm.locator('select').nth(1).selectOption('user');
  await rejectionForm.getByRole('button', { name: 'Save for review', exact: true }).click();

  const rejectionCandidate = memory.locator('.memory-fact.needs-review')
    .filter({ hasText: 'This rejected choice must stay in decision history.' });
  await expect(rejectionCandidate).toBeVisible();
  await rejectionCandidate.getByRole('button', { name: 'Reject', exact: true }).click();
  await rejectionCandidate.getByRole('button', { name: 'Confirm rejection', exact: true }).click();

  const rejectedDecision = memory.locator('.memory-fact.rejected')
    .filter({ hasText: 'This rejected choice must stay in decision history.' });
  await expect(rejectedDecision).toHaveCount(0);
  await register.getByRole('button', { name: 'Decision history', exact: true }).click();
  await expect(rejectedDecision).toBeVisible();
  await expect(confirmedDecision).toHaveCount(0);
  await expect(memory.locator('.memory-fact').filter({ hasText: 'Use signed release manifests' })).toHaveCount(0);
  await register.getByRole('button', { name: 'Current decisions', exact: true }).click();
  await expect(confirmedDecision).toBeVisible();
  await expect(rejectedDecision).toHaveCount(0);
});

test('copying a readable register writes the matching decision or task Markdown', async ({ page }) => {
  await page.addInitScript(() => {
    const testWindow = window as Window & { __registerMarkdownClipboard?: string };
    testWindow.__registerMarkdownClipboard = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => { testWindow.__registerMarkdownClipboard = value; } },
    });
  });
  await page.goto('/');
  const dialog = await openProjects(page);
  if (!await dialog.locator('.project-list-item').count()) {
    await dialog.getByLabel('Project name', { exact: true }).first().fill('Register copy project');
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  }

  const memory = dialog.locator('.project-memory');
  await memory.getByRole('button', { name: 'Decisions', exact: true }).click();
  await memory.getByRole('button', { name: 'Add decision', exact: true }).click();
  let form = memory.locator('.memory-form');
  await form.locator('input').nth(0).fill('Copyable decision fixture');
  await form.locator('textarea').nth(0).fill('Decision Markdown should be copied.');
  await form.locator('select').nth(1).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  const decisionRegister = memory.locator('.project-decision-register');
  await decisionRegister.getByRole('button', { name: 'Copy readable register', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __registerMarkdownClipboard?: string })
    .__registerMarkdownClipboard ?? '')).toContain('# Decision register');
  await expect.poll(() => page.evaluate(() => (window as Window & { __registerMarkdownClipboard?: string })
    .__registerMarkdownClipboard ?? '')).toContain('Copyable decision fixture');

  await memory.getByRole('button', { name: 'All memory', exact: true }).click();
  await memory.getByRole('button', { name: 'Tasks', exact: true }).click();
  await memory.getByRole('button', { name: 'Add task', exact: true }).click();
  form = memory.locator('.memory-form');
  await form.locator('input').nth(0).fill('Copyable task fixture');
  await form.locator('textarea').nth(0).fill('Task Markdown should be copied.');
  await form.locator('select').nth(1).selectOption('in-progress');
  await form.locator('select').nth(2).selectOption('user');
  await form.getByRole('button', { name: 'Save for review', exact: true }).click();
  const taskWorkbench = memory.locator('.project-task-workbench');
  await taskWorkbench.getByRole('button', { name: 'Copy readable register', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __registerMarkdownClipboard?: string })
    .__registerMarkdownClipboard ?? '')).toContain('# Project task register');
  await expect.poll(() => page.evaluate(() => (window as Window & { __registerMarkdownClipboard?: string })
    .__registerMarkdownClipboard ?? '')).toContain('Copyable task fixture');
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
  const projectId = await dialog.locator('.project-list-item').filter({ hasText: 'Archived project' }).getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  const setupGuide = dialog.locator('.mcp-setup-guide');
  await expect(setupGuide).toHaveJSProperty('open', true);
  await setupGuide.locator(':scope > summary').click();
  await expect(setupGuide).toHaveJSProperty('open', false);
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();

  await expect(dialog.getByRole('heading', { name: 'Start your first project' })).toHaveCount(0);
  await expect(dialog.locator('.project-create-row')).toBeVisible();
  const archivedItem = dialog.getByRole('region', { name: 'Archived projects' }).locator(`.project-archived-item[data-project-id="${projectId}"]`);
  await expect(archivedItem).toContainText('Archived project');
  const restore = archivedItem.getByRole('button', { name: 'Restore', exact: true });
  await expect(restore).toBeFocused();
  await restore.click();
  await expect(dialog.locator('.project-list-item')).toContainText('Archived project');
  await expect(setupGuide).toHaveJSProperty('open', false);
  await expect(setupGuide.locator(':scope > summary')).not.toBeFocused();
});

test('an archived project can download its backup without being restored', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Archived backup project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const project = dialog.locator('.project-list-item').filter({ hasText: 'Archived backup project' });
  const projectId = await project.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  const archived = dialog.getByRole('region', { name: 'Archived projects', exact: true })
    .locator(`.project-archived-item[data-project-id="${projectId}"]`);
  await expect(archived).toContainText('Archived backup project');
  const download = page.waitForEvent('download');
  await archived.getByRole('button', { name: 'Download backup', exact: true }).click();
  expect((await download).suggestedFilename()).toBe(`threadpack-project-${projectId!.slice(0, 8)}-Archived backup project.jsonl`);
});

test('a stale archived project restore refreshes the library without a generic error', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Stale restore alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const alphaId = await dialog.locator('.project-list-item').filter({ hasText: 'Stale restore alpha' }).getAttribute('data-project-id');
  expect(alphaId).toBeTruthy();

  await dialog.getByLabel('Project name', { exact: true }).fill('Stale restore beta');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const betaId = await dialog.locator('.project-list-item').filter({ hasText: 'Stale restore beta' }).getAttribute('data-project-id');
  expect(betaId).toBeTruthy();

  await dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  await dialog.locator(`.project-list-item[data-project-id="${betaId}"]`).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();

  const archived = dialog.getByRole('region', { name: 'Archived projects', exact: true });
  const staleAlpha = archived.locator(`.project-archived-item[data-project-id="${alphaId}"]`);
  const archivedBeta = archived.locator(`.project-archived-item[data-project-id="${betaId}"]`);
  await expect(staleAlpha).toBeVisible();
  await expect(archivedBeta).toBeVisible();

  const otherPage = await page.context().newPage();
  try {
    await otherPage.goto('/');
    const otherDialog = await openProjects(otherPage);
    const otherArchived = otherDialog.getByRole('region', { name: 'Archived projects', exact: true });
    await otherArchived.locator(`.project-archived-item[data-project-id="${alphaId}"]`)
      .getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(otherDialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toBeVisible();
    await expect(otherArchived.locator(`.project-archived-item[data-project-id="${alphaId}"]`)).toHaveCount(0);

    // The original tab deliberately keeps its stale archived row until its Restore action runs.
    await expect(staleAlpha).toBeVisible();
    await staleAlpha.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toBeVisible();
    await expect(archived.locator(`.project-archived-item[data-project-id="${alphaId}"]`)).toHaveCount(0);
    await expect(archivedBeta).toBeVisible();
    await expect(dialog.locator('.project-error[role="alert"]')).toHaveCount(0);
  } finally {
    await otherPage.close();
  }
});

test('archived project deletion stays bound to the selected project and offers backup escape', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Archived delete alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const alpha = dialog.locator('.project-list-item').filter({ hasText: 'Archived delete alpha' });
  const alphaId = await alpha.getAttribute('data-project-id');
  expect(alphaId).toBeTruthy();

  await dialog.getByLabel('Project name', { exact: true }).fill('Archived delete beta');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const beta = dialog.locator('.project-list-item').filter({ hasText: 'Archived delete beta' });
  const betaId = await beta.getAttribute('data-project-id');
  expect(betaId).toBeTruthy();

  await dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  await dialog.locator(`.project-list-item[data-project-id="${betaId}"]`).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();

  const archivedRegion = dialog.getByRole('region', { name: 'Archived projects', exact: true });
  const archivedAlpha = archivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`);
  const archivedBeta = archivedRegion.locator(`.project-archived-item[data-project-id="${betaId}"]`);
  await expect(archivedAlpha).toBeVisible();
  await expect(archivedBeta).toBeVisible();

  await archivedAlpha.getByRole('button', { name: 'Delete project', exact: true }).click();
  const confirmation = archivedAlpha.locator('.project-confirm');
  await expect(confirmation).toBeVisible();
  const download = page.waitForEvent('download');
  await confirmation.getByRole('button', { name: 'Download backup', exact: true }).click();
  expect((await download).suggestedFilename()).toBe(`threadpack-project-${alphaId!.slice(0, 8)}-Archived delete alpha.jsonl`);
  await expect(confirmation).toBeVisible();
  await expect(archivedAlpha).toBeVisible();
  await expect(archivedBeta).toBeVisible();

  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(archivedAlpha.locator('.project-confirm')).toHaveCount(0);
  await expect(archivedAlpha).toBeVisible();
  await expect(archivedBeta).toBeVisible();

  await archivedAlpha.getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(archivedAlpha.locator('.project-confirm')).toBeVisible();
  await archivedAlpha.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toBeVisible();
  await dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  const rearchivedAlpha = archivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`);
  await expect(rearchivedAlpha).toBeVisible();
  await expect(rearchivedAlpha.locator('.project-confirm')).toHaveCount(0);

  await rearchivedAlpha.getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(rearchivedAlpha.locator('.project-confirm')).toBeVisible();
  const otherPage = await page.context().newPage();
  try {
    await otherPage.goto('/');
    const otherDialog = await openProjects(otherPage);
    const otherArchivedRegion = otherDialog.getByRole('region', { name: 'Archived projects', exact: true });
    const otherArchivedAlpha = otherArchivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`);
    await expect(otherArchivedAlpha).toBeVisible();
    await otherArchivedAlpha.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(otherDialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toBeVisible();
    await expect(otherArchivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`)).toHaveCount(0);

    // The first tab still has the old archived row and confirmation open.
    await rearchivedAlpha.locator('.project-confirm').getByRole('button', { name: 'Delete project', exact: true }).click();
    await expect(dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toBeVisible();
    await expect(archivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`)).toHaveCount(0);
    await expect(archivedRegion.locator(`.project-archived-item[data-project-id="${betaId}"]`)).toBeVisible();
  } finally {
    await otherPage.close();
  }

  await dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`).click();
  await dialog.getByRole('button', { name: 'Archive project', exact: true }).click();
  const finalArchivedAlpha = archivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`);
  await expect(finalArchivedAlpha).toBeVisible();
  await expect(finalArchivedAlpha.locator('.project-confirm')).toHaveCount(0);

  await finalArchivedAlpha.getByRole('button', { name: 'Delete project', exact: true }).click();
  await finalArchivedAlpha.locator('.project-confirm').getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(archivedRegion.locator(`.project-archived-item[data-project-id="${alphaId}"]`)).toHaveCount(0);
  await expect(archivedRegion.locator(`.project-archived-item[data-project-id="${betaId}"]`)).toBeVisible();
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
  await history.getByRole('button', { name: 'Confirm restore', exact: true }).click();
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
  const historySearch = dialog.getByLabel('Search project history…', { exact: true });
  await historySearch.fill('PROJECT_ALPHA_PRIVATE_MARKER');
  await expect(dialog.locator('.project-session-item')).toHaveCount(0);
  const clearHistorySearch = dialog.getByRole('button', { name: 'Clear filters', exact: true });
  await clearHistorySearch.click();
  await expect(historySearch).toHaveValue('');
  await expect(historySearch).toBeFocused();

  await dialog.getByRole('button', { name: 'Delete project', exact: true }).click();
  await dialog.locator('.project-confirm').getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(dialog.locator('.project-list-item')).toHaveCount(1);
  await expect(dialog.locator('.project-list-item')).toContainText('Project Alpha');
  await expect(dialog.locator('.project-session-item')).toHaveCount(1);
});

test('delete confirmation offers a backup escape without deleting the project', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Backup before delete');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const project = dialog.locator('.project-list-item').filter({ hasText: 'Backup before delete' });
  const projectId = await project.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  await dialog.locator('.project-detail-heading').getByRole('button', { name: 'Delete project', exact: true }).click();
  const confirmation = dialog.locator('.project-detail .project-confirm');
  await expect(confirmation).toBeVisible();
  const download = page.waitForEvent('download');
  await confirmation.getByRole('button', { name: 'Download backup', exact: true }).click();
  expect((await download).suggestedFilename()).toBe(`threadpack-project-${projectId!.slice(0, 8)}-Backup before delete.jsonl`);
  await expect(confirmation).toBeVisible();
  await expect(dialog.locator(`.project-list-item[data-project-id="${projectId}"]`)).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog.locator('.project-detail .project-confirm')).toHaveCount(0);
  await expect(dialog.locator(`.project-list-item[data-project-id="${projectId}"]`)).toBeVisible();
});

test('reopening the project library keeps the most recently selected active project for this app session', async ({ page }) => {
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Project Alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const alpha = dialog.locator('.project-list-item').filter({ hasText: 'Project Alpha' });
  const alphaId = await alpha.getAttribute('data-project-id');
  expect(alphaId).toBeTruthy();

  await dialog.getByLabel('Project name', { exact: true }).fill('Project Beta');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await alpha.click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Project Alpha');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  dialog = await openProjects(page);
  await expect(dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Project Alpha');
});

test('delete confirmation stays bound to the project that opened it', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Project Alpha');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const alpha = dialog.locator('.project-list-item').filter({ hasText: 'Project Alpha' });
  const alphaId = await alpha.getAttribute('data-project-id');
  expect(alphaId).toBeTruthy();

  await dialog.getByLabel('Project name', { exact: true }).fill('Project Beta');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const beta = dialog.locator('.project-list-item').filter({ hasText: 'Project Beta' });
  const betaId = await beta.getAttribute('data-project-id');
  expect(betaId).toBeTruthy();

  await alpha.click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Project Alpha');
  await dialog.locator('.project-detail-heading').getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(dialog.locator('.project-detail .project-confirm')).toBeVisible();

  await beta.click();
  await expect(dialog.locator('.project-detail-heading h3')).toHaveText('Project Beta');
  await expect(dialog.locator('.project-detail .project-confirm')).toHaveCount(0);
  await dialog.locator('.project-detail-heading').getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(dialog.locator('.project-detail .project-confirm')).toBeVisible();
  await expect(dialog.locator('.project-list-item')).toHaveCount(2);
  await expect(dialog.locator(`.project-list-item[data-project-id="${alphaId}"]`)).toBeVisible();
  await expect(dialog.locator(`.project-list-item[data-project-id="${betaId}"]`)).toBeVisible();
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
  const indexedDbDiagnostic = diagnostics.locator('li').filter({ hasText: 'Local project database' });
  await expect(indexedDbDiagnostic).toContainText('Unavailable');
  await expect(indexedDbDiagnostic).toContainText('Allow this site to use browser storage. Back up projects before clearing site data.');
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

test('MCP setup guide generates a project-scoped read-only client snippet by default', async ({ page }) => {
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('MCP guide project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const projectId = await dialog.locator('.project-list-item').getAttribute('data-project-id');
  expect(projectId).toBeTruthy();

  await dialog.getByText('MCP client setup guide', { exact: true }).click();
  await dialog.getByLabel('ThreadPack CLI command').fill('C:\\Tools\\ThreadPack\\threadpack.cmd');
  await dialog.getByLabel('Full shared backup path').fill('C:\\Project Data\\project-state.jsonl');
  const snippet = dialog.getByLabel('Configuration snippet');
  const readonlyValue = await snippet.inputValue();
  expect(readonlyValue).toMatch(/^\[mcp_servers\.threadpack\]/);
  expect(readonlyValue).toContain('"--project-id"');
  expect(readonlyValue).toContain(projectId!);
  expect(readonlyValue).toContain('"--read-only"');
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

  await expect(dialog.getByLabel('Embed the token in the generated client configuration')).toHaveCount(0);
  await expect(dialog.getByLabel('One-time client token')).toHaveCount(0);

  await dialog.getByLabel('Allow candidate updates').uncheck();
  await dialog.getByLabel('Allow task coordination').check();
  const taskValue = await snippet.inputValue();
  expect(taskValue).toContain('"--allow-task-coordination"');
  expect(taskValue).not.toContain('"--allow-candidate-updates"');

  await dialog.getByLabel('Client format').selectOption('workbuddy');
  const jsonValue = await snippet.inputValue();
  expect(JSON.parse(jsonValue).mcpServers.threadpack.command).toBe('C:\\Tools\\ThreadPack\\threadpack.cmd');
  const jsonArguments = JSON.parse(jsonValue).mcpServers.threadpack.args as string[];
  expect(jsonArguments).toContain('--project-id');
  expect(jsonArguments).toContain('--allow-task-coordination');
  expect(jsonArguments).toContain('workbuddy');
  expect(jsonArguments).toContain('--client-registry');
  expect(jsonArguments).toContain('THREADPACK_CLIENT_TOKEN');
  expect(JSON.parse(jsonValue).mcpServers.threadpack.env).toBeUndefined();
  expect(jsonValue).not.toContain('A'.repeat(43));
  for (const clientFormat of ['claude-code', 'generic']) {
    await dialog.getByLabel('Client format').selectOption(clientFormat);
    const clientConfiguration = JSON.parse(await snippet.inputValue()) as { mcpServers: { threadpack: { command: string; args: string[] } } };
    expect(clientConfiguration.mcpServers.threadpack.command).toBe('C:\\Tools\\ThreadPack\\threadpack.cmd');
    expect(clientConfiguration.mcpServers.threadpack.args).toContain('--project-id');
    expect(clientConfiguration.mcpServers.threadpack.args).toContain(projectId!);
  }
});

test('MCP setup guide steps are localized and keyboard-operable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  let dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('Localized MCP setup project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  const locales = [
    { label: 'English', dialog: 'Local project library', title: 'MCP client setup guide', heading: 'Apply and check this configuration', install: 'Choose a command already available on PATH, or download the standalone .mjs CLI from Releases', paths: 'Choose a local backup path', apply: 'Copy the snippet into the selected client', check: 'Run the generated local check command below with its shown options' },
    { label: '简体中文', dialog: '本地项目库', title: 'MCP 客户端配置引导', heading: '应用并检查此配置', install: '可选择客户端 PATH 中已有的命令，或从 Releases 下载独立 .mjs CLI', paths: '选择本地备份路径', apply: '将配置片段复制到所选客户端', check: '使用下方生成的检查命令及其参数' },
    { label: '日本語', dialog: 'ローカルプロジェクトライブラリ', title: 'MCP クライアント設定ガイド', heading: '設定の適用と確認', install: 'PATH 上のコマンドを使うか、Releases からスタンドアロン .mjs CLI をダウンロード', paths: 'ローカルバックアップのパスを選びます', apply: '生成した設定を選択したクライアントの MCP 設定にコピー', check: '下に生成されるローカル確認コマンドとそのオプション' },
    { label: 'Français', dialog: 'Bibliothèque de projets locale', title: 'Guide de configuration du client MCP', heading: 'Appliquer et vérifier cette configuration', install: 'Utilisez une commande disponible dans le PATH ou téléchargez le CLI autonome .mjs depuis Releases', paths: 'Choisissez un chemin de sauvegarde local', apply: 'Copiez l’extrait dans la configuration MCP du client choisi', check: 'Exécutez la commande de vérification locale générée ci-dessous avec ses options' },
    { label: 'Español', dialog: 'Biblioteca local de proyectos', title: 'Guía de configuración del cliente MCP', heading: 'Aplica y comprueba esta configuración', install: 'Usa un comando disponible en PATH o descarga el CLI independiente .mjs desde Releases', paths: 'Elige una ruta local para la copia', apply: 'Copia el fragmento en la configuración MCP del cliente elegido', check: 'Ejecuta el comando local de comprobación generado abajo con las opciones indicadas' },
  ];

  for (const locale of locales) {
    await languagePicker.selectOption({ label: locale.label });
    dialog = page.getByRole('dialog', { name: locale.dialog, exact: true });
    const guide = dialog.locator('.mcp-setup-guide');
    const summary = guide.locator(':scope > summary');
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
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(guide).not.toHaveJSProperty('open', true);
  }
});

test('MCP activity panel localizes and summarizes a selected log without exposing record content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const dialog = await openProjects(page);
  await dialog.getByLabel('Project name', { exact: true }).fill('MCP activity project');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();

  const guide = dialog.locator('.mcp-setup-guide');
  await guide.locator(':scope > summary').click();
  const log = [
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'server_started', timestamp: '2001-01-01T00:00:00.000Z' },
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'client_initialize_received', timestamp: '2001-01-01T00:00:01.000Z', clientName: 'private-client-sentinel' },
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'tool_call', timestamp: '2001-01-01T00:00:02.000Z', toolName: 'threadpack_project_context', query: 'private-query-sentinel' },
    { format: 'threadpack_mcp_connection_log', version: 1, event: 'server_stopped', timestamp: '2001-01-01T00:00:03.000Z', serverPath: 'private-server-path-sentinel' },
  ].map(record => JSON.stringify(record)).join('\n') + '\n';
  const fileInput = guide.locator('input[type="file"]');
  await fileInput.setInputFiles({ name: 'private-log-name.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(log) });

  const locales = [
    { label: 'English', dialog: 'Local project library', title: 'Observed MCP activity', select: 'Select a metadata log file', activity: 'Tool call observed', server: 'Server stop event observed', liveClaim: 'Currently connected' },
    { label: '简体中文', dialog: '本地项目库', title: '日志中观察到的 MCP 活动', select: '选择元数据日志文件', activity: '观察到工具调用', server: '观察到服务器停止事件', liveClaim: '当前仍有连接' },
    { label: '日本語', dialog: 'ローカルプロジェクトライブラリ', title: 'ログで確認された MCP アクティビティ', select: 'メタデータログを選択', activity: 'ツール呼び出しを確認', server: 'サーバー停止イベントを確認', liveClaim: '現在接続中' },
    { label: 'Français', dialog: 'Bibliothèque de projets locale', title: 'Activité MCP observée', select: 'Choisir un journal de métadonnées', activity: 'Appel d’outil observé', server: 'Événement d’arrêt du serveur observé', liveClaim: 'actuellement connecté' },
    { label: 'Español', dialog: 'Biblioteca local de proyectos', title: 'Actividad de MCP observada', select: 'Seleccionar registro de metadatos', activity: 'Llamada a herramienta observada', server: 'Evento de detención del servidor observado', liveClaim: 'conectado actualmente' },
  ];
  const languagePicker = page.getByLabel('Language / 语言', { exact: true });
  for (const locale of locales) {
    await languagePicker.selectOption({ label: locale.label });
    const localizedDialog = page.getByRole('dialog', { name: locale.dialog, exact: true });
    const localizedGuide = localizedDialog.locator('.mcp-setup-guide');
    const activityPanel = localizedGuide.getByRole('region', { name: locale.title, exact: true });
    await expect(activityPanel.getByLabel(locale.select, { exact: true })).toBeAttached();
    await expect(activityPanel.locator('input[type="file"]')).toHaveCSS('clip-path', 'inset(50%)');
    const result = activityPanel.getByRole('status');
    await expect(result).toContainText(locale.activity);
    await expect(result).toContainText(locale.server);
    await expect(result.locator('time[datetime="2001-01-01T00:00:02.000Z"]')).toBeAttached();
    await expect(result.locator('time[datetime="2001-01-01T00:00:03.000Z"]')).toBeAttached();
    await expect(result).not.toContainText(locale.liveClaim);
    await expectReadableContrast(activityPanel.locator('h3'));
    await expectReadableContrast(activityPanel.locator('p'));
  }

  await languagePicker.selectOption({ label: 'English' });
  const englishPanel = page.getByRole('region', { name: 'Observed MCP activity', exact: true });
  const result = englishPanel.getByRole('status');
  const displayed = await englishPanel.innerText();
  expect(displayed).not.toContain('private-client-sentinel');
  expect(displayed).not.toContain('private-query-sentinel');
  expect(displayed).not.toContain('private-server-path-sentinel');
  expect(displayed).not.toContain('threadpack_project_context');
  expect(displayed).toContain('private-log-name.jsonl');
  expect(displayed).not.toContain('Client connected');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const chooser = page.waitForEvent('filechooser');
  await englishPanel.locator('.mcp-activity-file').click();
  await (await chooser).setFiles([]);
  await expect(result).toContainText('Tool call observed');

  const keyboardChooser = page.waitForEvent('filechooser');
  const hiddenInput = englishPanel.getByLabel('Select a metadata log file', { exact: true });
  await hiddenInput.focus();
  await expect(hiddenInput).toBeFocused();
  await expect(englishPanel.locator('.mcp-activity-file')).toHaveCSS('outline-style', 'solid');
  await hiddenInput.press('Enter');
  await (await keyboardChooser).setFiles([]);
  await expect(result).toContainText('Tool call observed');

  await fileInput.setInputFiles({ name: 'broken.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(`${log.slice(0, -1)}{"truncated":`) });
  await expect(result).toContainText('This is not a complete, supported ThreadPack MCP log.');
  await expect(result).not.toContainText('Tool call observed');
  await expect(result).not.toContainText('private-log-name.jsonl');
  await expect(englishPanel.getByRole('button', { name: 'Download sanitized activity summary', exact: true })).toHaveCount(0);
  await expect(englishPanel.getByRole('button', { name: 'Copy sanitized activity summary JSON', exact: true })).toHaveCount(0);
  await expect(result).not.toContainText('private-query-sentinel');

  await fileInput.setInputFiles({ name: 'empty.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.alloc(0) });
  await expect(result).toHaveText('This log has no entries.');
});
