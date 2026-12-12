import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDecisionRegisterExport } from '../src/projects/decision-register-export';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

interface DecisionExportRecord {
  id: string;
  lifecycle: string;
  supersededBy?: string;
  reconsiders?: string;
  expiresAt?: number;
}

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
  assert.equal('scope' in exported, false);
  assert.equal(exported.decisions.length, 1);
  assert.equal(exported.decisions[0].lifecycle, 'history');
  assert.equal(exported.decisions[0].status, 'superseded');
  assert.deepEqual(exported.decisions[0].statusHistory, [
    { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 },
  ]);
  assert.equal(exported.decisions[0].confirmationTrust, 'authenticated');
  assert.equal(exported.decisions[0].lifecycleTrust, 'authenticated');
  assert.deepEqual(exported.decisions[0].evidence, [{ kind: 'repository',
    verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation' }]);
  assert.doesNotMatch(JSON.stringify(exported), /PRIVATE QUOTE|PRIVATE SESSION|src\/release\.ts/);
  assert.match(exported.trustBoundary, /not independently verified/);
});

test('decision register export preserves optional reconsideration links', () => {
  const exported = JSON.parse(buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [
    fact({ id: 'prior', supersededBy: 'replacement' }),
    fact({ id: 'replacement', status: 'needs-review', reconsiders: 'prior', updatedAt: 40, expiresAt: 12345 }),
    fact({ id: 'unlinked', status: 'needs-review', updatedAt: 50 }),
  ] }));

  const decisions = new Map<string, DecisionExportRecord>(
    exported.decisions.map((decision: DecisionExportRecord) => [decision.id, decision] as const),
  );
  assert.equal(decisions.get('prior')?.supersededBy, 'replacement');
  assert.equal(decisions.get('replacement')?.reconsiders, 'prior');
  assert.equal(decisions.get('prior')?.lifecycle, 'history');
  assert.equal(decisions.get('replacement')?.lifecycle, 'current');
  assert.equal(decisions.get('replacement')?.expiresAt, 12345);
  const unlinkedDecision = decisions.get('unlinked');
  assert.ok(unlinkedDecision);
  assert.equal('reconsiders' in unlinkedDecision, false);
  assert.equal('expiresAt' in unlinkedDecision, false);
});

test('scoped decision export labels an empty filtered view and emits only safe scope fields', () => {
  const scope = { view: 'history' as const, filtered: true, privateNote: 'omit me' };
  const exported = JSON.parse(buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [], scope }));

  assert.deepEqual(exported.scope, { view: 'history', filtered: true });
  assert.deepEqual(exported.decisions, []);
  assert.equal(JSON.stringify(exported).includes('privateNote'), false);
});
