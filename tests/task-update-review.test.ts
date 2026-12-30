import assert from 'node:assert/strict';
import test from 'node:test';
import { projectTaskRevisionChanged, projectUpdateCanRevoke, projectUpdateIsLinkedTaskResult, projectUpdateTaskLeaseState, projectUpdateTaskResultCanAccept } from '../src/projects/task-update-review.js';
import { projectScopedValue, projectSessionScopedValue, projectUpdatesForProject } from '../src/projects/project-scope.js';

test('project review updates are isolated while the selected project changes', () => {
  const proposals = [
    { projectId: 'project-a', id: 'proposal-a' },
    { projectId: 'project-b', id: 'proposal-b' },
  ];
  assert.deepEqual(projectUpdatesForProject(proposals, 'project-a'), [proposals[0]]);
  assert.deepEqual(projectUpdatesForProject(proposals, 'project-b'), [proposals[1]]);
  assert.deepEqual(projectUpdatesForProject(proposals, null), []);
});

test('project-scoped state hides the previous project value until its own value is selected', () => {
  const state = { projectId: 'project-a', value: { filename: 'project-a.jsonl' } };
  const fallback = { filename: '' };
  assert.deepEqual(projectScopedValue(state, 'project-b', fallback), fallback);
  assert.deepEqual(projectScopedValue(null, 'project-a', fallback), fallback);
  assert.equal(projectScopedValue(state, 'project-a', fallback).filename, 'project-a.jsonl');
});

test('history state is visible only for the matching project and session', () => {
  const history = { projectId: 'project-a', sessionId: 'session-a', value: ['revision-1'] };
  assert.deepEqual(projectSessionScopedValue(history, 'project-b', 'session-a', []), []);
  assert.deepEqual(projectSessionScopedValue(history, 'project-a', 'session-b', []), []);
  assert.deepEqual(projectSessionScopedValue(history, 'project-a', 'session-a', []), ['revision-1']);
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

test('pending task results warn when their exact client claim is no longer active', () => {
  const proposal = { category: 'task' as const, taskId: 'task-1', claimId: 'claim-1', client: 'codex', status: 'pending' as const };
  const claims = [
    { taskId: 'task-1', claimId: 'claim-1', client: 'codex', state: 'expired' as const },
    { taskId: 'task-1', claimId: 'claim-1', client: 'workbuddy', state: 'released' as const },
    { taskId: 'task-1', claimId: 'claim-2', client: 'codex', state: 'released' as const },
  ];
  assert.equal(projectUpdateTaskLeaseState(proposal, claims), 'expired');
  assert.equal(projectUpdateTaskLeaseState({ ...proposal, status: 'reviewing' }, [{ ...claims[0]!, state: 'released' }]), 'released');
  assert.equal(projectUpdateTaskLeaseState({ ...proposal, status: 'reviewing' }, [{ ...claims[0]!, state: 'superseded' }]), 'superseded');
  assert.equal(projectUpdateTaskLeaseState({ ...proposal, status: 'reviewing' }, [{ ...claims[0]!, state: 'task-ineligible' }]), 'task-ineligible');
  assert.equal(projectUpdateTaskLeaseState({ ...proposal, status: 'accepted' }, [{ ...claims[0]!, state: 'expired' }]), undefined);
  assert.equal(projectUpdateTaskLeaseState(proposal, claims.slice(1)), undefined);
  assert.equal(projectUpdateTaskResultCanAccept({ ...proposal, taskRevision: 1 }, [{ ...claims[0]!, state: 'expired', taskRevision: 1 }]), true);
  assert.equal(projectUpdateTaskResultCanAccept(proposal, [{ ...claims[0]!, state: 'task-ineligible' }]), false);
  assert.equal(projectUpdateTaskResultCanAccept({ ...proposal, taskRevision: 1 }, [{ ...claims[0]!, state: 'active', taskRevision: 2 }]), false);
});
