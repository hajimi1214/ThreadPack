// Test-owned entry: actual source store, actual IDB/OPFS, no production UI.
import {
  acknowledgeProjectRecoveryBundle, connectSharedProjectBackup, connectSharedProjectInbox,
  createProject, createProjectTrustIdentity, exportProjectBackup, getProjectTrustSummary,
  listProjectMemory, preflightProjectBackup, restoreProjectBackup,
  reviewProjectUpdateProposal, revokeAcceptedProjectUpdate, saveProjectSession, updateProject,
} from '../../../../../src/projects/store';
import type { ProjectRecord, SharedProjectFileHandle } from '../../../../../src/projects/store';
import type { ProjectMemoryFact, ProjectUpdateProposal } from '../../../../../src/projects/memory-types';

const quote = 'Synthetic evidence for a consistent manual backup.';
const sourceContent = `${JSON.stringify({ id: 'snapshot-message-1', role: 'user', content: quote })}\n`;
type ExportOutcome = { ok: true; deliveredBlob: true; bytes: number }
  | { ok: false; deliveredBlob: false; error: string };
type GateMode = 'saved-revision' | 'header';
interface DigestGate {
  mode: GateMode;
  projectId: string;
  maxPauses: number;
  matches: number;
  paused: number;
  releases: Map<number, () => void>;
  waiters: Map<number, () => void>;
  events: Array<{ match: number; inputBytes: number; kind: GateMode }>;
  restore(): void;
}

let gate: DigestGate | undefined;
let exportOperation: Promise<ExportOutcome> | undefined;
let deliveredBlob: Blob | undefined;
let deliveredCount = 0;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Synthetic snapshot read failed.'));
  });
}

async function readSnapshot(projectId: string) {
  const database = await requestResult(indexedDB.open('threadpack-project-library'));
  try {
    const transaction = database.transaction(['projects', 'memory', 'updates', 'sessions', 'revisions', 'trustEvents'], 'readonly');
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic snapshot read aborted.'));
      transaction.onerror = () => reject(transaction.error ?? new Error('Synthetic snapshot read failed.'));
    });
    const [project, facts, updates, sessions, revisions, trustEvents] = await Promise.all([
      requestResult(transaction.objectStore('projects').get(projectId) as IDBRequest<ProjectRecord | undefined>),
      requestResult(transaction.objectStore('memory').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectMemoryFact[]>),
      requestResult(transaction.objectStore('updates').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectUpdateProposal[]>),
      requestResult(transaction.objectStore('sessions').index('projectId').count(IDBKeyRange.only(projectId))),
      requestResult(transaction.objectStore('revisions').index('projectId').count(IDBKeyRange.only(projectId))),
      requestResult(transaction.objectStore('trustEvents').index('projectId').count(IDBKeyRange.only(projectId))),
    ]);
    await done;
    // Only an allowlisted state projection leaves browser memory. No complete
    // database, recovery bundle, device key or backup content is serialized.
    return {
      project: project ? { id: project.id, updatedAt: project.updatedAt, summary: project.summary,
        restoring: project.restoringSince !== undefined, migrations: project.migrationHistory?.length ?? 0 } : null,
      facts: facts.map(fact => ({ id: fact.id, status: fact.status, revision: fact.revision ?? 1,
        hasSignedConfirmation: !!fact.confirmationEventId, hasSignedRevocation: !!fact.confirmationRevocationEventId,
        statusHistory: fact.statusHistory?.map(change => change.status) ?? [] })).sort((left, right) => left.id.localeCompare(right.id)),
      updates: updates.map(update => ({ id: update.id, status: update.status, acceptedFactId: update.acceptedFactId ?? null,
        statusHistory: update.statusHistory.map(change => change.status),
        auditActions: update.auditHistory.map(entry => entry.action) })).sort((left, right) => left.id.localeCompare(right.id)),
      counts: { facts: facts.length, updates: updates.length, sessions, revisions, trustEvents },
    };
  } finally { database.close(); }
}

async function fileHandle(name: string): Promise<SharedProjectFileHandle> {
  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle('threadpack-backup-snapshot-synthetic', { create: true });
  return await directory.getFileHandle(name, { create: true }) as SharedProjectFileHandle;
}

async function sha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function dataBytes(data: BufferSource): Uint8Array {
  return data instanceof ArrayBuffer ? new Uint8Array(data)
    : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function armDigestGate(projectId: string, mode: GateMode, maxPauses: number) {
  if (gate || exportOperation) throw new Error('Only one synthetic manual export may be active.');
  const prototype = Object.getPrototypeOf(crypto.subtle) as SubtleCrypto;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'digest');
  if (!descriptor || typeof descriptor.value !== 'function') throw new Error('Native crypto digest is unavailable.');
  const original = descriptor.value as SubtleCrypto['digest'];
  const control: DigestGate = {
    mode, projectId, maxPauses, matches: 0, paused: 0,
    releases: new Map(), waiters: new Map(), events: [],
    restore: () => Object.defineProperty(prototype, 'digest', descriptor),
  };
  Object.defineProperty(prototype, 'digest', {
    ...descriptor,
    value: async function(this: SubtleCrypto, algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
      if (name.toUpperCase() === 'SHA-256') {
        const bytes = dataBytes(data);
        const text = new TextDecoder().decode(bytes);
        let matched = mode === 'saved-revision' && text === sourceContent;
        if (mode === 'header' && text.startsWith('{"type":"threadpack_project"')) {
          const value = JSON.parse(text) as { type?: string; projectId?: string };
          matched = value.type === 'threadpack_project' && value.projectId === projectId;
        }
        if (matched) {
          const current = ++control.matches;
          control.events.push({ match: current, inputBytes: bytes.byteLength, kind: mode });
          if (current <= maxPauses) {
            let release!: () => void;
            const released = new Promise<void>(resolve => { release = resolve; });
            control.releases.set(current, release);
            control.paused = current;
            control.waiters.get(current)?.();
            control.waiters.delete(current);
            await released;
          }
        }
      }
      // Every intercepted call still invokes native WebCrypto; no digest,
      // store return value, IDB method, permission or project stamp is mocked.
      return original.call(this, algorithm, data);
    },
  });
  gate = control;
}

const backupSnapshotHarness = {
  store: { updateProject, revokeAcceptedProjectUpdate },
  async acceptedFixture() {
    const project = await createProject('Synthetic manual backup snapshot');
    const session = await saveProjectSession(project.id, {
      title: 'Synthetic backup evidence', sourceName: 'synthetic-backup-snapshot.jsonl',
      platform: 'generic', sourceId: 'synthetic-backup-snapshot', format: 'Messages JSON export',
      messageCount: 1, content: sourceContent,
    });
    // Synthetic recovery material stays only in the isolated browser storage.
    const identity = await createProjectTrustIdentity(project.id, 'synthetic-backup-snapshot-only-passphrase');
    await acknowledgeProjectRecoveryBundle(project.id, identity.recoveryBundle.publicKeyFingerprint);
    const trust = await getProjectTrustSummary(project.id);
    if (!trust.readyForConfirmations) throw new Error('Synthetic local signing identity is not ready.');
    await connectSharedProjectBackup(project.id, await fileHandle('fixture-backup.jsonl'));
    const client = 'synthetic-backup-snapshot-client';
    const idempotencyKey = 'accepted-before-manual-export';
    const proposalId = `mcp-${(await sha256(JSON.stringify([project.id, client, idempotencyKey]))).slice(0, 40)}`;
    const proposal = { id: proposalId, projectId: project.id, client, idempotencyKey,
      category: 'decision', topic: 'Synthetic consistent backup', statement: 'Synthetic accepted backup decision.',
      evidenceReference: 'Synthetic saved revision', evidenceQuote: quote,
      sessionId: session.sessionId, sessionVersion: session.version, messageId: 'snapshot-message-1', createdAt: Date.now() };
    const line = `${JSON.stringify({ type: 'threadpack_update', version: 1,
      fingerprint: await sha256(JSON.stringify(proposal)), proposal })}\n`;
    const inbox = await fileHandle('fixture-inbox.jsonl');
    const writable = await inbox.createWritable();
    await writable.write(line);
    await writable.close();
    const imported = await connectSharedProjectInbox(project.id, inbox);
    if (imported.imported !== 1) throw new Error('Synthetic candidate was not imported through the actual store.');
    const acceptedStatus = await reviewProjectUpdateProposal(project.id, proposalId, 'accepted');
    const snapshot = await readSnapshot(project.id);
    const accepted = snapshot.updates.find(update => update.id === proposalId);
    if (acceptedStatus !== 'confirmed' || accepted?.status !== 'accepted' || !accepted.acceptedFactId) {
      throw new Error('The actual candidate review did not produce a confirmed accepted fact.');
    }
    return { projectId: project.id, proposalId, factId: accepted.acceptedFactId, snapshot,
      trustReady: trust.readyForConfirmations, fixtureType: 'Actual session, trust identity, OPFS proposal import and accepted review.' };
  },
  async churnFixture() {
    const project = await createProject('Synthetic continuous backup editing');
    return { projectId: project.id, snapshot: await readSnapshot(project.id) };
  },
  readSnapshot,
  startExport(projectId: string, mode: GateMode, maxPauses: number) {
    deliveredBlob = undefined;
    deliveredCount = 0;
    armDigestGate(projectId, mode, maxPauses);
    exportOperation = exportProjectBackup(projectId).then(blob => {
      deliveredBlob = blob;
      deliveredCount++;
      return { ok: true as const, deliveredBlob: true as const, bytes: blob.size };
    }, caught => ({ ok: false as const, deliveredBlob: false as const,
      error: caught instanceof Error ? caught.message : String(caught) }));
  },
  async waitForPause(expected: number) {
    if (!gate || !exportOperation) throw new Error('No synthetic export is active.');
    const active = gate;
    const entered = active.paused >= expected ? Promise.resolve()
      : new Promise<void>(resolve => { active.waiters.set(expected, resolve); });
    return Promise.race([
      entered.then(() => ({ entered: true as const, match: expected })),
      exportOperation.then(result => ({ entered: false as const, result })),
    ]);
  },
  releasePause(match: number) {
    if (!gate?.releases.has(match)) throw new Error('The requested native digest is not paused.');
    gate.releases.get(match)!();
    gate.releases.delete(match);
  },
  async finishExport() {
    if (!exportOperation || !gate) throw new Error('No synthetic export was started.');
    try {
      const outcome = await exportOperation;
      return { outcome, deliveredCount, gate: { mode: gate.mode, matches: gate.matches,
        pauses: gate.paused, events: gate.events }, privateBlobAvailable: deliveredBlob !== undefined };
    } finally {
      gate.restore();
      gate = undefined;
      exportOperation = undefined;
    }
  },
  async inspectDeliveredBackup(factId: string, proposalId: string) {
    if (!deliveredBlob) throw new Error('No validated manual backup Blob was delivered.');
    const text = await deliveredBlob.text();
    const records = text.trimEnd().split('\n').map(line => JSON.parse(line) as Record<string, unknown>);
    const header = records[0] as { version?: number; projectId?: string; project?: { updatedAt?: number } };
    const memory = records.find(record => record.type === 'memory' && (record.data as { id?: string })?.id === factId);
    const update = records.find(record => record.type === 'update' && (record.data as { id?: string })?.id === proposalId);
    const memoryData = memory?.data as { id?: string; status?: string; revision?: number } | undefined;
    const updateData = update?.data as { id?: string; status?: string; acceptedFactId?: string } | undefined;
    const manifest = records.at(-1) as { type?: string; recordCount?: number; recordChainHash?: string; recordCounts?: unknown };
    return { bytes: deliveredBlob.size, sha256: await sha256(text), version: header.version,
      projectId: header.projectId, projectUpdatedAt: header.project?.updatedAt,
      fact: memoryData ? { id: memoryData.id, status: memoryData.status, revision: memoryData.revision } : null,
      update: updateData ? { id: updateData.id, status: updateData.status, acceptedFactId: updateData.acceptedFactId } : null,
      manifest: { type: manifest.type, recordCount: manifest.recordCount,
        recordChainHash: manifest.recordChainHash, recordCounts: manifest.recordCounts },
      actualRecordCountBeforeManifest: records.length - 1 };
  },
  async preflightAndRestoreDeliveredBackup() {
    if (!deliveredBlob) throw new Error('No validated manual backup Blob was delivered.');
    const preflight = await preflightProjectBackup(deliveredBlob);
    const restored = await restoreProjectBackup(deliveredBlob, undefined, preflight.sourceChainHash);
    const snapshot = await readSnapshot(restored.project.id);
    const facts = await listProjectMemory(restored.project.id);
    const trust = await getProjectTrustSummary(restored.project.id);
    return {
      preflight: { version: preflight.version, targetVersion: preflight.targetVersion,
        manifestVerified: preflight.manifestVerified, sourceChainHash: preflight.sourceChainHash,
        totalRecords: preflight.totalRecords, recordCounts: preflight.recordCounts,
        memoryPreviewEntries: preflight.memoryPreview.entryCount },
      restore: { projectId: restored.project.id, alreadyImported: restored.alreadyImported,
        resumed: restored.resumed ?? false, snapshot,
        projection: facts.map(fact => ({ id: fact.id, status: fact.status,
          confirmationTrust: fact.confirmationTrust, lifecycleTrust: fact.lifecycleTrust,
          evidenceBindings: fact.evidence.map(citation => citation.bindingStatus) })),
        trust: { trusted: trust.trusted, readyForConfirmations: trust.readyForConfirmations,
          trustStatus: trust.state?.trustStatus, events: trust.events.length, issue: trust.issue ?? null } },
    };
  },
  cleanup() {
    gate?.restore();
    for (const release of gate?.releases.values() ?? []) release();
    gate = undefined;
  },
};

export type BackupSnapshotHarness = typeof backupSnapshotHarness;
declare global { interface Window { __backupSnapshotHarness: BackupSnapshotHarness } }
window.__backupSnapshotHarness = backupSnapshotHarness;
