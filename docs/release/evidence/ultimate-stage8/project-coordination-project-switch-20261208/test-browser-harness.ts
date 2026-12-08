import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// Synthetic fixtures and delivery/abort controls only. Product behavior is
// executed by the separately verified production UI in dist/index.html.
interface CoordinationGateState {
  reached: boolean;
  transactionCompleted: boolean;
  delivered: boolean;
}

export interface CoordinationPageWindow extends Window {
  __coordinationSwitchTest?: {
    armGate: (kind: 'shared' | 'claims', projectId: string) => string;
    gateState: (id: string) => CoordinationGateState | undefined;
    releaseGate: (id: string) => void;
    failClaimsFor: (projectId: string) => void;
    allowClaimsFor: (projectId: string) => void;
    abortCount: (projectId: string) => number;
    restore: () => void;
  };
}

export async function openProjectLibrary(page: Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  return dialog;
}

export async function createProject(dialog: Locator, name: string) {
  await dialog.getByLabel('Project name', { exact: true }).first().fill(name);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  const project = dialog.locator('.project-list-item').filter({ hasText: name });
  await expect(project).toHaveClass(/active/);
  const id = await project.getAttribute('data-project-id');
  expect(id).toBeTruthy();
  return { project, id: id! };
}

export async function seedProject(page: Page, projectId: string, fixture: {
  suffix: string;
  client: string;
  topic: string;
  statement: string;
  shared?: { backup: string; inbox?: string };
}) {
  await page.evaluate(async ({ projectId, fixture }) => {
    const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> };
    if (!storage.getDirectory) throw new Error('Chromium OPFS is unavailable for the synthetic coordination fixture.');
    const root = await storage.getDirectory();
    const makeFile = async (name: string) => {
      const handle = await root.getFileHandle(name, { create: true });
      const writer = await handle.createWritable();
      await writer.write('');
      await writer.close();
      return handle;
    };
    const backupHandle = fixture.shared ? await makeFile(fixture.shared.backup) : undefined;
    const inboxHandle = fixture.shared?.inbox ? await makeFile(fixture.shared.inbox) : undefined;

    const request = indexedDB.open('threadpack-project-library');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const idbRequest = <T>(operation: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      operation.onsuccess = () => resolve(operation.result);
      operation.onerror = () => reject(operation.error);
    });
    try {
      const transaction = database.transaction(['projects', 'shared', 'memory', 'claims'], 'readwrite');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic fixture transaction aborted.'));
        transaction.onerror = () => reject(transaction.error ?? new Error('Synthetic fixture transaction failed.'));
      });
      const projects = transaction.objectStore('projects');
      const project = await idbRequest<Record<string, unknown> | undefined>(projects.get(projectId));
      if (!project || typeof project.updatedAt !== 'number') throw new Error(`Synthetic project ${projectId} is unavailable.`);

      const memories = transaction.objectStore('memory');
      const claims = transaction.objectStore('claims');
      const range = IDBKeyRange.only(projectId);
      const [memoryKeys, claimKeys] = await Promise.all([
        idbRequest<IDBValidKey[]>(memories.index('projectId').getAllKeys(range)),
        idbRequest<IDBValidKey[]>(claims.index('projectId').getAllKeys(range)),
      ]);
      for (const key of memoryKeys) memories.delete(key);
      for (const key of claimKeys) claims.delete(key);

      const now = Date.now();
      const taskId = `synthetic-task-${fixture.suffix}`;
      memories.put({
        key: `${projectId}\0${taskId}`, id: taskId, projectId,
        normalizedTopic: fixture.topic.toLowerCase(), category: 'task', topic: fixture.topic,
        statement: fixture.statement, taskState: 'in-progress', origin: 'user', status: 'confirmed',
        evidence: [], conflictsWith: [], createdAt: now, updatedAt: now,
      });
      const claimId = `synthetic-claim-${fixture.suffix}`;
      const eventId = `synthetic-event-${fixture.suffix}`;
      claims.put({
        key: `${projectId}\0${eventId}`, id: eventId, projectId, claimId, taskId,
        client: fixture.client, idempotencyKey: `synthetic-idempotency-${fixture.suffix}`,
        action: 'claimed', createdAt: now, leaseSeconds: 600, expiresAt: now + 600_000,
      });

      const shared = transaction.objectStore('shared');
      if (backupHandle) {
        shared.put({
          projectId, connectionId: `synthetic-connection-${fixture.suffix}`,
          handle: backupHandle, ...(inboxHandle ? { inboxHandle, inboxConnectionId: `synthetic-inbox-${fixture.suffix}` } : {}),
          inboxReadOffset: 0, syncedAt: now, syncedProjectUpdatedAt: project.updatedAt,
        });
      } else shared.delete(projectId);
      await done;
    } finally { database.close(); }
  }, { projectId, fixture });
}

export async function installReadGates(page: Page) {
  await page.addInitScript(() => {
    type GateKind = 'shared' | 'claims';
    type HeldGate = {
      id: string; kind: GateKind; projectId: string; assigned: boolean;
      reached: boolean; transactionCompleted: boolean; delivered: boolean;
      waitForRelease: Promise<void>; release: () => void;
    };
    const testWindow = window as CoordinationPageWindow;
    const gates: HeldGate[] = [];
    const abortedClaimProjects = new Set<string>();
    const abortCounts = new Map<string, number>();
    let gateSequence = 0;
    const originalGet = IDBObjectStore.prototype.get;
    const originalGetAll = IDBIndex.prototype.getAll;

    const exactProjectId = (query: IDBValidKey | IDBKeyRange | null | undefined): string | undefined => {
      if (typeof query === 'string') return query;
      if (query instanceof IDBKeyRange && query.lower === query.upper && typeof query.lower === 'string') return query.lower;
      return undefined;
    };
    const deferRequestSuccess = (request: IDBRequest, transaction: IDBTransaction, gate: HeldGate) => {
      let listener: ((this: IDBRequest, event: Event) => unknown) | null = null;
      let installed = false;
      transaction.addEventListener('complete', () => { gate.transactionCompleted = true; }, { once: true });
      Object.defineProperty(request, 'onsuccess', {
        configurable: true,
        get: () => listener,
        set: (next: ((this: IDBRequest, event: Event) => unknown) | null) => {
          listener = next;
          if (!listener || installed) return;
          installed = true;
          request.addEventListener('success', event => {
            gate.reached = true;
            void gate.waitForRelease.then(() => {
              listener?.call(request, event);
              gate.delivered = true;
            });
          }, { once: true });
        },
      });
    };

    IDBObjectStore.prototype.get = function (...args: Parameters<IDBObjectStore['get']>) {
      const request = originalGet.apply(this, args);
      const projectId = this.name === 'shared' && this.transaction.mode === 'readonly' ? exactProjectId(args[0]) : undefined;
      const gate = projectId && gates.find(candidate => candidate.kind === 'shared'
        && candidate.projectId === projectId && !candidate.assigned);
      if (gate) { gate.assigned = true; deferRequestSuccess(request, this.transaction, gate); }
      return request;
    };

    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      const request = originalGetAll.apply(this, args);
      const projectId = this.objectStore.name === 'claims' && this.name === 'projectId'
        && this.objectStore.transaction.mode === 'readonly' ? exactProjectId(args[0]) : undefined;
      if (projectId && abortedClaimProjects.has(projectId)) {
        abortCounts.set(projectId, (abortCounts.get(projectId) ?? 0) + 1);
        queueMicrotask(() => { try { this.objectStore.transaction.abort(); } catch { /* Already completed or aborted. */ } });
      }
      const gate = projectId && gates.find(candidate => candidate.kind === 'claims'
        && candidate.projectId === projectId && !candidate.assigned);
      if (gate) { gate.assigned = true; deferRequestSuccess(request, this.objectStore.transaction, gate); }
      return request;
    };

    testWindow.__coordinationSwitchTest = {
      armGate(kind, projectId) {
        const id = `coordination-gate-${++gateSequence}`;
        let release!: () => void;
        const waitForRelease = new Promise<void>(resolve => { release = resolve; });
        gates.push({ id, kind, projectId, assigned: false, reached: false, transactionCompleted: false, delivered: false, waitForRelease, release });
        return id;
      },
      gateState(id) {
        const gate = gates.find(candidate => candidate.id === id);
        return gate ? { reached: gate.reached, transactionCompleted: gate.transactionCompleted, delivered: gate.delivered } : undefined;
      },
      releaseGate(id) { gates.find(candidate => candidate.id === id)?.release(); },
      failClaimsFor(projectId) { abortedClaimProjects.add(projectId); },
      allowClaimsFor(projectId) { abortedClaimProjects.delete(projectId); },
      abortCount(projectId) { return abortCounts.get(projectId) ?? 0; },
      restore() {
        IDBObjectStore.prototype.get = originalGet;
        IDBIndex.prototype.getAll = originalGetAll;
        abortedClaimProjects.clear();
        for (const gate of gates) gate.release();
      },
    };
  });
}

export async function armGate(page: Page, kind: 'shared' | 'claims', projectId: string): Promise<string> {
  return page.evaluate(({ kind, projectId }) => {
    const api = (window as CoordinationPageWindow).__coordinationSwitchTest;
    if (!api) throw new Error('Coordination read gate is not installed.');
    return api.armGate(kind, projectId);
  }, { kind, projectId });
}

export async function waitForGate(page: Page, id: string) {
  await expect.poll(() => page.evaluate(gateId => {
    return (window as CoordinationPageWindow).__coordinationSwitchTest?.gateState(gateId)
      ?? { reached: false, transactionCompleted: false, delivered: false };
  }, id)).toEqual({ reached: true, transactionCompleted: true, delivered: false });
}

export async function releaseGate(page: Page, id: string) {
  await page.evaluate(gateId => (window as CoordinationPageWindow).__coordinationSwitchTest?.releaseGate(gateId), id);
  await expect.poll(() => page.evaluate(gateId =>
    (window as CoordinationPageWindow).__coordinationSwitchTest?.gateState(gateId)?.delivered ?? false, id)).toBe(true);
}

