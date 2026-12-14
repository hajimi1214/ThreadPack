import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectMemoryFact, ProjectTaskClaimEvent } from '../src/projects/memory-types';
import { deriveMcpTaskClaimHistory } from '../cli/mcp-server';

test('task claim history restores recent keys and effective leases for the configured client', () => {
  const projectId = 'claim-history-project';
  const client = 'local-client';
  const event = (id: string, claimId: string, action: ProjectTaskClaimEvent['action'], key: string, createdAt: number,
    expiresAt?: number, eventClient = client): ProjectTaskClaimEvent => ({
    key: `test\0${id}`, id, projectId, claimId, taskId: 'task-1', client: eventClient,
    idempotencyKey: key, action, createdAt,
    ...(action === 'released' ? {} : { leaseSeconds: 60, expiresAt: expiresAt ?? createdAt + 60_000 }),
  });
  const initial = event('claim-event-1', 'claim-1', 'claimed', 'claim-key', 10);
  const renewal = event('claim-event-2', 'claim-1', 'renewed', 'renew-key', 20);
  const secondClaim = event('claim-event-3', 'claim-2', 'claimed', 'second-claim-key', 12);
  const release = event('claim-event-4', 'claim-2', 'released', 'release-key', 25);
  const foreign = event('claim-event-5', 'foreign-claim', 'claimed', 'foreign-key', 30, undefined, 'other-client');
  const task = { id: 'task-1', category: 'task', status: 'confirmed', conflictsWith: [], taskState: 'in-progress' } as unknown as ProjectMemoryFact;

  const limited = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim], [initial, renewal, secondClaim, release, foreign],
    [task], client, 2, 30) as {
    submissions: { action: string; idempotencyKey: string; claimStatusAtSnapshot: string; effectiveActionAtSnapshot?: string;
      leaseExpiresAtAtSnapshot?: number }[];
    totalCount: number; offset: number; hasMore: boolean; nextOffset?: number; historySnapshot: string;
  };
  assert.equal(limited.totalCount, 4);
  assert.equal(limited.offset, 0);
  assert.equal(limited.hasMore, true);
  assert.equal(limited.nextOffset, 2);
  assert.deepEqual(limited.submissions.map(row => [row.action, row.idempotencyKey, row.claimStatusAtSnapshot]), [
    ['released', 'release-key', 'released'], ['renewed', 'renew-key', 'active'],
  ]);
  assert.equal('leaseExpiresAtAtSnapshot' in (limited.submissions[0] ?? {}), false);
  assert.equal(limited.submissions[1]?.effectiveActionAtSnapshot, 'renewed');

  const olderPage = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim], [initial, renewal, secondClaim, release, foreign],
    [task], client, 2, 30, limited.nextOffset!, limited.historySnapshot) as {
    submissions: { action: string; idempotencyKey: string }[]; offset: number; hasMore: boolean; nextOffset?: number;
  };
  assert.equal(olderPage.offset, 2);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextOffset, undefined);
  assert.deepEqual(olderPage.submissions.map(({ action, idempotencyKey }) => [action, idempotencyKey]), [
    ['claimed', 'second-claim-key'], ['claimed', 'claim-key'],
  ]);

  const newerClaim = event('claim-event-6', 'claim-3', 'claimed', 'new-claim-key', 40);
  const changedPage = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim],
    [initial, renewal, secondClaim, release, foreign, newerClaim], [task], client, 2, 30,
    olderPage.offset, limited.historySnapshot) as {
    submissions: { idempotencyKey: string }[]; offset: number; historySnapshotChanged?: boolean;
  };
  assert.equal(changedPage.historySnapshotChanged, true);
  assert.equal(changedPage.offset, 0);
  assert.equal(changedPage.submissions[0]?.idempotencyKey, 'new-claim-key');

  const all = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim], [initial, renewal, secondClaim, release, foreign],
    [task], client, 50, 30) as { submissions: Record<string, unknown>[]; trustBoundary: string };
  const firstClaim = all.submissions.find(row => row.idempotencyKey === 'claim-key');
  assert.equal(firstClaim?.submissionState, 'in-inbox-and-project');
  assert.equal(firstClaim?.effectiveActionAtSnapshot, 'renewed');
  assert.equal(firstClaim?.leaseExpiresAtAtSnapshot, 60_020);
  assert.equal(all.submissions.some(row => row.idempotencyKey === 'foreign-key'), false);
  assert.match(all.trustBoundary, /live presence/);
});
