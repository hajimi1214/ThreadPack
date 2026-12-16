import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { after, test } from 'node:test';
import { sha256Fingerprint } from '../src/handoff-draft';
import type { SharedProjectFileHandle } from '../src/projects/store';
import * as store from '../src/projects/store';

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

const nativeStructuredClone = globalThis.structuredClone;
const fakeFileHandles = new WeakSet<object>();
globalThis.structuredClone = (<T>(value: T, options?: StructuredSerializeOptions): T => {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const handles = Object.entries(record).filter(([, entry]) => entry && typeof entry === 'object' && fakeFileHandles.has(entry));
    if (handles.length) {
      const copy = nativeStructuredClone(Object.fromEntries(Object.entries(record).filter(([key]) => !handles.some(([handleKey]) => handleKey === key))), options);
      for (const [key, handle] of handles) (copy as Record<string, unknown>)[key] = handle;
      return copy as T;
    }
  }
  return nativeStructuredClone(value, options);
});

after(() => { globalThis.structuredClone = nativeStructuredClone; });

function createSharedFile(name: string, initialContent = '', inbox = false) {
  let content = initialContent;
  let readPermission: PermissionState = 'granted';
  const handle = {
    kind: 'file' as const,
    name,
    getFile: async () => new Blob([content]),
    isSameEntry: async (other: FileSystemFileHandle): Promise<boolean> => other === handle as unknown as FileSystemFileHandle,
    queryPermission: async ({ mode }: { mode?: 'read' | 'readwrite' } = {}) => mode === 'read' && inbox
      ? readPermission : 'granted',
    requestPermission: async ({ mode }: { mode?: 'read' | 'readwrite' } = {}) => {
      if (mode === 'read' && inbox) readPermission = 'granted';
      return 'granted' as PermissionState;
    },
    createWritable: async () => ({
      write: async (value: Blob | BufferSource | string) => {
        if (value instanceof Blob) content = await value.text();
        else if (typeof value === 'string') content = value;
        else content = new TextDecoder().decode(value instanceof ArrayBuffer ? value : value.buffer);
      },
      close: async () => {},
      abort: async () => {},
    }),
    setReadPermission(permission: PermissionState) { readPermission = permission; },
    text() { return content; },
  };
  fakeFileHandles.add(handle);
  return handle;
}

test('restored inbox permission imports a candidate that can be accepted into the shared backup', async () => {
  const project = await store.createProject('Inbox review recovery');
  const { recoveryBundle } = await store.createProjectTrustIdentity(project.id, 'synthetic-inbox-review-recovery-passphrase');
  await store.acknowledgeProjectRecoveryBundle(project.id, recoveryBundle.publicKeyFingerprint);
  const messageText = 'The reviewed proposal is supported by this saved message.';
  const session = await store.saveProjectSession(project.id, {
    title: 'Synthetic source', sourceName: 'source.jsonl', platform: 'generic', sourceId: 'inbox-review-recovery',
    format: 'JSONL', messageCount: 1, content: `${JSON.stringify({ id: 'message-1', role: 'user', content: messageText })}\n`,
  });
  const backupFile = createSharedFile('project.jsonl');
  const backupHandle = backupFile as unknown as SharedProjectFileHandle;
  const initialStatus = await store.connectSharedProjectBackup(project.id, backupHandle);
  assert.equal(initialStatus.state, 'current');

  const client = 'offline-integration-client';
  const idempotencyKey = 'candidate-after-permission-recovery';
  const proposalId = `mcp-${(await sha256Fingerprint(JSON.stringify([project.id, client, idempotencyKey]))).slice(0, 40)}`;
  const proposal = {
    id: proposalId,
    projectId: project.id,
    client,
    idempotencyKey,
    sessionId: session.sessionId,
    sessionVersion: session.version,
    messageId: 'message-1',
    category: 'open-question',
    topic: 'Local inbox recovery',
    statement: 'Keep the recovered candidate available for user review.',
    evidenceReference: 'Saved synthetic message',
    evidenceQuote: messageText,
    createdAt: Date.now(),
  };
  const candidateRecord = {
    type: 'threadpack_update',
    version: 1,
    proposal,
    fingerprint: await sha256Fingerprint(JSON.stringify(proposal)),
  };
  const inboxFile = createSharedFile('updates.jsonl', `${JSON.stringify(candidateRecord)}\n`, true);
  const inboxHandle = inboxFile as unknown as SharedProjectFileHandle;
  const imported = await store.connectSharedProjectInbox(project.id, inboxHandle);
  assert.deepEqual(imported, { imported: 1, pending: 1, changed: true });

  inboxFile.setReadPermission('prompt');
  await assert.rejects(store.importSharedProjectUpdates(project.id), /permission is required/);
  const recovered = await store.reconnectSharedProjectInbox(project.id);
  assert.deepEqual(recovered, { imported: 0, pending: 1, changed: false });

  const pendingProposal = (await store.listProjectUpdateProposals(project.id)).find(item => item.id === proposalId);
  assert.equal(pendingProposal?.status, 'pending');
  assert.equal(await store.reviewProjectUpdateProposal(project.id, proposalId, 'accepted'), 'confirmed');
  const acceptedProposal = (await store.listProjectUpdateProposals(project.id)).find(item => item.id === proposalId);
  assert.equal(acceptedProposal?.status, 'accepted');
  assert.ok(acceptedProposal?.acceptedFactId);
  assert.deepEqual(acceptedProposal?.statusHistory.map(entry => entry.status), ['pending', 'reviewing', 'accepted']);

  const acceptedFact = (await store.listProjectMemory(project.id)).find(item => item.id === acceptedProposal?.acceptedFactId);
  assert.equal(acceptedFact?.status, 'confirmed');
  assert.equal(acceptedFact?.confirmationTrust, 'authenticated');
  assert.equal(acceptedFact?.evidence[0]?.proposalId, proposalId);

  const synced = await store.syncSharedProjectBackup(project.id);
  assert.equal(synced.state, 'current');
  const sharedRecords = backupFile.text().trim().split(/\r?\n/).map(line => JSON.parse(line) as {
    type?: string; data?: { id?: string; status?: string; acceptedFactId?: string; confirmationTrust?: string };
  });
  assert.ok(sharedRecords.some(record => record.type === 'update' && record.data?.id === proposalId
    && record.data?.status === 'accepted' && record.data?.acceptedFactId === acceptedProposal?.acceptedFactId));
  assert.ok(sharedRecords.some(record => record.type === 'memory' && record.data?.id === acceptedProposal?.acceptedFactId
    && record.data?.status === 'confirmed'));
});
