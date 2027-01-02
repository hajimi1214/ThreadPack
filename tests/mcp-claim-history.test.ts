import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectMemoryFact, ProjectTaskClaimEvent } from '../src/projects/memory-types';
import { deriveMcpTaskClaimHistory } from '../cli/mcp-server';

test('claim history merges backup and inbox events with current per-client lease state', () => {
  const projectId = 'claim-history-project';
  const client = 'local-client';
  const event = (id: string, claimId: string, action: ProjectTaskClaimEvent['action'], idempotencyKey: string, createdAt: number,
    expiresAt?: number, eventClient = client): ProjectTaskClaimEvent => ({
    key: `test\0${id}`, id, projectId, claimId, taskId: 'task-1', client: eventClient, idempotencyKey, action, createdAt,
    ...(action === 'released' ? {} : { leaseSeconds: 60, expiresAt: expiresAt ?? createdAt + 60_000 }),
  });
  const initial = event('claim-event-1', 'claim-1', 'claimed', 'claim-key', 10);
  const renewal = event('claim-event-2', 'claim-1', 'renewed', 'renew-key', 20);
  const secondClaim = event('claim-event-3', 'claim-2', 'claimed', 'second-claim-key', 10);
  const release = event('claim-event-4', 'claim-2', 'released', 'release-key', 25);
  const foreign = event('claim-event-5', 'foreign-claim', 'claimed', 'foreign-key', 30, undefined, 'other-client');
  const task = { id: 'task-1', category: 'task', status: 'confirmed', conflictsWith: [], taskState: 'in-progress' } as unknown as ProjectMemoryFact;

  const limited = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim], [initial, renewal, secondClaim, release, foreign],
    [task], client, 2, 30) as {
    submissions: { action: string; idempotencyKey: string; claimStatusAtSnapshot: string; effectiveActionAtSnapshot?: string; leaseExpiresAtAtSnapshot?: number }[];
    totalCount: number; offset: number; hasMore: boolean; nextOffset?: number; historySnapshot: string; evaluatedAt: number;
  };
  assert.equal(limited.totalCount, 4);
  assert.equal(limited.offset, 0);
  assert.equal(limited.hasMore, true);
  assert.equal(limited.nextOffset, 2);
  assert.match(limited.historySnapshot, /^[a-f0-9]{64}$/);
  assert.deepEqual(limited.submissions.map(row => [row.action, row.idempotencyKey, row.claimStatusAtSnapshot]), [
    ['released', 'release-key', 'released'], ['renewed', 'renew-key', 'active'],
  ]);
  assert.equal('leaseExpiresAtAtSnapshot' in (limited.submissions[0] ?? {}), false);
  assert.equal(limited.submissions[1]?.effectiveActionAtSnapshot, 'renewed');

  const olderPage = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim], [initial, renewal, secondClaim, release, foreign],
    [task], client, 2, 30_000, limited.nextOffset!, limited.historySnapshot, limited.evaluatedAt) as {
    submissions: { action: string; idempotencyKey: string }[]; offset: number; hasMore: boolean; nextOffset?: number;
  };
  assert.equal(olderPage.offset, 2);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextOffset, undefined);
  assert.deepEqual(olderPage.submissions.map(({ action, idempotencyKey }) => [action, idempotencyKey]), [
    ['claimed', 'second-claim-key'], ['claimed', 'claim-key'],
  ]);

  const changedTask = { ...task, status: 'needs-review' } as unknown as ProjectMemoryFact;
  const taskChangedPage = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim],
    [initial, renewal, secondClaim, release, foreign], [changedTask], client, 2, 30_000,
    olderPage.offset, limited.historySnapshot, limited.evaluatedAt) as {
    submissions: { idempotencyKey: string; claimStatusAtSnapshot: string }[]; offset: number; historySnapshotChanged?: boolean;
  };
  assert.equal(taskChangedPage.historySnapshotChanged, true);
  assert.equal(taskChangedPage.offset, 0);
  assert.equal(taskChangedPage.submissions.find(row => row.idempotencyKey === 'renew-key')?.claimStatusAtSnapshot, 'task-ineligible');

  const newerClaim = event('claim-event-6', 'claim-3', 'claimed', 'new-claim-key', 40);
  const changedPage = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim],
    [initial, renewal, secondClaim, release, foreign, newerClaim], [task], client, 2, 30_000,
    olderPage.offset, limited.historySnapshot, limited.evaluatedAt) as {
    submissions: { idempotencyKey: string }[]; offset: number; historySnapshotChanged?: boolean;
  };
  assert.equal(changedPage.historySnapshotChanged, true);
  assert.equal(changedPage.offset, 0);
  assert.equal(changedPage.submissions[0]?.idempotencyKey, 'new-claim-key');

  const unrelatedProjectClaim = { ...event('claim-event-7', 'other-project-claim', 'claimed', 'other-project-key', 50),
    projectId: 'another-project' };
  const foreignClaimIdReuse = { ...event('claim-event-8', 'claim-1', 'released', 'foreign-claim-key', 28,
    undefined, 'other-client'), taskId: 'other-task' };
  const foreignReferencedTask = { ...task, id: 'other-task', status: 'rejected' } as unknown as ProjectMemoryFact;
  const scoped = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim, unrelatedProjectClaim],
    [initial, renewal, secondClaim, release, foreign, unrelatedProjectClaim, foreignClaimIdReuse],
    [task, foreignReferencedTask], client, 50, 30) as {
    submissions: Record<string, unknown>[]; historySnapshot: string;
  };
  assert.equal(scoped.historySnapshot, limited.historySnapshot);
  assert.equal(scoped.submissions.some(row => row.idempotencyKey === 'foreign-key'
    || row.idempotencyKey === 'other-project-key' || row.idempotencyKey === 'foreign-claim-key'), false);
  const firstConflictProjection = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim],
    [initial, renewal, secondClaim, release, foreign], [{ ...task, conflictsWith: ['private-conflict-one'] }], client, 2, 30) as {
    historySnapshot: string;
  };
  const secondConflictProjection = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim],
    [initial, renewal, secondClaim, release, foreign], [{ ...task, conflictsWith: ['private-conflict-two'] }], client, 2, 30) as {
    historySnapshot: string;
  };
  assert.equal(firstConflictProjection.historySnapshot, secondConflictProjection.historySnapshot);
  const ownRenewal = scoped.submissions.find(row => row.idempotencyKey === 'renew-key');
  assert.equal(ownRenewal?.effectiveActionAtSnapshot, 'renewed');
  assert.equal(ownRenewal?.claimStatusAtSnapshot, 'active');

  const all = deriveMcpTaskClaimHistory(projectId, 100, [initial, secondClaim], [initial, renewal, secondClaim, release, foreign],
    [task], client, 50, 30) as { submissions: Record<string, unknown>[]; trustBoundary: string };
  const firstClaim = all.submissions.find(row => row.idempotencyKey === 'claim-key');
  assert.equal(firstClaim?.submissionState, 'in-inbox-and-project');
  assert.equal(firstClaim?.effectiveActionAtSnapshot, 'renewed');
  assert.equal(firstClaim?.leaseExpiresAtAtSnapshot, 60_020);
  assert.equal(all.submissions.some(row => row.idempotencyKey === 'foreign-key'), false);
  assert.match(all.trustBoundary, /live presence/);
});

test('claim history paging pins lease evaluation time until the snapshot changes', () => {
  const projectId = 'claim-history-project';
  const client = 'local-client';
  const task = { id: 'task-1', category: 'task', status: 'confirmed', conflictsWith: [], taskState: 'in-progress' } as unknown as ProjectMemoryFact;
  const event = (id: string, createdAt: number, expiresAt: number): ProjectTaskClaimEvent => ({
    key: 'test\0' + id, id, projectId, claimId: id, taskId: task.id, client, idempotencyKey: id,
    action: 'claimed', createdAt, expiresAt, leaseSeconds: 60,
  });
  const first = event('claim-1', 1, 1_050);
  const second = event('claim-2', 2, 1_100);
  const initial = deriveMcpTaskClaimHistory(projectId, 100, [first, second], [], [task], client, 1, 1_000) as {
    submissions: { eventId: string; claimStatusAtSnapshot: string }[]; nextOffset: number; historySnapshot: string; evaluatedAt: number;
  };
  assert.equal(initial.submissions[0]?.claimStatusAtSnapshot, 'active');
  assert.equal(initial.evaluatedAt, 1_000);
  const next = deriveMcpTaskClaimHistory(projectId, 100, [first, second], [], [task], client, 1, 1_200,
    initial.nextOffset, initial.historySnapshot, initial.evaluatedAt) as {
    submissions: { eventId: string; claimStatusAtSnapshot: string }[]; historySnapshot: string; evaluatedAt: number;
  };
  assert.equal(next.submissions[0]?.eventId, 'claim-1');
  assert.equal(next.submissions[0]?.claimStatusAtSnapshot, 'active');
  assert.equal(next.evaluatedAt, initial.evaluatedAt);
  assert.equal(next.historySnapshot, initial.historySnapshot);
  const changed = deriveMcpTaskClaimHistory(projectId, 100, [first, second, event('claim-3', 3, 1_300)], [], [task], client, 1, 1_200,
    initial.nextOffset, initial.historySnapshot, initial.evaluatedAt) as {
    offset: number; historySnapshotChanged?: boolean; evaluatedAt: number;
  };
  assert.equal(changed.historySnapshotChanged, true);
  assert.equal(changed.offset, 0);
  assert.equal(changed.evaluatedAt, 1_200);
});

test('claim history rejects conflicting backup and inbox copies and invalid limits', () => {
  const projectId = 'claim-history-project';
  const event: ProjectTaskClaimEvent = { key: 'test\0claim-event', id: 'claim-event', projectId, claimId: 'claim-1', taskId: 'task-1',
    client: 'local-client', idempotencyKey: 'claim-key', action: 'claimed', createdAt: 10, leaseSeconds: 60, expiresAt: 60_010 };
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [{ ...event, expiresAt: 70_010 }], [], 'local-client', 20, 30), /differs between/);
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [], [], 'local-client', 51, 30), /invalid or unauthorized/);
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [], [], 'local-client', 20, 30, -1), /invalid or unauthorized/);
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [], [], 'local-client', 20, 30, 1), /invalid or unauthorized/);
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [], [], 'local-client', 20, 30, 1, 'invalid-cursor', 30), /invalid or unauthorized/);
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [], [], 'local-client', 20, 30, 1, 'a'.repeat(64)), /invalid or unauthorized/);
  assert.throws(() => deriveMcpTaskClaimHistory(projectId, 100, [event], [], [], 'local-client', 20, 30, 1_000_001,
    'a'.repeat(64), 30), /invalid or unauthorized/);
});
