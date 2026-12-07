// Test-owned browser entry. Bundled once after TEST GO; never shipped with the app.
import {
  connectSharedProjectBackup, connectSharedProjectInbox, createProject,
  disconnectSharedProjectBackup, importSharedProjectUpdates, saveProjectSession,
  syncSharedProjectBackup, updateProject,
} from '../../../../../src/projects/store';
import type { ProjectRecord, SharedProjectFileHandle } from '../../../../../src/projects/store';
import type { ProjectTaskClaimEvent, ProjectUpdateProposal } from '../../../../../src/projects/memory-types';

interface SharedRow {
  projectId: string;
  connectionId?: string;
  inboxConnectionId?: string;
  handle: SharedProjectFileHandle;
  inboxHandle?: SharedProjectFileHandle;
  inboxReadOffset?: number;
  syncedAt: number;
  syncedProjectUpdatedAt: number;
}

interface Gate {
  entered: Promise<void>;
  release(): void;
  restore(): void;
}

type OperationResult = { ok: true; result: unknown } | { ok: false; error: string };
let gate: Gate | undefined;
let operation: Promise<OperationResult> | undefined;
const quote = 'Synthetic shared connection evidence.';

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Synthetic database request failed.'));
  });
}

async function databaseOperation<T>(names: string[], mode: IDBTransactionMode,
  action: (transaction: IDBTransaction) => Promise<T>): Promise<T> {
  const database = await requestResult(indexedDB.open('threadpack-project-library'));
  try {
    const transaction = database.transaction(names, mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic transaction aborted.'));
      transaction.onerror = () => reject(transaction.error ?? new Error('Synthetic transaction failed.'));
    });
    const value = await action(transaction);
    await done;
    return value;
  } finally {
    database.close();
  }
}

async function fileHandle(name: string): Promise<SharedProjectFileHandle> {
  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle('threadpack-shared-generation-synthetic', { create: true });
  return await directory.getFileHandle(name, { create: true }) as SharedProjectFileHandle;
}

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function makeGate(restore: () => void): { gate: Gate; pause(): Promise<void> } {
  let signalEntry!: () => void;
  let signalRelease!: () => void;
  const entered = new Promise<void>(resolve => { signalEntry = resolve; });
  const released = new Promise<void>(resolve => { signalRelease = resolve; });
  let used = false;
  return {
    gate: { entered, release: signalRelease, restore },
    async pause() {
      if (used) return;
      used = true;
      signalEntry();
      await released;
    },
  };
}

const sharedConnectionHarness = {
  store: {
    connectSharedProjectBackup, connectSharedProjectInbox, disconnectSharedProjectBackup,
    importSharedProjectUpdates, syncSharedProjectBackup, updateProject,
  },
  async capabilities() {
    const handle = await fileHandle('capability-check.jsonl');
    return {
      secureContext: isSecureContext,
      storageDirectory: typeof navigator.storage.getDirectory === 'function',
      createWritable: typeof handle.createWritable === 'function',
      queryPermission: typeof handle.queryPermission === 'function',
      requestPermission: typeof handle.requestPermission === 'function',
      readWritePermission: await handle.queryPermission({ mode: 'readwrite' }),
    };
  },
  async fixture(label: string) {
    const project = await createProject(`Synthetic generation ${label}`);
    const session = await saveProjectSession(project.id, {
      title: `Synthetic generation ${label}`, sourceName: 'synthetic-generation.jsonl',
      platform: 'generic', sourceId: `synthetic-generation-${label}`, format: 'jsonl',
      messageCount: 1, content: `${JSON.stringify({ id: 'message-1', role: 'user', content: quote })}\n`,
    });
    return { projectId: project.id, sessionId: session.sessionId, sessionVersion: session.version };
  },
  fileHandle,
  async writeFile(name: string, text: string) {
    const writable = await (await fileHandle(name)).createWritable();
    await writable.write(text);
    await writable.close();
  },
  async fileText(name: string) {
    return (await (await fileHandle(name)).getFile()).text();
  },
  async proposal(projectId: string, sessionId: string, sessionVersion: number, label: string) {
    const client = 'synthetic-generation-client';
    const idempotencyKey = `synthetic-${label}`;
    const id = `mcp-${(await sha256(JSON.stringify([projectId, client, idempotencyKey]))).slice(0, 40)}`;
    const proposal = {
      id, projectId, client, idempotencyKey, category: 'decision', topic: `Synthetic ${label}`,
      statement: `Synthetic generation proposal ${label}.`, evidenceReference: 'Synthetic saved conversation',
      evidenceQuote: quote, sessionId, sessionVersion, messageId: 'message-1', createdAt: Date.now(),
    };
    return { id, line: `${JSON.stringify({ type: 'threadpack_update', version: 1,
      fingerprint: await sha256(JSON.stringify(proposal)), proposal })}\n` };
  },
  async rawSnapshot(projectId: string) {
    return databaseOperation(['projects', 'shared', 'updates', 'claims'], 'readonly', async transaction => {
      const [project, shared, updates, claims] = await Promise.all([
        requestResult(transaction.objectStore('projects').get(projectId) as IDBRequest<ProjectRecord | undefined>),
        requestResult(transaction.objectStore('shared').get(projectId) as IDBRequest<SharedRow | undefined>),
        requestResult(transaction.objectStore('updates').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectUpdateProposal[]>),
        requestResult(transaction.objectStore('claims').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectTaskClaimEvent[]>),
      ]);
      return {
        project,
        shared: shared ? {
          projectId: shared.projectId, connectionId: shared.connectionId ?? null,
          inboxConnectionId: shared.inboxConnectionId ?? null, filename: shared.handle.name,
          inboxFilename: shared.inboxHandle?.name ?? null, inboxReadOffset: shared.inboxReadOffset ?? 0,
          syncedAt: shared.syncedAt, syncedProjectUpdatedAt: shared.syncedProjectUpdatedAt,
        } : null,
        updates: updates.sort((left, right) => left.id.localeCompare(right.id)),
        claims: claims.sort((left, right) => left.id.localeCompare(right.id)),
      };
    });
  },
  async sharedHandlesMatch(projectId: string, backupName: string, inboxName?: string) {
    const row = await databaseOperation(['shared'], 'readonly', transaction =>
      requestResult(transaction.objectStore('shared').get(projectId) as IDBRequest<SharedRow | undefined>));
    return !!row && await row.handle.isSameEntry(await fileHandle(backupName))
      && (inboxName === undefined || !!row.inboxHandle && await row.inboxHandle.isSameEntry(await fileHandle(inboxName)));
  },
  async removeLegacyGenerations(projectId: string) {
    await databaseOperation(['shared'], 'readwrite', async transaction => {
      const shared = transaction.objectStore('shared');
      const row = await requestResult(shared.get(projectId) as IDBRequest<SharedRow | undefined>);
      if (!row?.inboxHandle) throw new Error('The legacy fixture must have both real handles.');
      delete row.connectionId;
      delete row.inboxConnectionId;
      shared.put(row);
    });
  },
  async markSyntheticReviewInterrupted(projectId: string, proposalId: string) {
    await databaseOperation(['updates'], 'readwrite', async transaction => {
      const updates = transaction.objectStore('updates');
      const row = await requestResult(updates.get(`${projectId}\0${proposalId}`) as IDBRequest<ProjectUpdateProposal | undefined>);
      if (!row || row.status !== 'pending') throw new Error('The interrupted review fixture needs a real pending candidate.');
      row.status = 'reviewing';
      row.reviewingSince = Date.now() - 6 * 60 * 1000;
      updates.put(row);
    });
  },
  armCloseGate(name: string) {
    if (gate || operation) throw new Error('Only one synthetic operation can be gated per page.');
    const originalCreateWritable = FileSystemFileHandle.prototype.createWritable;
    const originalClose = FileSystemWritableFileStream.prototype.close;
    const tracked = new WeakSet<FileSystemWritableFileStream>();
    const control = makeGate(() => {
      FileSystemFileHandle.prototype.createWritable = originalCreateWritable;
      FileSystemWritableFileStream.prototype.close = originalClose;
    });
    FileSystemFileHandle.prototype.createWritable = async function(options) {
      const writable = await originalCreateWritable.call(this, options);
      if (this.name === name) tracked.add(writable);
      return writable;
    };
    FileSystemWritableFileStream.prototype.close = async function() {
      if (tracked.has(this)) await control.pause();
      await originalClose.call(this);
    };
    gate = control.gate;
  },
  armReadGate(name: string) {
    if (gate || operation) throw new Error('Only one synthetic operation can be gated per page.');
    const originalGetFile = FileSystemFileHandle.prototype.getFile;
    const control = makeGate(() => { FileSystemFileHandle.prototype.getFile = originalGetFile; });
    FileSystemFileHandle.prototype.getFile = async function() {
      if (this.name === name) await control.pause();
      return originalGetFile.call(this);
    };
    gate = control.gate;
  },
  startOperation(kind: 'sync' | 'import', projectId: string) {
    if (!gate || operation) throw new Error('Arm a gate before starting an operation.');
    const action = kind === 'sync' ? syncSharedProjectBackup : importSharedProjectUpdates;
    operation = action(projectId).then(result => ({ ok: true as const, result }),
      caught => ({ ok: false as const, error: caught instanceof Error ? caught.message : String(caught) }));
  },
  async waitForGate() {
    if (!gate || !operation) throw new Error('No synthetic operation is waiting.');
    return Promise.race([
      gate.entered.then(() => ({ entered: true as const })),
      operation.then(result => ({ entered: false as const, result })),
    ]);
  },
  releaseGate() {
    gate?.restore();
    gate?.release();
    gate = undefined;
  },
  async finishOperation() {
    if (!operation) throw new Error('No synthetic operation was started.');
    try { return await operation; }
    finally { operation = undefined; }
  },
};

export type SharedConnectionHarness = typeof sharedConnectionHarness;
declare global {
  interface Window { __sharedConnectionHarness: SharedConnectionHarness }
}
window.__sharedConnectionHarness = sharedConnectionHarness;
