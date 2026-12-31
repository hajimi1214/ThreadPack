import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDecisionRegisterComparisonExport, buildDecisionRegisterExport, compareDecisionRegisterSnapshot, MAX_DECISION_REGISTER_BYTES,
} from '../src/projects/decision-register-export';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

function fact(overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: 'project\0decision', id: 'decision', projectId: 'project', normalizedTopic: 'release',
    category: 'decision', topic: 'Release policy', statement: 'Keep signed manifests.', origin: 'user',
    status: 'superseded', statusHistory: [
      { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 },
    ], confirmationTrust: 'authenticated', lifecycleTrust: 'authenticated',
    evidence: [{ id: 'evidence', kind: 'repository', reference: 'src/private-release.ts', quote: 'PRIVATE QUOTE',
      verification: 'user-recorded', bindingStatus: 'unverified', relation: 'supports', relationBasis: 'user_attestation',
      sessionId: 'PRIVATE SESSION', recordedAt: 20 }],
    conflictsWith: [], supersededBy: 'new-decision', createdAt: 10, updatedAt: 30,
    ...overrides,
  };
}

test('decision register export includes only the selected project decisions without source content', () => {
  const facts = [fact(), fact({ id: 'task', category: 'task' }), fact({ id: 'other', projectId: 'other' })];
  const before = JSON.stringify(facts);
  const contents = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts, exportedAt: 99 });
  const exported = JSON.parse(contents);

  assert.equal(exported.format, 'threadpack-decision-register');
  assert.equal(exported.version, 1);
  assert.equal(exported.exportedAt, 99);
  assert.deepEqual(exported.scope, { view: 'all', filtered: false });
  assert.equal(exported.decisions.length, 1);
  assert.equal(exported.decisions[0].lifecycle, 'history');
  assert.equal(exported.decisions[0].status, 'superseded');
  assert.deepEqual(exported.decisions[0].statusHistory, [
    { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 },
  ]);
  assert.equal(exported.decisions[0].lifecycleTrust, 'authenticated');
  assert.doesNotMatch(contents, /PRIVATE QUOTE|PRIVATE SESSION|src\/private-release\.ts/);
  assert.match(exported.trustBoundary, /not independently verified/);
  assert.equal(JSON.stringify(facts), before);
});

test('decision register comparison identifies lifecycle-only changes', () => {
  const currentExport = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' },
    facts: [fact({ status: 'needs-review' })], exportedAt: 100 });
  const current = JSON.parse(currentExport);
  const previous = { ...current, decisions: current.decisions.map((decision: { lifecycle: string }) =>
    ({ ...decision, lifecycle: 'history' })) };
  const comparison = compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: current.sourceProjection.projectionVersion,
    currentStateKey: current.sourceProjection.stateKey, currentDecisions: current.decisions,
    exportedText: JSON.stringify(previous),
  });
  assert.equal(comparison.changedDecisionCount, 1);
  assert.equal(comparison.details.changed[0].previousLifecycle, 'history');
  assert.equal(comparison.details.changed[0].lifecycle, 'current');
  assert.equal(comparison.details.changed[0].previousStatus, comparison.details.changed[0].status);
});

test('decision comparison receipt preserves bounded local details and rejects stale projection identity', () => {
  const currentText = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, exportedAt: 200,
    facts: [fact({ statement: 'Keep signed release manifests.' })] });
  const current = JSON.parse(currentText);
  const previous = { ...current, exportedAt: 100, decisions: current.decisions.map((decision: { statement: string }) =>
    ({ ...decision, statement: 'Keep unsigned manifests.' })) };
  const comparison = compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: current.sourceProjection.projectionVersion,
    currentStateKey: current.sourceProjection.stateKey, currentDecisions: current.decisions, exportedText: JSON.stringify(previous),
  });
  const receipt = JSON.parse(buildDecisionRegisterComparisonExport({ projectId: 'project',
    currentProjectionVersion: current.sourceProjection.projectionVersion, currentStateKey: current.sourceProjection.stateKey,
    comparison, exportedAt: 300 }));
  assert.equal(receipt.format, 'threadpack-decision-register-comparison');
  assert.equal(receipt.exportedAt, 300);
  assert.equal(receipt.previousExportedAt, 100);
  assert.equal(receipt.status, 'changed');
  assert.equal(receipt.projectionStatus, 'same');
  assert.equal(receipt.decisionRowsStatus, 'changed');
  assert.deepEqual(receipt.counts, { added: 0, changed: 1, removed: 0 });
  assert.equal(receipt.details.changed[0].previousStatement, 'Keep unsigned manifests.');
  assert.equal(receipt.details.changed[0].statement, 'Keep signed release manifests.');
  assert.match(receipt.comparisonBoundary, /unverified data/);
  assert.doesNotMatch(JSON.stringify(receipt), /evidence|quote|command|token/);
  assert.throws(() => buildDecisionRegisterComparisonExport({ projectId: 'project',
    currentProjectionVersion: current.sourceProjection.projectionVersion, currentStateKey: 'pm1-' + '0'.repeat(32), comparison }));
  assert.throws(() => buildDecisionRegisterComparisonExport({ projectId: 'project',
    currentProjectionVersion: current.sourceProjection.projectionVersion, currentStateKey: comparison.stateKey, comparison, exportedAt: Number.NaN }));
  assert.throws(() => buildDecisionRegisterComparisonExport({ projectId: 'project',
    currentProjectionVersion: current.sourceProjection.projectionVersion, currentStateKey: comparison.stateKey,
    comparison: { ...comparison, decisionRowsStatus: 'same' } }));
});

test('decision register export preserves lineage, ordering and optional expiry without reopening history', () => {
  const exported = JSON.parse(buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, exportedAt: 99, facts: [
    fact({ id: 'prior', supersededBy: 'replacement' }),
    fact({ id: 'replacement', status: 'needs-review', supersedes: 'prior', reconsiders: 'prior', updatedAt: 40, expiresAt: 12345 }),
    fact({ id: 'unlinked', status: 'needs-review', supersededBy: undefined, updatedAt: 50 }),
  ] }));
  assert.deepEqual(exported.decisions.map((decision: { id: string }) => decision.id), ['unlinked', 'replacement', 'prior']);
  const [unlinked, replacement, prior] = exported.decisions;
  assert.equal(prior.supersededBy, 'replacement');
  assert.equal(prior.lifecycle, 'history');
  assert.equal(replacement.reconsiders, 'prior');
  assert.equal(replacement.supersedes, 'prior');
  assert.equal(replacement.lifecycle, 'current');
  assert.equal(replacement.status, 'needs-review');
  assert.equal(replacement.expiresAt, 12345);
  assert.equal('reconsiders' in unlinked, false);
  assert.equal('expiresAt' in unlinked, false);
});

test('decision register comparison matches a same-project snapshot and detects projected changes', () => {
  const previousExport = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [fact()], exportedAt: 99 });
  const previous = JSON.parse(previousExport);
  const currentDecisions = previous.decisions;
  assert.deepEqual(compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: previous.sourceProjection.projectionVersion,
    currentStateKey: previous.sourceProjection.stateKey, currentDecisions, exportedText: previousExport,
  }), { status: 'same', projectionStatus: 'same', decisionRowsStatus: 'same', stateKey: previous.sourceProjection.stateKey,
    previousExportedAt: 99,
    addedDecisionCount: 0, changedDecisionCount: 0, removedDecisionCount: 0,
    details: { added: [], changed: [], removed: [] } });

  const currentExport = buildDecisionRegisterExport({
    project: { id: 'project', name: 'Demo' }, facts: [fact({ statement: 'Require a signed release manifest.' })], exportedAt: 100,
  });
  const current = JSON.parse(currentExport);
  assert.notEqual(current.sourceProjection.stateKey, previous.sourceProjection.stateKey);
  const changedDecision = current.decisions;
  assert.deepEqual(compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: current.sourceProjection.projectionVersion,
    currentStateKey: current.sourceProjection.stateKey, currentDecisions: changedDecision, exportedText: previousExport,
  }), { status: 'changed', projectionStatus: 'changed', decisionRowsStatus: 'changed', stateKey: current.sourceProjection.stateKey,
    previousExportedAt: 99,
    addedDecisionCount: 0, changedDecisionCount: 1, removedDecisionCount: 0,
    details: { added: [], changed: [{ id: 'decision', topic: 'Release policy', previousStatement: 'Keep signed manifests.',
      statement: 'Require a signed release manifest.', previousStatus: 'superseded', status: 'superseded',
      previousLifecycle: 'history', lifecycle: 'history' }], removed: [] } });

  const withNonDecisionChange = buildDecisionRegisterExport({
    project: { id: 'project', name: 'Demo' }, facts: [fact(), fact({ id: 'task-record', category: 'task' })], exportedAt: 100,
  });
  const nonDecisionChanged = JSON.parse(withNonDecisionChange);
  assert.deepEqual(compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: nonDecisionChanged.sourceProjection.projectionVersion,
    currentStateKey: nonDecisionChanged.sourceProjection.stateKey, currentDecisions: previous.decisions, exportedText: previousExport,
  }), { status: 'changed', projectionStatus: 'changed', decisionRowsStatus: 'same', stateKey: nonDecisionChanged.sourceProjection.stateKey,
    previousExportedAt: 99,
    addedDecisionCount: 0, changedDecisionCount: 0, removedDecisionCount: 0,
    details: { added: [], changed: [], removed: [] } });

  const withAdditionalDecision = buildDecisionRegisterExport({
    project: { id: 'project', name: 'Demo' }, facts: [fact(), fact({ id: 'new-decision', topic: 'Rollback owner' })], exportedAt: 101,
  });
  const additional = JSON.parse(withAdditionalDecision);
  assert.deepEqual(compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: additional.sourceProjection.projectionVersion,
    currentStateKey: additional.sourceProjection.stateKey,
    currentDecisions: additional.decisions,
    exportedText: previousExport,
  }), { status: 'changed', projectionStatus: 'changed', decisionRowsStatus: 'changed', stateKey: additional.sourceProjection.stateKey,
    previousExportedAt: 99,
    addedDecisionCount: 1, changedDecisionCount: 0, removedDecisionCount: 0,
    details: { added: [{ id: 'new-decision', topic: 'Rollback owner' }], changed: [], removed: [] } });

  const withoutDecision = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [], exportedAt: 102 });
  const removed = JSON.parse(withoutDecision);
  assert.deepEqual(compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: removed.sourceProjection.projectionVersion,
    currentStateKey: removed.sourceProjection.stateKey, currentDecisions: removed.decisions, exportedText: previousExport,
  }), { status: 'changed', projectionStatus: 'changed', decisionRowsStatus: 'changed', stateKey: removed.sourceProjection.stateKey,
    previousExportedAt: 99,
    addedDecisionCount: 0, changedDecisionCount: 0, removedDecisionCount: 1,
    details: { added: [], changed: [], removed: [{ id: 'decision', topic: 'Release policy' }] } });
});

test('decision register comparison rejects another project and unsupported or malformed inputs', () => {
  const exportedText = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [fact()], exportedAt: 99 });
  const exported = JSON.parse(exportedText);
  const input = {
    projectId: 'project', currentProjectionVersion: exported.sourceProjection.projectionVersion,
    currentStateKey: exported.sourceProjection.stateKey,
    currentDecisions: exported.decisions,
  };
  assert.throws(() => compareDecisionRegisterSnapshot({ ...input, projectId: 'other', exportedText }), /different project/);
  assert.throws(() => compareDecisionRegisterSnapshot({ ...input, exportedText: '{' }), /valid decision register/);
  assert.throws(() => compareDecisionRegisterSnapshot({ ...input, exportedText: JSON.stringify({ ...exported, version: 2 }) }), /supported decision register/);
  assert.throws(() => compareDecisionRegisterSnapshot({ ...input, exportedText: JSON.stringify({ ...exported, exportedAt: 'yesterday' }) }), /unsupported export time/);
  assert.throws(() => compareDecisionRegisterSnapshot({ ...input, exportedText: JSON.stringify({ ...exported, exportedAt: Number.MAX_SAFE_INTEGER }) }), /unsupported export time/);
  const legacyRegister = { ...exported };
  delete legacyRegister.exportedAt;
  const legacyComparison = compareDecisionRegisterSnapshot({ ...input, exportedText: JSON.stringify(legacyRegister) });
  assert.equal('previousExportedAt' in legacyComparison, false);
  assert.throws(() => compareDecisionRegisterSnapshot({
    ...input, exportedText: JSON.stringify({ ...exported, sourceProjection: { projectionVersion: 9, stateKey: 'pm1-' + 'a'.repeat(32) } }),
  }), /unsupported snapshot/);
  assert.throws(() => compareDecisionRegisterSnapshot({ ...input, exportedText: ' '.repeat(MAX_DECISION_REGISTER_BYTES + 1) }), /too large/);
  assert.throws(() => compareDecisionRegisterSnapshot({
    ...input,
    exportedText: JSON.stringify({ ...exported, decisions: [exported.decisions[0], exported.decisions[0]] }),
  }), /duplicate decision/);
});

test('decision register comparison limits local detail samples while preserving full counts', () => {
  const longPreviousText = '👨‍👩‍👧‍👦'.repeat(300);
  const longCurrentText = '👩‍💻'.repeat(300);
  const longPreviousExport = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' },
    facts: [fact({ statement: longPreviousText })], exportedAt: 99 });
  const longCurrentExport = JSON.parse(buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' },
    facts: [fact({ statement: longCurrentText, status: 'needs-review' })], exportedAt: 100 }));
  const longDetail = compareDecisionRegisterSnapshot({ projectId: 'project',
    currentProjectionVersion: longCurrentExport.sourceProjection.projectionVersion,
    currentStateKey: longCurrentExport.sourceProjection.stateKey, currentDecisions: longCurrentExport.decisions,
    exportedText: longPreviousExport }).details.changed[0];
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  assert.equal(Array.from(segmenter.segment(longDetail.previousStatement)).length, 240);
  assert.equal(Array.from(segmenter.segment(longDetail.statement)).length, 240);
  assert.ok(longDetail.previousStatement.endsWith('👨‍👩‍👧‍👦…'));
  assert.equal(longDetail.previousStatus, 'superseded');
  assert.equal(longDetail.status, 'needs-review');

  const previousExport = buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, facts: [], exportedAt: 99 });
  const currentExport = buildDecisionRegisterExport({
    project: { id: 'project', name: 'Demo' },
    facts: Array.from({ length: 25 }, (_, index) => fact({
      id: `decision-${index}`, key: `project\0decision-${index}`, normalizedTopic: `decision-${index}`,
      topic: `Decision ${index}`, status: 'needs-review',
    })),
    exportedAt: 100,
  });
  const current = JSON.parse(currentExport);
  const comparison = compareDecisionRegisterSnapshot({
    projectId: 'project', currentProjectionVersion: current.sourceProjection.projectionVersion,
    currentStateKey: current.sourceProjection.stateKey, currentDecisions: current.decisions, exportedText: previousExport,
  });
  assert.equal(comparison.addedDecisionCount, 25);
  assert.equal(comparison.details.added.length, 20);
  const receipt = JSON.parse(buildDecisionRegisterComparisonExport({
    projectId: 'project', currentProjectionVersion: current.sourceProjection.projectionVersion,
    currentStateKey: current.sourceProjection.stateKey, comparison, exportedAt: 101,
  }));
  assert.deepEqual(receipt.omittedDetailCounts, { added: 5, changed: 0, removed: 0 });
});

test('decision register uses current projection expiry and does not promote legacy AI confirmations', () => {
  const exported = JSON.parse(buildDecisionRegisterExport({ project: { id: 'project', name: 'Demo' }, exportedAt: 100, facts: [
    fact({ id: 'due', status: 'confirmed', expiresAt: 100 }),
    fact({ id: 'ai', origin: 'ai', status: 'confirmed', confirmationTrust: 'legacy-unverified' }),
  ] }));
  const due = exported.decisions.find((decision: { id: string }) => decision.id === 'due');
  const ai = exported.decisions.find((decision: { id: string }) => decision.id === 'ai');
  assert.equal(due.status, 'expired');
  assert.equal(due.lifecycle, 'history');
  assert.equal(ai.status, 'needs-review');
  assert.equal(ai.storedStatus, 'confirmed');
  assert.deepEqual(ai.projectionWarnings, ['ai-origin-claimed-confirmed']);
});

test('decision register with no decisions exports an explicit empty register', () => {
  const exported = JSON.parse(buildDecisionRegisterExport({
    project: { id: 'project', name: 'Demo' }, facts: [fact({ category: 'task' })], exportedAt: 99,
  }));
  assert.deepEqual(exported.decisions, []);
  assert.deepEqual(exported.project, { id: 'project', name: 'Demo' });
});

test('decision register identifies its source projection without claiming authentication', () => {
  const first = fact({ id: 'decision-a' });
  const second = fact({ id: 'decision-b', topic: 'Recovery', statement: 'Keep a verified restore point.' });
  const project = { id: 'project', name: 'Demo' };
  const exported = JSON.parse(buildDecisionRegisterExport({ project, facts: [first, second], exportedAt: 99 }));
  const reordered = JSON.parse(buildDecisionRegisterExport({ project, facts: [second, first], exportedAt: 99 }));
  const changed = JSON.parse(buildDecisionRegisterExport({
    project, facts: [{ ...first, statement: 'Use a new verified release path.' }, second], exportedAt: 99,
  }));

  assert.equal(exported.sourceProjection.projectionVersion, 1);
  assert.match(exported.sourceProjection.stateKey, /^pm1-[a-f0-9]{32}$/);
  assert.deepEqual(reordered.sourceProjection, exported.sourceProjection);
  assert.notEqual(changed.sourceProjection.stateKey, exported.sourceProjection.stateKey);
  assert.match(exported.trustBoundary, /comparison label, not a signature or provenance proof/);
});
