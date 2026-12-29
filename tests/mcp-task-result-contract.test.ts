import assert from 'node:assert/strict';
import test from 'node:test';
import { isCurrentProjectTaskRevision, projectTaskResultArguments } from '../cli/mcp-server.ts';

test('task-result submissions use the review-only task category and reject unsupported fields', () => {
  const input = {
    idempotencyKey: 'result-1', sessionId: 'session-1', sessionVersion: 2, messageId: 'message-1',
    evidenceQuote: 'The task remains active.', taskId: 'task-1', claimId: 'claim-1', taskState: 'in-progress',
    taskRevision: 4, topic: 'Restore', statement: 'Continue the restore.',
  };
  assert.deepEqual(projectTaskResultArguments(input), { ...input, category: 'task' });
  assert.equal(projectTaskResultArguments({ ...input, taskState: 'unclear' }), undefined);
  assert.equal(projectTaskResultArguments({ ...input, taskRevision: undefined }), undefined);
  assert.equal(projectTaskResultArguments({ ...input, client: 'spoofed-client' }), undefined);
  assert.equal(projectTaskResultArguments({ ...input, claimId: undefined }), undefined);
});

test('task-result submissions can bind to the current revision and detect stale context', () => {
  assert.equal(isCurrentProjectTaskRevision(4, 4), true);
  assert.equal(isCurrentProjectTaskRevision(1, undefined), true);
  assert.equal(isCurrentProjectTaskRevision(3, 4), false);
  assert.equal(isCurrentProjectTaskRevision(4.5, 4), false);
  assert.equal(isCurrentProjectTaskRevision(0, 4), false);
});
