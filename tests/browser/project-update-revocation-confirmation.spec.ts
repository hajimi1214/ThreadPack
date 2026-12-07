import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { dictionary, SUPPORTED_LANGUAGES } from '../../src/i18n';
import { bindNewConversationEvidence, prepareEvidenceRevision } from '../../src/projects/evidence-binding';
import type { ProjectMemoryFact, ProjectUpdateProposal } from '../../src/projects/memory-types';

// Keep future form values out of traces and automatic failure page snapshots.
// The dedicated runner also applies PLAYWRIGHT_NO_COPY_PROMPT only to its child.
test.use({ serviceWorkers: 'block', trace: 'off' });

const fixtureTime = Date.UTC(2026, 0, 8, 12);
const sourceProjectId = 'synthetic-update-revocation';
const projectName = 'Synthetic update revocation project A';
const otherProjectName = 'Synthetic update revocation project B';
const proposalId = 'accepted-synthetic-update';
const factId = 'accepted-synthetic-fact';
const sessionId = 'synthetic-update-source';
const messageId = 'synthetic-update-message';
const sourceQuote = 'This synthetic source requires an explicit revocation confirmation.';
const topic = 'Synthetic accepted release policy';
const statement = 'The accepted synthetic policy stays active until a deliberate revocation.';
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
type StoredRecord = Record<string, unknown>;
type WriteCounts = Record<'add' | 'put' | 'delete' | 'clear', number>;
interface DatabaseSnapshot { stores: Record<string, { count: number; sha256: string }> }
interface ObservationWindow extends Window {
  __revokeWrites?: WriteCounts;
  __revokeCompletedTransactions?: number;
  __revokeFault?: string;
  __revokeReadGate?: { held: Record<string, number>; release: (projectId: string) => void; restore: () => void };
  __revokeIsolation?: { samples: number; staleRows: number; staleConfirmations: number; stop: () => void };
}

async function acceptedUpdateBackup(): Promise<string> {
  const content = `${JSON.stringify({ id: messageId, role: 'user', content: sourceQuote })}\n`;
  const sourceName = 'synthetic-update-source.jsonl';
  const revision = await prepareEvidenceRevision({ projectId: sourceProjectId, sessionId, version: 1,
    content, fingerprint: sha256(content), sourceIdentity: { platform: 'generic', sourceName, sourceId: sessionId } });
  const evidence = await bindNewConversationEvidence({ id: 'synthetic-linked-evidence', kind: 'conversation',
    reference: 'Synthetic accepted source · v1', quote: sourceQuote, projectId: sourceProjectId,
    sourceProjectId, sessionId, version: 1, messageId, proposalId, recordedAt: fixtureTime + 1,
    verification: 'source-matched' }, revision);
  const fact: ProjectMemoryFact = { key: `${sourceProjectId}\0${factId}`, id: factId, projectId: sourceProjectId,
    category: 'decision', topic, normalizedTopic: topic.toLowerCase(), statement, origin: 'ai', status: 'needs-review',
    statusHistory: [{ status: 'needs-review', changedAt: fixtureTime + 1 }], revision: 1,
    evidence: [evidence], conflictsWith: [], createdAt: fixtureTime + 1, updatedAt: fixtureTime + 1 };
  const snapshot = { category: 'decision' as const, topic, statement, evidenceReference: evidence.reference,
    evidenceQuote: sourceQuote, sessionId, sessionVersion: 1, messageId };
  const proposal: ProjectUpdateProposal = { key: `${sourceProjectId}\0${proposalId}`, id: proposalId,
    projectId: sourceProjectId, client: 'Synthetic browser fixture', idempotencyKey: 'synthetic:accepted:update',
    ...snapshot, sourceProjectId, status: 'accepted', acceptedFactId: factId,
    statusHistory: [{ status: 'pending', changedAt: fixtureTime }, { status: 'reviewing', changedAt: fixtureTime + 1 },
      { status: 'accepted', changedAt: fixtureTime + 2 }],
    auditHistory: [
      { action: 'submitted', actor: 'mcp-client', clientClaim: 'Synthetic browser fixture', status: 'pending', changedAt: fixtureTime, snapshot },
      { action: 'review-started', actor: 'user', status: 'reviewing', changedAt: fixtureTime + 1, snapshot },
      { action: 'accepted', actor: 'user', status: 'accepted', changedAt: fixtureTime + 2, snapshot },
    ], createdAt: fixtureTime, reviewedAt: fixtureTime + 2 };
  const records = [
    { type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
      project: { name: projectName, summary: 'Synthetic accepted update confirmation fixture.', importantNotes: '',
        createdAt: fixtureTime, updatedAt: fixtureTime + 2 }, sessionCount: 1, revisionCount: 1, factCount: 1,
      updateCount: 1, claimCount: 0, trustStateCount: 0, trustEventCount: 0 },
    { type: 'session', data: { id: sessionId, sessionKey: `source:generic:${sessionId}`, title: 'Synthetic accepted source',
      sourceName, platform: 'generic', sourceId: sessionId, format: 'Messages JSON export', messageCount: 1,
      fingerprint: revision.fingerprint, currentVersion: 1, createdAt: fixtureTime, updatedAt: fixtureTime } },
    { type: 'revision', data: { sessionId, version: 1, content, fingerprint: revision.fingerprint,
      title: 'Synthetic accepted source', sourceName, platform: 'generic', sourceId: sessionId,
      format: 'Messages JSON export', messageCount: 1, createdAt: fixtureTime } },
    { type: 'memory', fingerprint: sha256(JSON.stringify(fact)), data: fact },
    { type: 'update', fingerprint: sha256(JSON.stringify(proposal)), data: proposal },
  ];
  return records.map(record => JSON.stringify(record)).join('\n') + '\n';
}

async function readDatabase(page: Page): Promise<DatabaseSnapshot> {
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
      const records = await Promise.all(names.map(name => new Promise<[string, unknown[]]>((resolve, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve([name, request.result as unknown[]]);
        request.onerror = () => reject(request.error);
      })));
      await done;
      return { stores: Object.fromEntries(await Promise.all(records.map(async ([name, rows]) => {
        const canonical = rows.map(row => JSON.stringify(row)).sort().join('\n');
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
        return [name, { count: rows.length,
          sha256: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('') }];
      }))) };
    } finally { database.close(); }
  });
}

async function readRecords(page: Page): Promise<Record<string, StoredRecord[]>> {
  return page.evaluate(async () => {
    const opening = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    try {
      const names = ['projects', 'updates', 'memory'];
      const transaction = database.transaction(names, 'readonly');
      return Object.fromEntries(await Promise.all(names.map(name => new Promise<[string, StoredRecord[]]>((resolve, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve([name, request.result as StoredRecord[]]);
        request.onerror = () => reject(request.error);
      }))));
    } finally { database.close(); }
  });
}

async function observeWrites(page: Page): Promise<void> {
  await page.evaluate(targetId => {
    const observation = window as ObservationWindow;
    observation.__revokeWrites = { add: 0, put: 0, delete: 0, clear: 0 };
    observation.__revokeCompletedTransactions = 0;
    const seen = new WeakSet<IDBTransaction>();
    for (const method of ['add', 'put', 'delete', 'clear'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, method)!;
      const original = descriptor.value as (...args: unknown[]) => unknown;
      Object.defineProperty(IDBObjectStore.prototype, method, { ...descriptor,
        value: function (this: IDBObjectStore, ...args: unknown[]) {
          observation.__revokeWrites![method]++;
          const record = args[0] as { id?: string; status?: string } | undefined;
          if (method === 'put' && this.name === 'updates' && record?.id === targetId && record.status === 'revoked'
            && !seen.has(this.transaction)) {
            seen.add(this.transaction);
            this.transaction.addEventListener('complete', () => { observation.__revokeCompletedTransactions!++; }, { once: true });
          }
          return Reflect.apply(original, this, args);
        },
      });
    }
  }, proposalId);
}

async function resetWrites(page: Page): Promise<void> {
  await page.evaluate(() => { (window as ObservationWindow).__revokeWrites = { add: 0, put: 0, delete: 0, clear: 0 }; });
}

async function expectNoWrites(page: Page, before: DatabaseSnapshot): Promise<void> {
  expect(await page.evaluate(() => (window as ObservationWindow).__revokeWrites))
    .toEqual({ add: 0, put: 0, delete: 0, clear: 0 });
  expect(await readDatabase(page)).toEqual(before);
}

async function holdProjectReads(page: Page, projectIds: string[]): Promise<void> {
  await page.evaluate(ids => {
    const observation = window as ObservationWindow;
    const original = IDBIndex.prototype.getAll;
    const handlers = new Map<string, (() => void)[]>();
    const held: Record<string, number> = {};
    const suspended = new Set(ids);
    const successDescriptor = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      const request = Reflect.apply(original, this, args) as IDBRequest;
      const query = args[0];
      const id = query instanceof IDBKeyRange ? String(query.lower) : String(query);
      if (this.objectStore.name === 'updates' && this.name === 'projectId' && suspended.has(id)) {
        Object.defineProperty(request, 'onsuccess', {
          configurable: true,
          set(handler: ((this: IDBRequest, event: Event) => unknown) | null) {
            successDescriptor.set!.call(request, handler ? function (event: Event) {
              if (!suspended.has(id)) { handler.call(request, event); return; }
              held[id] = (held[id] ?? 0) + 1;
              handlers.set(id, [...(handlers.get(id) ?? []), () => handler.call(request, event)]);
            } : null);
          },
        });
      }
      return request;
    };
    observation.__revokeReadGate = { held,
      release(id) {
        suspended.delete(id);
        const callbacks = handlers.get(id) ?? [];
        handlers.delete(id);
        for (const callback of callbacks) callback();
      },
      restore() {
        for (const id of [...suspended]) this.release(id);
        IDBIndex.prototype.getAll = original;
      },
    };
  }, projectIds);
}

test('accepted update revocation requires a scoped read-only confirmation and one deliberate atomic commit', async ({ page }) => {
  test.setTimeout(180_000);
  const english = dictionary('en');
  const baseOrigin = new URL(test.info().project.use.baseURL!).origin;
  let blockedExternalRequests = 0;
  let observedRequests = 0;
  let observeRequests = false;
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin === baseOrigin) await route.continue();
    else { blockedExternalRequests++; await route.abort('blockedbyclient'); }
  });
  page.on('request', () => { if (observeRequests) observedRequests++; });
  await page.goto('/');
  await page.getByRole('button', { name: english.projects, exact: true }).click();
  const dialog = page.locator('.project-dialog');
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  await dialog.getByRole('textbox', { name: english.projectName, exact: true }).first().fill(otherProjectName);
  await dialog.getByRole('button', { name: english.projectCreate, exact: true }).click();
  const otherProject = dialog.locator('.project-list-item').filter({ hasText: otherProjectName });
  await expect(otherProject).toHaveClass(/active/);
  const choosing = page.waitForEvent('filechooser');
  await dialog.locator('.project-library-heading').getByRole('button', { name: english.projectBackupImport, exact: true }).click();
  await (await choosing).setFiles({ name: 'synthetic-update-revocation.jsonl', mimeType: 'application/x-ndjson',
    buffer: Buffer.from(await acceptedUpdateBackup()) });
  const restore = dialog.getByRole('region', { name: english.projectBackupRestoreTitle, exact: true })
    .getByRole('button', { name: english.projectBackupRestoreConfirm, exact: true });
  await expect(restore).toBeEnabled({ timeout: 30_000 });
  await restore.click();
  const project = dialog.locator('.project-list-item').filter({ hasText: projectName });
  await expect(project).toHaveClass(/active/, { timeout: 30_000 });
  const projectId = (await project.getAttribute('data-project-id'))!;
  const otherProjectId = (await otherProject.getAttribute('data-project-id'))!;
  expect(projectId).toBeTruthy();
  expect(otherProjectId).toBeTruthy();
  const historyRow = dialog.locator(`.project-update-item[data-proposal-id="${proposalId}"]`);
  const confirmation = dialog.locator('.project-proposal-revoke-confirmation');
  const trigger = historyRow.getByRole('button', { name: english.projectUpdateRevoke, exact: true });
  const confirm = () => confirmation.getByRole('button', { name: english.projectUpdateRevokeConfirm, exact: true });
  await expect(historyRow).toContainText(`${topic} · accepted`);
  await expect(dialog.locator(`.memory-fact[data-fact-id="${factId}"]`)).toHaveClass(/needs-review/);
  const fixtureRecords = await readRecords(page);
  const fixtureProposal = fixtureRecords.updates!.find(record => record.id === proposalId)!;
  const fixtureFact = fixtureRecords.memory!.find(record => record.id === factId)!;
  expect(fixtureProposal.status).toBe('accepted');
  expect(fixtureProposal.acceptedFactId).toBe(factId);
  expect(fixtureFact.status).toBe('needs-review');
  expect((fixtureFact.evidence as StoredRecord[])[0]!.bindingStatus).toBe('source_matched');
  expect((fixtureFact.evidence as StoredRecord[])[0]!.proposalId).toBe(proposalId);
  const before = await readDatabase(page);
  expect(before.stores.updates!.count).toBe(1);
  expect(before.stores.memory!.count).toBe(1);
  expect(before.stores.projectTrust!.count).toBe(0);
  expect(before.stores.trustEvents!.count).toBe(0);
  await observeWrites(page);
  observeRequests = true;

  await test.step('opening, Cancel and Escape are read-only in five languages with narrow-screen keyboard focus', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of SUPPORTED_LANGUAGES) {
      const t = dictionary(locale.code);
      await page.getByLabel('Language / 语言', { exact: true }).selectOption(locale.code);
      const localizedTrigger = historyRow.getByRole('button', { name: t.projectUpdateRevoke, exact: true });
      await localizedTrigger.focus();
      await localizedTrigger.press('Enter');
      await expect(confirmation).toHaveAttribute('role', 'group');
      await expect(confirmation).toHaveAccessibleName(t.projectUpdateRevokeConfirmation);
      for (const text of [projectName, topic, statement, factId, t.projectUpdateRevokeHint]) {
        await expect(confirmation).toContainText(text);
      }
      await expect(confirmation.getByRole('button', { name: t.projectUpdateRevokeConfirm, exact: true })).toBeEnabled();
      const cancel = confirmation.getByRole('button', { name: t.cancel, exact: true });
      await expect(cancel).toBeFocused();
      expect(await confirmation.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      await expectNoWrites(page, before);
      await cancel.press('Enter');
      await expect(confirmation).toHaveCount(0);
      await expect(localizedTrigger).toBeFocused();
      await expectNoWrites(page, before);
      await localizedTrigger.press('Space');
      await expect(cancel).toBeFocused();
      await cancel.press('Escape');
      await expect(confirmation).toHaveCount(0);
      await expect(dialog).toBeVisible();
      await expect(localizedTrigger).toBeFocused();
      await expectNoWrites(page, before);
    }
    await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
    expect(observedRequests).toBe(0);
    expect(blockedExternalRequests).toBe(0);
  });

  await test.step('project switching hides old accepted rows and confirmations before new reads and ignores late old reads', async () => {
    await trigger.click();
    await holdProjectReads(page, [projectId, otherProjectId]);
    try {
      // A locale refresh starts an old-project read that will finish after B is selected.
      await page.getByLabel('Language / 语言', { exact: true }).selectOption('zh');
      await expect.poll(() => page.evaluate(id => (window as ObservationWindow).__revokeReadGate?.held[id] ?? 0, projectId)).toBeGreaterThan(0);
      await page.evaluate(({ otherId, oldId }) => {
        const observation = window as ObservationWindow;
        const state = { samples: 0, staleRows: 0, staleConfirmations: 0, stop() { observer.disconnect(); } };
        const inspect = () => {
          if (document.querySelector('.project-list-item.active')?.getAttribute('data-project-id') !== otherId) return;
          state.samples++;
          if (document.querySelector(`.project-update-item[data-proposal-id="${oldId}"]`)) state.staleRows++;
          if (document.querySelector('.project-proposal-revoke-confirmation')) state.staleConfirmations++;
        };
        const observer = new MutationObserver(inspect);
        observer.observe(document.querySelector('.project-dialog')!, { subtree: true, childList: true,
          attributes: true, attributeFilter: ['class', 'aria-pressed'] });
        observation.__revokeIsolation = state;
      }, { otherId: otherProjectId, oldId: proposalId });
      await otherProject.click();
      await expect(otherProject).toHaveClass(/active/);
      await expect.poll(() => page.evaluate(id => (window as ObservationWindow).__revokeReadGate?.held[id] ?? 0, otherProjectId)).toBeGreaterThan(0);
      await expect(historyRow).toHaveCount(0);
      await expect(confirmation).toHaveCount(0);
      await page.evaluate(id => (window as ObservationWindow).__revokeReadGate!.release(id), projectId);
      await expect(historyRow).toHaveCount(0);
      await page.evaluate(id => (window as ObservationWindow).__revokeReadGate!.release(id), otherProjectId);
      await expect(otherProject).toBeFocused();
      const isolation = await page.evaluate(() => {
        const state = (window as ObservationWindow).__revokeIsolation!;
        state.stop();
        return { samples: state.samples, staleRows: state.staleRows, staleConfirmations: state.staleConfirmations };
      });
      expect(isolation.samples).toBeGreaterThan(0);
      expect(isolation.staleRows).toBe(0);
      expect(isolation.staleConfirmations).toBe(0);
      await expectNoWrites(page, before);
    } finally {
      await page.evaluate(() => { (window as ObservationWindow).__revokeReadGate?.restore(); (window as ObservationWindow).__revokeIsolation?.stop(); });
    }
    await page.getByLabel('Language / 语言', { exact: true }).selectOption('en');
    await project.click();
    await expect(historyRow).toContainText(`${topic} · accepted`);
    await expect(confirmation).toHaveCount(0);
    await expectNoWrites(page, before);
  });

  await test.step('a changed accepted-target snapshot is rejected before any revocation record write', async () => {
    await trigger.click();
    await expect(confirm()).toBeEnabled();
    await page.evaluate(async ({ id, updateId }) => {
      const opening = indexedDB.open('threadpack-project-library');
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result); opening.onerror = () => reject(opening.error);
      });
      try {
        const transaction = database.transaction('updates', 'readwrite');
        const done = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve(); transaction.onabort = () => reject(transaction.error);
          transaction.onerror = () => reject(transaction.error);
        });
        const request = transaction.objectStore('updates').get(`${id}\0${updateId}`);
        request.onsuccess = () => {
          const record = request.result as { reviewedAt: number };
          record.reviewedAt += 7;
          transaction.objectStore('updates').put(record);
        };
        await done;
      } finally { database.close(); }
    }, { id: projectId, updateId: proposalId });
    const changed = await readDatabase(page);
    expect(changed.stores.updates).not.toEqual(before.stores.updates);
    await resetWrites(page);
    await confirm().click();
    await expect(confirmation).toHaveCount(0);
    await expect(dialog.locator('.project-error[role="alert"]')).toContainText(english.projectUpdateRevokeChanged);
    await expectNoWrites(page, changed);
    await otherProject.click();
    await project.click();
    await expect(historyRow).toContainText(`${topic} · accepted`);
    await expectNoWrites(page, changed);
  });

  await test.step('one transaction failure keeps the confirmation retryable and synchronous double activation commits once', async () => {
    const beforeCommit = await readDatabase(page);
    const originalRecords = await readRecords(page);
    const originalProposal = originalRecords.updates!.find(record => record.id === proposalId)!;
    const originalFact = originalRecords.memory!.find(record => record.id === factId)!;
    await trigger.click();
    await expectNoWrites(page, beforeCommit);
    await page.evaluate(targetId => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        const request = Reflect.apply(original, this, args) as IDBRequest;
        const record = args[0] as { id?: string; status?: string };
        if (this.name === 'updates' && record.id === targetId && record.status === 'revoked') {
          const transaction = this.transaction;
          request.addEventListener('success', () => {
            IDBObjectStore.prototype.put = original;
            (window as ObservationWindow).__revokeFault = 'synthetic-final-revocation-transaction-aborted';
            transaction.abort();
          }, { once: true });
        }
        return request;
      };
    }, proposalId);
    await confirm().click();
    await expect(dialog.locator('.project-error[role="alert"]')).toBeVisible();
    expect(await page.evaluate(() => (window as ObservationWindow).__revokeFault)).toBe('synthetic-final-revocation-transaction-aborted');
    await expect(confirmation).toBeVisible();
    await expect(confirm()).toBeEnabled();
    expect(await readDatabase(page)).toEqual(beforeCommit);
    expect(await page.evaluate(() => (window as ObservationWindow).__revokeCompletedTransactions)).toBe(0);
    // Both activations occur synchronously before React can disable the button.
    await confirm().evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
    await expect(confirmation).toHaveCount(0);
    await expect(historyRow).toContainText(`${topic} · revoked`);
    await expect(historyRow).toBeFocused();
    await expect(dialog.locator('.project-error[role="alert"]')).toHaveCount(0);
    await expect(trigger).toHaveCount(0);
    const completed = await readRecords(page);
    const revokedProposal = completed.updates!.find(record => record.id === proposalId)!;
    const revokedFact = completed.memory!.find(record => record.id === factId)!;
    expect(revokedProposal.status).toBe('revoked');
    expect(revokedProposal.acceptedFactId).toBe(factId);
    expect(revokedProposal.reviewingSince).toBeUndefined();
    expect(revokedProposal.statusHistory).toEqual([...(originalProposal.statusHistory as unknown[]),
      expect.objectContaining({ status: 'reviewing' }), expect.objectContaining({ status: 'revoked' })]);
    expect(revokedProposal.auditHistory).toEqual([...(originalProposal.auditHistory as unknown[]),
      expect.objectContaining({ action: 'review-started', actor: 'user', status: 'reviewing' }),
      expect.objectContaining({ action: 'revoked', actor: 'user', status: 'revoked' })]);
    expect(revokedFact.status).toBe('revoked');
    expect(revokedFact.revision).toBe(Number(originalFact.revision) + 1);
    expect(revokedFact.statusHistory).toEqual([...(originalFact.statusHistory as unknown[]), expect.objectContaining({ status: 'revoked' })]);
    expect(revokedFact.evidence).toEqual(originalFact.evidence);
    expect(revokedFact.confirmationEventId).toBeUndefined();
    expect(await page.evaluate(() => (window as ObservationWindow).__revokeCompletedTransactions)).toBe(1);
    expect(completed.projects!.find(record => record.id === otherProjectId))
      .toEqual(originalRecords.projects!.find(record => record.id === otherProjectId));
    const after = await readDatabase(page);
    expect(after.stores.updates!.count).toBe(beforeCommit.stores.updates!.count);
    expect(after.stores.memory!.count).toBe(beforeCommit.stores.memory!.count);
    for (const name of Object.keys(beforeCommit.stores).filter(name => !['projects', 'memory', 'updates'].includes(name))) {
      expect(after.stores[name], name).toEqual(beforeCommit.stores[name]);
    }
    expect(observedRequests).toBe(0);
    expect(blockedExternalRequests).toBe(0);
  });
});
