// Test-only source-store entry. Keys, full backups and recovery kits stay local.
import {
  acknowledgeProjectRecoveryBundle, connectSharedProjectBackup, connectSharedProjectInbox,
  createProject, createProjectMemoryFact, createProjectTrustIdentity, exportProjectBackup,
  importSharedProjectUpdates, listProjectTaskClaims, preflightProjectBackup,
  restoreProjectBackup, saveProjectSession,
} from '../../../../../src/projects/store';
import type { ProjectRecord, SharedProjectFileHandle } from '../../../../../src/projects/store';
import type { ProjectMemoryFact, ProjectTaskClaimEvent, ProjectUpdateProposal } from '../../../../../src/projects/memory-types';

const quote = 'Synthetic task completion evidence recorded during a valid lease.';
const originalNow = Date.now;
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Synthetic snapshot read failed.'));
  });
}
async function handle(name: string): Promise<SharedProjectFileHandle> {
  const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle('delayed-renewal-synthetic', { create: true });
  return await directory.getFileHandle(name, { create: true }) as SharedProjectFileHandle;
}
async function writeInbox(text: string) {
  const writable = await (await handle('inbox.jsonl')).createWritable();
  await writable.write(text);
  await writable.close();
}
async function snapshot(projectId: string) {
  const database = await requestResult(indexedDB.open('threadpack-project-library'));
  let raw: { project: ProjectRecord | undefined; claims: ProjectTaskClaimEvent[]; updates: ProjectUpdateProposal[];
    facts: ProjectMemoryFact[]; shared: { inboxReadOffset?: number } | undefined };
  try {
    const transaction = database.transaction(['projects', 'claims', 'updates', 'memory', 'shared'], 'readonly');
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    const [project, claims, updates, facts, shared] = await Promise.all([
      requestResult(transaction.objectStore('projects').get(projectId) as IDBRequest<ProjectRecord | undefined>),
      requestResult(transaction.objectStore('claims').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectTaskClaimEvent[]>),
      requestResult(transaction.objectStore('updates').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectUpdateProposal[]>),
      requestResult(transaction.objectStore('memory').index('projectId').getAll(IDBKeyRange.only(projectId)) as IDBRequest<ProjectMemoryFact[]>),
      requestResult(transaction.objectStore('shared').get(projectId) as IDBRequest<{ inboxReadOffset?: number } | undefined>),
    ]);
    await done;
    raw = { project, claims, updates, facts, shared };
  } finally { database.close(); }
  raw.claims.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  raw.updates.sort((a, b) => a.id.localeCompare(b.id));
  const claims = raw.claims.map(({ key: _key, projectId: _projectId, ...event }) => event);
  return {
    projectUpdatedAt: raw.project?.updatedAt, cursor: raw.shared?.inboxReadOffset ?? 0,
    claims, claimsHash: await sha256(JSON.stringify(raw.claims)), updatesHash: await sha256(JSON.stringify(raw.updates)),
    updates: raw.updates.map(update => ({ id: update.id, status: update.status, taskId: update.taskId,
      claimId: update.claimId, taskState: update.taskState, createdAt: update.createdAt })),
    facts: raw.facts.map(fact => ({ id: fact.id, status: fact.status, taskState: fact.taskState,
      expiresAt: fact.expiresAt ?? null })),
  };
}

const delayedRenewalHarness = {
  quote,
  async fixture() {
    const project = await createProject('Synthetic delayed renewal import');
    const session = await saveProjectSession(project.id, {
      title: 'Synthetic task result', sourceName: 'synthetic-delayed-renewal.jsonl', platform: 'generic',
      sourceId: 'synthetic-delayed-renewal', format: 'Messages JSON export', messageCount: 1,
      content: `${JSON.stringify({ id: 'lease-result-message', role: 'user', content: quote })}\n`,
    });
    const identity = await createProjectTrustIdentity(project.id, 'synthetic-delayed-renewal-only-passphrase');
    await acknowledgeProjectRecoveryBundle(project.id, identity.recoveryBundle.publicKeyFingerprint);
    const task = await createProjectMemoryFact(project.id, {
      category: 'task', topic: 'Synthetic leased task', statement: 'Verify the synthetic delayed lease import.',
      taskState: 'not-started', origin: 'user', status: 'confirmed', evidence: [],
    });
    if (task.status !== 'confirmed') throw new Error('Synthetic task must be actually confirmed.');
    await connectSharedProjectBackup(project.id, await handle('backup.jsonl'));
    await connectSharedProjectInbox(project.id, await handle('inbox.jsonl'));
    return { projectId: project.id, taskId: task.id, sessionId: session.sessionId, sessionVersion: session.version,
      backupText: await (await exportProjectBackup(project.id)).text() };
  },
  writeInbox, snapshot,
  observeAfter(timestamp: number) {
    if (!Number.isSafeInteger(timestamp)) throw new Error('Synthetic observation time must be an integer.');
    Date.now = () => timestamp;
    return Date.now();
  },
  import(projectId: string) { return importSharedProjectUpdates(projectId); },
  claims(projectId: string) { return listProjectTaskClaims(projectId); },
  async boundaryBatch(projectId: string, originalInbox: string) {
    const rows = originalInbox.trimEnd().split('\n').map(line => JSON.parse(line) as {
      type: string; event?: Record<string, unknown>; proposal?: Record<string, unknown>;
    });
    const latest = rows.filter(row => row.type === 'threadpack_task_claim').at(-1)!.event!;
    const previousProposal = rows.find(row => row.type === 'threadpack_update')!.proposal!;
    const client = String(latest.client);
    const key = 'synthetic-boundary-renewal';
    const event = { ...latest, id: `claim-event-${(await sha256(JSON.stringify([projectId, client, key]))).slice(0, 40)}`,
      idempotencyKey: key, action: 'renewed', createdAt: Number(latest.expiresAt),
      leaseSeconds: 900, expiresAt: Number(latest.expiresAt) + 900_000 };
    const claimKey = 'synthetic-boundary-valid-claim';
    const freshClaim = { ...latest,
      id: `claim-event-${(await sha256(JSON.stringify([projectId, client, claimKey]))).slice(0, 40)}`,
      claimId: `claim-${(await sha256(JSON.stringify([projectId, client, claimKey, 'lease']))).slice(0, 40)}`,
      idempotencyKey: claimKey, action: 'claimed', createdAt: Number(latest.expiresAt),
      leaseSeconds: 900, expiresAt: Number(latest.expiresAt) + 900_000 };
    const proposalKey = 'synthetic-boundary-valid-candidate';
    const proposal = { ...previousProposal,
      id: `mcp-${(await sha256(JSON.stringify([projectId, client, proposalKey]))).slice(0, 40)}`,
      idempotencyKey: proposalKey, statement: 'A second synthetic candidate still cites the historical valid lease.' };
    const extra = `${JSON.stringify({ type: 'threadpack_update', version: 1,
      fingerprint: await sha256(JSON.stringify(proposal)), proposal })}\n${JSON.stringify({
      type: 'threadpack_task_claim', version: 1, fingerprint: await sha256(JSON.stringify(freshClaim)), event: freshClaim })}\n${JSON.stringify({
      type: 'threadpack_task_claim', version: 1, fingerprint: await sha256(JSON.stringify(event)), event })}\n`;
    await writeInbox(originalInbox + extra);
    return { equality: event.createdAt === latest.expiresAt, eventCreatedAt: event.createdAt,
      previousExpiresAt: latest.expiresAt, candidateId: proposal.id, freshClaimId: freshClaim.claimId,
      freshClaimEventId: freshClaim.id, claimCreatedAt: freshClaim.createdAt,
      appendedBytes: new TextEncoder().encode(extra).length,
      construction: 'Correct deterministic identities and SHA-256 envelopes; valid candidate then new valid claim precede invalid old-claim boundary renewal. Import queues claims.add for the new claim before rejecting the expired renewal.' };
  },
  async exportAndRestore(projectId: string) {
    const backup = await exportProjectBackup(projectId);
    const text = await backup.text();
    const preflight = await preflightProjectBackup(backup);
    const restored = await restoreProjectBackup(backup, undefined, preflight.sourceChainHash);
    return { backup: { bytes: backup.size, sha256: await sha256(text) },
      preflight: { manifestVerified: preflight.manifestVerified, recordCounts: preflight.recordCounts },
      restored: { projectId: restored.project.id, alreadyImported: restored.alreadyImported,
        snapshot: await snapshot(restored.project.id), claims: await listProjectTaskClaims(restored.project.id) },
    };
  },
  cleanup() { Date.now = originalNow; },
};
export type DelayedRenewalHarness = typeof delayedRenewalHarness;
declare global { interface Window { __delayedRenewalHarness: DelayedRenewalHarness } }
window.__delayedRenewalHarness = delayedRenewalHarness;
