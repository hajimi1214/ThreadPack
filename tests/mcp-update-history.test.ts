import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveMcpUpdateHistory } from '../cli/mcp-server';

test('update history merges the selected snapshot and inbox and recovers recent own proposal IDs', () => {
  const projectId = 'history-project';
  const client = 'local-client';
  const audit = [
    { id: 'accepted-proposal', status: 'accepted', client, idempotencyKey: 'accepted-key', createdAt: 20, topic: 'Accepted topic' },
    { id: 'backup-only-proposal', status: 'rejected', client, idempotencyKey: 'backup-only-key', createdAt: 30, topic: 'Backup-only topic' },
    { id: 'foreign-audit', status: 'accepted', client: 'other-client', idempotencyKey: 'foreign-audit-key', createdAt: 50, topic: 'Foreign audit' },
  ];
  const proposals = [
    { id: 'accepted-proposal', projectId, client, idempotencyKey: 'accepted-key', createdAt: 20,
      category: 'decision', topic: 'Accepted topic', statement: 'PRIVATE_CANDIDATE_BODY' },
    { id: 'pending-proposal', projectId, client, idempotencyKey: 'pending-key', createdAt: 20,
      category: 'task', topic: 'Pending topic', statement: 'PRIVATE_PENDING_BODY' },
    { id: 'foreign-proposal', projectId, client: 'other-client', idempotencyKey: 'foreign-key', createdAt: 40,
      category: 'decision', topic: 'Foreign topic', statement: 'PRIVATE_FOREIGN_BODY' },
    { id: 'other-project-proposal', projectId: 'another-project', client, idempotencyKey: 'other-project-key', createdAt: 60 },
  ];

  const limited = deriveMcpUpdateHistory(projectId, 100, audit, proposals, client, 2) as {
    submissions: { proposalId: string; idempotencyKey: string; submissionState: string; reviewStatusAtSnapshot: string }[];
    totalCount: number; offset: number; hasMore: boolean; nextOffset?: number; historySnapshot: string;
  };
  assert.equal(limited.totalCount, 3);
  assert.equal(limited.offset, 0);
  assert.equal(limited.hasMore, true);
  assert.equal(limited.nextOffset, 2);
  assert.match(limited.historySnapshot, /^[a-f0-9]{64}$/);
  assert.deepEqual(limited.submissions.map(({ proposalId, idempotencyKey }) => [proposalId, idempotencyKey]), [
    ['backup-only-proposal', 'backup-only-key'], ['pending-proposal', 'pending-key'],
  ]);

  const olderPage = deriveMcpUpdateHistory(projectId, 100, audit, proposals, client, 2,
    limited.nextOffset!, limited.historySnapshot) as {
    submissions: { proposalId: string; idempotencyKey: string }[]; offset: number; hasMore: boolean; nextOffset?: number;
  };
  assert.equal(olderPage.offset, 2);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextOffset, undefined);
  assert.deepEqual(olderPage.submissions.map(({ proposalId, idempotencyKey }) => [proposalId, idempotencyKey]), [
    ['accepted-proposal', 'accepted-key'],
  ]);

  const changedPage = deriveMcpUpdateHistory(projectId, 100, audit,
    [...proposals, { id: 'new-proposal', projectId, client, idempotencyKey: 'new-key', createdAt: 40 }],
    client, 2, olderPage.offset, limited.historySnapshot) as {
    submissions: { proposalId: string }[]; offset: number; historySnapshotChanged?: boolean;
  };
  assert.equal(changedPage.historySnapshotChanged, true);
  assert.equal(changedPage.offset, 0);
  assert.equal(changedPage.submissions[0]?.proposalId, 'new-proposal');

  const scoped = deriveMcpUpdateHistory(projectId, 100,
    [...audit, { id: 'other-client-audit', status: 'pending', client: 'other-client', idempotencyKey: 'other-client-key', createdAt: 70, topic: 'Other client topic' }],
    [...proposals,
      { id: 'other-client-proposal', projectId, client: 'other-client', idempotencyKey: 'other-client-proposal-key', createdAt: 80 },
      { id: 'other-project-proposal-2', projectId: 'another-project', client, idempotencyKey: 'other-project-key', createdAt: 90 }],
    client, 50) as { submissions: Record<string, unknown>[]; historySnapshot: string };
  assert.equal(scoped.historySnapshot, limited.historySnapshot);
  assert.equal(scoped.submissions.some(row => row.idempotencyKey === 'other-client-key'
    || row.idempotencyKey === 'other-client-proposal-key' || row.idempotencyKey === 'other-project-key'), false);
  const privateContentProjection = deriveMcpUpdateHistory(projectId, 100,
    audit.map(item => ({ ...item, statement: 'PRIVATE statement variant', reviewNote: 'PRIVATE review note variant' })),
    proposals.map(item => ({ ...item, statement: 'PRIVATE proposal statement', evidenceQuote: 'PRIVATE evidence quote' })),
    client, 50) as { historySnapshot: string };
  assert.equal(privateContentProjection.historySnapshot, limited.historySnapshot);

  const all = deriveMcpUpdateHistory(projectId, 100, audit, proposals, client, 50) as {
    submissions: { proposalId: string; submissionState: string; reviewStatusAtSnapshot: string }[];
    trustBoundary: string;
  };
  const accepted = all.submissions.find(item => item.proposalId === 'accepted-proposal');
  assert.deepEqual(accepted, { proposalId: 'accepted-proposal', idempotencyKey: 'accepted-key', createdAt: 20,
    category: 'decision', topic: 'Accepted topic', submissionState: 'in-inbox-and-project', reviewStatusAtSnapshot: 'accepted' });
  assert.match(all.trustBoundary, /untrusted project data/);
  assert.doesNotMatch(JSON.stringify(all), /PRIVATE_(?:CANDIDATE|PENDING|FOREIGN)_BODY|foreign-key|other-project-key/);
});

test('update history rejects invalid bounds and conflicting inbox identity', () => {
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [], [], 'client', 51), /invalid or unauthorized/);
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [], [], 'client', 20, -1), /invalid or unauthorized/);
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [], [], 'client', 20, 1), /invalid or unauthorized/);
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [], [], 'client', 20, 1, 'invalid-cursor'), /invalid or unauthorized/);
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [], [], 'client', 20, 1_000_001, 'a'.repeat(64)), /invalid or unauthorized/);
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [
    { id: 'proposal', status: 'pending', client: 'client', idempotencyKey: 'backup-key', createdAt: 1, topic: 'Recovery' },
  ], [{ id: 'proposal', projectId: 'project', client: 'client', idempotencyKey: 'different-key' }], 'client', 20), /inconsistent identity/);
});
