import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveMcpUpdateHistory } from '../cli/mcp-server';

test('update history merges the selected snapshot and inbox and recovers recent own proposal IDs', () => {
  const projectId = 'history-project';
  const client = 'local-client';
  const audit = [
    { id: 'accepted-proposal', status: 'accepted', client, idempotencyKey: 'accepted-key', createdAt: 10, topic: 'Accepted topic' },
    { id: 'backup-only-proposal', status: 'rejected', client, idempotencyKey: 'backup-only-key', createdAt: 30, topic: 'Backup-only topic' },
    { id: 'foreign-audit', status: 'accepted', client: 'other-client', idempotencyKey: 'foreign-audit-key', createdAt: 50, topic: 'Foreign audit' },
  ];
  const proposals = [
    { id: 'accepted-proposal', projectId, client, idempotencyKey: 'accepted-key', createdAt: 10,
      category: 'decision', topic: 'Accepted topic', statement: 'PRIVATE_CANDIDATE_BODY' },
    { id: 'pending-proposal', projectId, client, idempotencyKey: 'pending-key', createdAt: 20,
      category: 'task', topic: 'Pending topic', statement: 'PRIVATE_PENDING_BODY' },
    { id: 'foreign-proposal', projectId, client: 'other-client', idempotencyKey: 'foreign-key', createdAt: 40,
      category: 'decision', topic: 'Foreign topic', statement: 'PRIVATE_FOREIGN_BODY' },
    { id: 'other-project-proposal', projectId: 'another-project', client, idempotencyKey: 'other-project-key', createdAt: 60 },
  ];

  const limited = deriveMcpUpdateHistory(projectId, 100, audit, proposals, client, 2) as {
    submissions: { proposalId: string; idempotencyKey: string; submissionState: string; reviewStatusAtSnapshot: string }[];
    totalCount: number; hasMore: boolean;
  };
  assert.equal(limited.totalCount, 3);
  assert.equal(limited.hasMore, true);
  assert.deepEqual(limited.submissions.map(({ proposalId, idempotencyKey }) => [proposalId, idempotencyKey]), [
    ['backup-only-proposal', 'backup-only-key'], ['pending-proposal', 'pending-key'],
  ]);

  const all = deriveMcpUpdateHistory(projectId, 100, audit, proposals, client, 50) as {
    submissions: { proposalId: string; submissionState: string; reviewStatusAtSnapshot: string }[];
    trustBoundary: string;
  };
  const accepted = all.submissions.find(item => item.proposalId === 'accepted-proposal');
  assert.deepEqual(accepted, { proposalId: 'accepted-proposal', idempotencyKey: 'accepted-key', createdAt: 10,
    category: 'decision', topic: 'Accepted topic', submissionState: 'in-inbox-and-project', reviewStatusAtSnapshot: 'accepted' });
  assert.match(all.trustBoundary, /untrusted project data/);
  assert.doesNotMatch(JSON.stringify(all), /PRIVATE_(?:CANDIDATE|PENDING|FOREIGN)_BODY|foreign-key|other-project-key/);
});

test('update history rejects invalid bounds and conflicting inbox identity', () => {
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [], [], 'client', 51), /invalid or unauthorized/);
  assert.throws(() => deriveMcpUpdateHistory('project', 10, [
    { id: 'proposal', status: 'pending', client: 'client', idempotencyKey: 'backup-key', createdAt: 1, topic: 'Recovery' },
  ], [{ id: 'proposal', projectId: 'project', client: 'client', idempotencyKey: 'different-key' }], 'client', 20), /inconsistent identity/);
});
