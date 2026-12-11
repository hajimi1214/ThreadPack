import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDecisionRegisterExport } from '../src/projects/decision-register-export';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

function fact(overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: 'project\0decision', id: 'decision', projectId: 'project', normalizedTopic: 'release',
    category: 'decision', topic: 'Release policy', statement: 'Keep signed manifests.', origin: 'user',
    status: 'superseded', statusHistory: [
      { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 },
    ], confirmationTrust: 'authenticated', lifecycleTrust: 'authenticated',
    evidence: [{ id: 'evidence', kind: 'repository', reference: 'src/release.ts', quote: 'PRIVATE QUOTE',
      verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation',
      sessionId: 'PRIVATE SESSION', recordedAt: 20 }],
    conflictsWith: [], supersededBy: 'new-decision', createdAt: 10, updatedAt: 30,
    ...overrides,
  };
}

test('decision register export includes current and terminal decisions with trust history while omitting evidence content', () => {
  const source = [fact(), fact({ id: 'task', category: 'task', topic: 'Task' }), fact({ id: 'other', projectId: 'other' })];
  const exported = JSON.parse(buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: source, exportedAt: 99 }));

  assert.equal(exported.format, 'threadpack-decision-register');
  assert.equal(exported.exportedAt, 99);
  assert.equal(exported.decisions.length, 1);
  assert.equal(exported.decisions[0].status, 'superseded');
  assert.deepEqual(exported.decisions[0].statusHistory, [
    { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 },
  ]);
  assert.equal(exported.decisions[0].confirmationTrust, 'authenticated');
  assert.equal(exported.decisions[0].lifecycleTrust, 'authenticated');
  assert.deepEqual(exported.decisions[0].evidence, [{ kind: 'repository', reference: 'src/release.ts',
    verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation' }]);
  assert.doesNotMatch(JSON.stringify(exported), /PRIVATE QUOTE|PRIVATE SESSION/);
  assert.match(exported.trustBoundary, /not independently verified/);
});
