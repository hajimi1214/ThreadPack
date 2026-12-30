import assert from 'node:assert/strict';
import test from 'node:test';
import { projectTaskRevisionChanged, projectUpdatesForProject, projectUpdateCanRevoke, projectUpdateIsLinkedTaskResult } from '../src/projects/task-update-review.js';

test('project review updates are isolated while the selected project changes', () => {
  const proposals = [
    { projectId: 'project-a', id: 'proposal-a' },
    { projectId: 'project-b', id: 'proposal-b' },
  ];
  assert.deepEqual(projectUpdatesForProject(proposals, 'project-a'), [proposals[0]]);
  assert.deepEqual(projectUpdatesForProject(proposals, 'project-b'), [proposals[1]]);
  assert.deepEqual(projectUpdatesForProject(proposals, null), []);
});

test('task update review warns only when a valid submitted revision is stale', () => {
  assert.equal(projectTaskRevisionChanged(4, 4), false);
  assert.equal(projectTaskRevisionChanged(4, 5), true);
  assert.equal(projectTaskRevisionChanged(undefined, 5), false);
  assert.equal(projectTaskRevisionChanged(4, undefined), false);
  assert.equal(projectTaskRevisionChanged(0, 5), false);
  assert.equal(projectTaskRevisionChanged(4, Number.NaN), false);
});

test('linked task results cannot use generic revoke because that would terminate the task fact', () => {
  const linkedTaskResult = { category: 'task' as const, taskId: 'task-1', claimId: 'claim-1', acceptedFactId: 'task-1', status: 'accepted' as const };
  assert.equal(projectUpdateIsLinkedTaskResult(linkedTaskResult), true);
  assert.equal(projectUpdateCanRevoke(linkedTaskResult), false);
  assert.equal(projectUpdateCanRevoke({ ...linkedTaskResult, acceptedFactId: 'separate-fact' }), true);
  assert.equal(projectUpdateCanRevoke({ ...linkedTaskResult, status: 'revoked' }), false);
});
