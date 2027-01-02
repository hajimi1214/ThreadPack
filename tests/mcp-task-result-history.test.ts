import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectMemoryFact } from '../src/projects/memory-types';
import { deriveMcpTaskResultHistory, projectTaskResultHistory } from '../cli/mcp-server';

test('task result history pages the configured client and restarts after snapshot changes', () => {
  const projectId = 'result-history-project';
  const taskId = 'task-1';
  const client = 'codex-local';
  const task = { id: taskId, status: 'confirmed', taskState: 'in-progress', revision: 4,
    confirmationTrust: 'authenticated' } as unknown as ProjectMemoryFact;
  const result = (id: string, createdAt: number, resultClient = client, resultTaskId = taskId, statement = id) => ({
    id, status: 'accepted', statusChangedAt: createdAt + 1, client: resultClient, acceptedFactId: id,
    taskId: resultTaskId, claimId: 'claim-' + id, taskRevision: 4, taskState: 'in-progress' as const,
    topic: 'Progress', statement, createdAt,
  });
  const updates = [result('older', 10), result('newest', 30), result('middle', 20),
    result('foreign-client', 40, 'workbuddy-local'), result('foreign-task', 50, client, 'task-2')];
  const first = deriveMcpTaskResultHistory(updates, projectId, taskId, client, 100, task, 2) as {
    receipts: { proposalId: string; resultStatementPreview: string }[]; totalCount: number; offset: number;
    nextOffset?: number; hasMore: boolean; historySnapshot: string;
  };
  assert.equal(first.totalCount, 3);
  assert.equal(first.offset, 0);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextOffset, 2);
  assert.match(first.historySnapshot, /^[a-f0-9]{64}$/);
  assert.deepEqual(first.receipts.map(receipt => receipt.proposalId), ['newest', 'middle']);
  assert.deepEqual(first.receipts.map(receipt => receipt.resultStatementPreview), ['newest', 'middle']);
  assert.doesNotMatch(JSON.stringify(first), /foreign-client|foreign-task/);

  const olderPage = deriveMcpTaskResultHistory(updates, projectId, taskId, client, 100, task, 2,
    first.nextOffset!, first.historySnapshot) as {
    receipts: { proposalId: string }[]; offset: number; hasMore: boolean; nextOffset?: number;
    historySnapshot: string; historySnapshotChanged?: boolean;
  };
  assert.equal(olderPage.offset, 2);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextOffset, undefined);
  assert.deepEqual(olderPage.receipts.map(receipt => receipt.proposalId), ['older']);
  assert.equal(olderPage.historySnapshot, first.historySnapshot);
  assert.equal(olderPage.historySnapshotChanged, undefined);

  const changed = deriveMcpTaskResultHistory([...updates, result('latest', 60)], projectId, taskId, client, 100, task,
    2, olderPage.offset, first.historySnapshot) as {
    receipts: { proposalId: string }[]; offset: number; historySnapshotChanged?: boolean;
  };
  assert.equal(changed.historySnapshotChanged, true);
  assert.equal(changed.offset, 0);
  assert.equal(changed.receipts[0]?.proposalId, 'latest');
});

test('task result default and paged history agree on equal-time latest receipt', () => {
  const projectId = 'result-history-project';
  const taskId = 'task-1';
  const client = 'codex-local';
  const updates = [
    { id: 'alpha', status: 'accepted', statusChangedAt: 11, client, acceptedFactId: 'alpha', taskId, claimId: 'claim-alpha',
      taskRevision: 1, taskState: 'in-progress' as const, topic: 'Progress', statement: 'Alpha', createdAt: 10 },
    { id: 'Zulu', status: 'accepted', statusChangedAt: 11, client, acceptedFactId: 'Zulu', taskId, claimId: 'claim-Zulu',
      taskRevision: 1, taskState: 'in-progress' as const, topic: 'Progress', statement: 'Zulu', createdAt: 10 },
  ];
  const defaultHistory = projectTaskResultHistory(updates, taskId, client);
  const page = deriveMcpTaskResultHistory(updates, projectId, taskId, client, 100, undefined, 2) as {
    receipts: { proposalId: string }[];
  };
  assert.equal(defaultHistory.receipts.at(-1)?.proposalId, page.receipts[0]?.proposalId);
  assert.equal(page.receipts[0]?.proposalId, 'alpha');
});

test('task result history rejects invalid paging bounds and cursors', () => {
  const task = { id: 'task-1', status: 'confirmed', taskState: 'in-progress', revision: 1 } as unknown as ProjectMemoryFact;
  const request = (limit: number, offset: number, snapshot?: string) =>
    deriveMcpTaskResultHistory([], 'project', 'task-1', 'client', 1, task, limit, offset, snapshot);
  assert.throws(() => request(0, 0), /invalid or unauthorized/);
  assert.throws(() => request(51, 0), /invalid or unauthorized/);
  assert.throws(() => request(20, -1), /invalid or unauthorized/);
  assert.throws(() => request(20, 1), /invalid or unauthorized/);
  assert.throws(() => request(20, 1, 'invalid-cursor'), /invalid or unauthorized/);
  assert.throws(() => request(20, 1_000_001, 'a'.repeat(64)), /invalid or unauthorized/);
});
