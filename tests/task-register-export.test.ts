import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTaskRegisterExport } from '../src/projects/task-register-export';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

function fact(overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: 'project\0task', id: 'task', projectId: 'project', normalizedTopic: 'release',
    category: 'task', topic: 'Release task', statement: 'Ship the signed package.', taskState: 'done',
    origin: 'user', status: 'confirmed', statusHistory: [{ status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }],
    confirmationTrust: 'authenticated', lifecycleTrust: 'authenticated', evidence: [{ id: 'evidence', kind: 'repository',
      reference: 'SYNTHETIC_LOCAL_PATH/private/session-title/message-123', quote: 'SYNTHETIC_PRIVATE_QUOTE', commit: 'SYNTHETIC_COMMIT',
      verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation', recordedAt: 20 }],
    conflictsWith: [], createdAt: 10, updatedAt: 20,
    ...overrides,
  };
}

test('task register export separates current and history while omitting evidence content and unrelated projects', () => {
  const exported = JSON.parse(buildTaskRegisterExport({ project: { id: 'project', name: 'Demo' }, exportedAt: 99,
    facts: [fact(), fact({ id: 'active', taskState: 'in-progress', status: 'needs-review', updatedAt: 30 }), fact({ id: 'other', projectId: 'other' }), fact({ id: 'decision', category: 'decision' })] }));

  assert.equal(exported.format, 'threadpack-task-register');
  assert.equal(exported.exportedAt, 99);
  assert.equal('scope' in exported, false);
  assert.deepEqual(exported.tasks.map((item: { id: string; lifecycle: string }) => [item.id, item.lifecycle]), [['active', 'current'], ['task', 'history']]);
  const completed = exported.tasks.find((item: { id: string }) => item.id === 'task');
  assert.equal(completed.taskState, 'done');
  assert.deepEqual(completed.statusHistory, [{ status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }]);
  assert.deepEqual(completed.evidence, [{ kind: 'repository', verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation' }]);
  assert.doesNotMatch(JSON.stringify(exported), /SYNTHETIC_LOCAL_PATH|SYNTHETIC_PRIVATE_QUOTE|SYNTHETIC_COMMIT/);
  assert.match(exported.trustBoundary, /task claims are not independently verified/);
});

test('task register export preserves optional task revision links', () => {
  const exported = JSON.parse(buildTaskRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [
    fact({ id: 'old-task', status: 'superseded', taskState: 'in-progress', supersededBy: 'new-task', updatedAt: 30 }),
    fact({ id: 'new-task', supersedes: 'old-task', reconsiders: 'prior-task', updatedAt: 40 }),
    fact({ id: 'unlinked-task', status: 'needs-review', taskState: 'in-progress', updatedAt: 50 }),
  ] }));

  const tasks = exported.tasks as Array<{ id: string; supersedes?: string; supersededBy?: string; reconsiders?: string }>;
  const linkedTasks = new Map(tasks.map(item => [item.id, item] as const));
  assert.equal(linkedTasks.get('old-task')?.supersededBy, 'new-task');
  assert.equal(linkedTasks.get('new-task')?.supersedes, 'old-task');
  assert.equal(linkedTasks.get('new-task')?.reconsiders, 'prior-task');
  const unlinked = linkedTasks.get('unlinked-task');
  assert.ok(unlinked);
  assert.equal('supersedes' in unlinked, false);
  assert.equal('supersededBy' in unlinked, false);
  assert.equal('reconsiders' in unlinked, false);
});

test('scoped task export labels an empty filtered view and emits only safe scope fields', () => {
  const scope = { view: 'current' as const, filtered: true, privateNote: 'omit me' };
  const exported = JSON.parse(buildTaskRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [], scope }));

  assert.deepEqual(exported.scope, { view: 'current', filtered: true });
  assert.deepEqual(exported.tasks, []);
  assert.equal(JSON.stringify(exported).includes('privateNote'), false);
});
