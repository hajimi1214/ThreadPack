import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { bindNewConversationEvidence, prepareEvidenceRevision } from '../../src/projects/evidence-binding';
import type { MemoryEvidence, ProjectMemoryFact } from '../../src/projects/memory-types';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import { setupLocalProjectTrust } from './helpers/project-trust';

test.use({ serviceWorkers: 'block' });

const sourceProjectId = 'synthetic-revision-confirmation';
const fixtureTime = Date.UTC(2026, 0, 3, 12);
const projectName = 'Revision confirmation project A';
const sessionTitle = 'Conversation selected for revision restore';
const originalStatement = 'The original synthetic conversation content.';
const currentStatement = 'The updated synthetic conversation content.';
type StoredRecord = Record<string, unknown>;
type Snapshot = Record<string, StoredRecord[]>;

function fingerprint(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

async function revisionBackup(): Promise<string> {
  const records: StoredRecord[] = [];
  let evidence: MemoryEvidence | undefined;
  for (const [sessionId, title] of [['main-session', sessionTitle], ['other-session', 'Another saved conversation']]) {
    const revisions: StoredRecord[] = [];
    for (const [index, statement] of [originalStatement, currentStatement].entries()) {
      const version = index + 1;
      const content = `${JSON.stringify({ id: 'source-message', role: 'user', content: statement })}\n`;
      const sourceName = `${sessionId}-v${version}.jsonl`;
      const revision = await prepareEvidenceRevision({ projectId: sourceProjectId, sessionId: sessionId!, version,
        content, fingerprint: fingerprint(content), sourceIdentity: { platform: 'generic', sourceName, sourceId: sessionId } });
      revisions.push({ type: 'revision', data: { sessionId, version, content, fingerprint: revision.fingerprint,
        title, sourceName, platform: 'generic', sourceId: sessionId, format: 'Messages JSON export', messageCount: 1,
        createdAt: fixtureTime + version } });
      if (sessionId === 'main-session' && version === 2) {
        evidence = await bindNewConversationEvidence({ id: 'retained-revision-evidence', kind: 'conversation',
          reference: `${title} · v2`, quote: currentStatement, projectId: sourceProjectId, sourceProjectId,
          sessionId, version, messageId: 'source-message', recordedAt: fixtureTime + 2, verification: 'source-matched',
        }, revision);
      }
    }
    const current = revisions.at(-1)!.data as StoredRecord;
    records.push({ type: 'session', data: { id: sessionId, sessionKey: `source:generic:${sessionId}`, title,
      sourceName: current.sourceName, platform: 'generic', sourceId: sessionId, format: 'Messages JSON export',
      messageCount: 1, fingerprint: current.fingerprint, currentVersion: 2, createdAt: fixtureTime, updatedAt: fixtureTime + 2 } }, ...revisions);
  }
  if (!evidence) throw new Error('The synthetic revision evidence is missing.');
  const fact: ProjectMemoryFact = { key: `${sourceProjectId}\0retained-memory`, id: 'retained-memory', projectId: sourceProjectId,
    category: 'decision', topic: 'Keep this memory confirmation unchanged', normalizedTopic: 'keep this memory confirmation unchanged',
    statement: 'This synthetic memory retains its version-two citation.', origin: 'user', status: 'needs-review',
    statusHistory: [{ status: 'needs-review', changedAt: fixtureTime + 3 }], revision: 1,
    evidence: [evidence], conflictsWith: [], createdAt: fixtureTime + 3, updatedAt: fixtureTime + 3 };
  records.push({ type: 'memory', fingerprint: fingerprint(JSON.stringify(fact)), data: fact });
  records.unshift({ type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
    project: { name: projectName, summary: 'Synthetic historical revision confirmation fixtures.', importantNotes: '',
      createdAt: fixtureTime, updatedAt: fixtureTime + 3 }, sessionCount: 2, revisionCount: 4, factCount: 1,
    updateCount: 0, claimCount: 0, trustStateCount: 0, trustEventCount: 0 });
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function readSnapshot(page: Page, projectId: string): Promise<Snapshot> {
  return page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const names = ['projects', 'sessions', 'revisions', 'memory', 'projectTrust', 'trustEvents'];
      const transaction = database.transaction(names, 'readonly');
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
      const rows = await Promise.all(names.map(name => new Promise<[string, StoredRecord[]]>((resolve, reject) => {
        const operation = transaction.objectStore(name).getAll();
        operation.onsuccess = () => resolve([name, (operation.result as StoredRecord[])
          .filter(record => name === 'projects' ? record.id === id : record.projectId === id)
          .sort((first, second) => JSON.stringify(first).localeCompare(JSON.stringify(second)))]);
        operation.onerror = () => reject(operation.error);
      })));
      await completed;
      return Object.fromEntries(rows);
    } finally { database.close(); }
  }, projectId);
}

function session(snapshot: Snapshot, sessionId = 'main-session'): StoredRecord {
  const record = snapshot.sessions!.find(candidate => candidate.id === sessionId);
  if (!record) throw new Error(`Missing synthetic session ${sessionId}.`);
  return record;
}

test('historical revision restore requires a scoped confirmation and preserves existing history and trust', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).first().fill('Revision confirmation project B');
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: 'Revision confirmation project B' });
  await expect(otherProject).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'synthetic-revision-confirmation.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(await revisionBackup()) });
  const restoreBackup = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
    .getByRole('button', { name: 'Restore as a separate project', exact: true });
  await expect(restoreBackup).toBeEnabled({ timeout: 30_000 });
  await restoreBackup.click();
  const imported = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(imported).toBeVisible({ timeout: 30_000 });
  const projectId = await imported.getAttribute('data-project-id');
  expect(projectId).toBeTruthy();
  const mainSession = dialog.locator('.project-session-item[data-session-id="main-session"]');
  const otherSession = dialog.locator('.project-session-item[data-session-id="other-session"]');
  await expect(mainSession).toContainText('Version 2');

  await setupLocalProjectTrust(page, dialog);
  const memory = dialog.locator('.memory-fact[data-fact-id="retained-memory"]');
  await memory.locator('.memory-fact-actions').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(memory).toHaveClass(/confirmed/, { timeout: 30_000 });
  await expect(memory).toContainText('Signed by this project’s local trusted key');

  await page.evaluate(() => {
    const prototype = IDBIndex.prototype as unknown as {
      getAll: (this: IDBIndex, query?: IDBKeyRange | IDBValidKey) => IDBRequest;
    };
    const originalGetAll = prototype.getAll;
    let failNextRevisionRead = true;
    prototype.getAll = function (query) {
      if (failNextRevisionRead && this.name === 'projectSession') {
        failNextRevisionRead = false;
        const request = { error: new DOMException('Synthetic history read failure.', 'UnknownError') } as IDBRequest;
        queueMicrotask(() => request.onerror?.call(request, new Event('error')));
        return request;
      }
      return originalGetAll.call(this, query);
    };
  });
  await otherSession.getByRole('button', { name: 'Version history', exact: true }).click();
  const staleHistory = dialog.locator('.project-history');
  const historyLoadError = staleHistory.locator('.project-history-read-error');
  await expect(historyLoadError).toContainText(dictionary('en').projectSessionLoadFailed);
  await historyLoadError.getByRole('button', { name: dictionary('en').projectSessionRetry, exact: true }).click();
  const staleRevision = staleHistory.locator('.project-history-item[data-revision-version="1"]');
  await expect(staleRevision).toHaveCount(1);
  const confirmation = dialog.locator('.project-revision-restore-confirmation');
  await staleRevision.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(confirmation).toContainText('Restore version v1');
  const staleRecordBefore = (await readSnapshot(page, projectId!)).revisions!
    .find(revision => revision.sessionId === 'other-session' && revision.version === 1)!;
  await page.evaluate(async id => {
    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction('revisions', 'readwrite');
      const revisions = transaction.objectStore('revisions');
      const getRevision = revisions.get([id, 'other-session', 1]);
      getRevision.onsuccess = () => {
        const revision = getRevision.result as { content: string } | undefined;
        if (!revision) { transaction.abort(); return; }
        revision.content += ' ';
        revisions.put(revision);
      };
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
      });
    } finally { database.close(); }
  }, projectId!);
  const before = await readSnapshot(page, projectId!);
  const staleRecordAfter = before.revisions!.find(revision => revision.sessionId === 'other-session' && revision.version === 1);
  expect(staleRecordAfter).toBeTruthy();
  expect(staleRecordAfter!.content).not.toBe(staleRecordBefore.content);
  expect(staleRecordAfter!.fingerprint).toBe(staleRecordBefore.fingerprint);
  await confirmation.getByRole('button', { name: 'Confirm restore', exact: true }).click();
  await expect(dialog.locator('.project-error').first()).toContainText('This project history entry failed its integrity check.');
  await expect(confirmation).toHaveCount(0);
  await expect(staleRevision).toHaveCount(1);
  await expect(staleRevision.getByRole('button', { name: 'Open', exact: true })).toBeDisabled();
  const staleRestoreButton = staleRevision.getByRole('button', { name: 'Restore', exact: true });
  await expect(staleRestoreButton).toBeDisabled();
  expect(await readSnapshot(page, projectId!)).toEqual(before);

  await mainSession.getByRole('button', { name: 'Version history', exact: true }).click();
  expect(before.trustEvents!.length).toBeGreaterThan(0);
  const history = dialog.locator('.project-history');
  const firstRevision = history.locator('.project-history-item[data-revision-version="1"]');
  await expect(history.locator('.project-history-item')).toHaveCount(2);

  for (const locale of SUPPORTED_LANGUAGES) {
    const t = dictionary(locale.code);
    await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
    await expect(history).toHaveAttribute('data-session-id', 'main-session');
    const trigger = firstRevision.getByRole('button', { name: t.projectRestoreRevision, exact: true });
    await trigger.click();
    await expect(confirmation).toContainText(t.projectRevisionRestoreQuestion.replace('{version}', '1'));
    await expect(confirmation.locator('strong')).toHaveText(sessionTitle);
    await expect(confirmation).toContainText(t.projectRestoreRevisionDuplicateHint);
    await expect(confirmation.getByRole('button', { name: t.projectRestoreRevisionConfirm, exact: true })).toBeEnabled();
    const cancel = confirmation.getByRole('button', { name: t.cancel, exact: true });
    await expect(cancel).toBeFocused();
    expect(await readSnapshot(page, projectId!)).toEqual(before);
    if (locale.code === 'en') await cancel.press('Escape');
    else await cancel.click();
    await expect(confirmation).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await readSnapshot(page, projectId!)).toEqual(before);
  }
  await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
  const trigger = firstRevision.getByRole('button', { name: 'Restore', exact: true });
  await trigger.click();
  await otherSession.getByRole('button', { name: 'Version history', exact: true }).click();
  await expect(history).toHaveAttribute('data-session-id', 'other-session');
  await expect(confirmation).toHaveCount(0);
  expect(await readSnapshot(page, projectId!)).toEqual(before);
  await mainSession.getByRole('button', { name: 'Version history', exact: true }).click();
  await trigger.click();
  await otherProject.click();
  await expect(confirmation).toHaveCount(0);
  await expect(history).toHaveCount(0);
  expect(await readSnapshot(page, projectId!)).toEqual(before);
  await imported.click();
  await mainSession.getByRole('button', { name: 'Version history', exact: true }).click();
  await trigger.click();
  await expect(confirmation).toContainText('Restore version v1');
  expect(await readSnapshot(page, projectId!)).toEqual(before);
  // Two synchronous activations exercise the guard before React can disable the button.
  await confirmation.getByRole('button', { name: 'Confirm restore', exact: true }).evaluate(button => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(mainSession).toContainText('Version 3', { timeout: 30_000 });
  await expect(confirmation).toHaveCount(0);
  await expect(trigger).toBeFocused();
  const restored = await readSnapshot(page, projectId!);
  expect(session(restored).currentVersion).toBe(3);
  expect(session(restored).fingerprint).toBe(before.revisions!.find(record => record.sessionId === 'main-session' && record.version === 1)!.fingerprint);
  expect(session(restored, 'other-session')).toEqual(session(before, 'other-session'));
  expect(restored.revisions!.filter(record => record.sessionId === 'main-session').map(record => record.version).sort()).toEqual([1, 2, 3]);
  for (const revision of before.revisions!) expect(restored.revisions).toContainEqual(revision);
  expect(restored.memory).toEqual(before.memory);
  expect(restored.projectTrust).toEqual(before.projectTrust);
  expect(restored.trustEvents).toEqual(before.trustEvents);
  await expect(memory).toContainText('Signed by this project’s local trusted key');

  // The first historical entry now has identical content to current version 3.
  await trigger.click();
  await confirmation.getByRole('button', { name: 'Confirm restore', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  expect(await readSnapshot(page, projectId!)).toEqual(restored);

  const secondRevision = history.locator('.project-history-item[data-revision-version="2"]');
  await secondRevision.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(confirmation).toContainText('Restore version v2');
  await page.evaluate(() => {
    const originalAdd = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      if (this.name === 'revisions' && value?.sessionId === 'main-session' && value?.version === 4) {
        IDBObjectStore.prototype.add = originalAdd;
        throw new Error('Synthetic revision restore write failure.');
      }
      return key === undefined ? originalAdd.call(this, value) : originalAdd.call(this, value, key);
    };
  });
  await confirmation.getByRole('button', { name: 'Confirm restore', exact: true }).click();
  await expect(dialog.locator('.project-error').first()).toContainText('Synthetic revision restore write failure.');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText('Restore version v2');
  expect(await readSnapshot(page, projectId!)).toEqual(restored);
  await confirmation.getByRole('button', { name: 'Confirm restore', exact: true }).click();
  await expect(mainSession).toContainText('Version 4', { timeout: 30_000 });
  await expect(confirmation).toHaveCount(0);
  await expect(dialog.locator('.project-error')).toHaveCount(0);
  const retried = await readSnapshot(page, projectId!);
  expect(session(retried).currentVersion).toBe(4);
  expect(session(retried).fingerprint).toBe(before.revisions!.find(record => record.sessionId === 'main-session' && record.version === 2)!.fingerprint);
  expect(retried.revisions!.filter(record => record.sessionId === 'main-session').map(record => record.version).sort()).toEqual([1, 2, 3, 4]);
  for (const revision of restored.revisions!) expect(retried.revisions).toContainEqual(revision);
  expect(retried.memory).toEqual(before.memory);
  expect(retried.projectTrust).toEqual(before.projectTrust);
  expect(retried.trustEvents).toEqual(before.trustEvents);
});
