import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canReviewMemoryStatusTransition, effectiveMemoryStatus, isTerminalMemoryStatus, memoryReconsiderationTarget,
  assertUserMemoryFactCanMergeInPlace, findReconsiderationReviewDrafts, findSameUserMemoryFact,
  EXISTING_USER_FACT_CHANGE_REQUIRED, mergeUniqueMemoryEvidence, normalizeMemoryClaimText, sameMemoryClaim, sameMemoryClaimText } from '../src/projects/memory-lifecycle';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

function memoryFact(id: string, overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: `project\0${id}`, id, projectId: 'project', normalizedTopic: 'retention', category: 'decision',
    topic: 'Retention', statement: `Statement for ${id}.`, origin: 'user', status: 'needs-review', evidence: [],
    conflictsWith: [], createdAt: 1, updatedAt: 1, ...overrides,
  };
}

test('in-place edits preserve the explicit reconsideration link while new drafts do not inherit it', () => {
  const facts = [{ id: 'rejected', reconsiders: undefined }, { id: 'candidate', reconsiders: 'rejected' }];
  assert.equal(memoryReconsiderationTarget(facts, undefined, 'candidate'), 'rejected');
  assert.equal(memoryReconsiderationTarget(facts, 'rejected'), 'rejected');
  assert.equal(memoryReconsiderationTarget(facts, undefined, 'unrelated'), undefined);
  assert.equal(memoryReconsiderationTarget(facts), undefined);
});

test('terminal memory statuses cannot re-enter the active lifecycle', () => {
  for (const terminal of ['rejected', 'superseded', 'expired', 'revoked'] as const) {
    assert.equal(isTerminalMemoryStatus(terminal), true);
    assert.equal(canReviewMemoryStatusTransition(terminal, 'confirmed'), false);
    assert.equal(canReviewMemoryStatusTransition(terminal, 'needs-review'), false);
    assert.equal(canReviewMemoryStatusTransition(terminal, terminal), false);
  }
});

test('reconsideration resumes only matching user review drafts for a terminal source', () => {
  const source = memoryFact('rejected-source', { status: 'rejected' });
  const draft = memoryFact('linked-review-draft', { reconsiders: source.id });
  const ineligible = [
    memoryFact('other-project', { projectId: 'other-project', key: 'other-project\0other-project', reconsiders: source.id }),
    memoryFact('client-claim', { origin: 'ai', reconsiders: source.id }),
    memoryFact('terminal-draft', { status: 'rejected', reconsiders: source.id }),
    memoryFact('confirmed-draft', { status: 'confirmed', reconsiders: source.id }),
    memoryFact('authenticated-draft', { confirmationEventId: 'confirmation-1', reconsiders: source.id }),
  ];
  const originalRecords = structuredClone([source, draft, ...ineligible]);

  const matches = findReconsiderationReviewDrafts([source, draft, ...ineligible], source);
  assert.equal(matches.length, 1);
  assert.strictEqual(matches[0], draft);
  assert.equal(matches[0].id, 'linked-review-draft');
  assert.deepEqual([source, draft, ...ineligible], originalRecords);
  assert.deepEqual(findReconsiderationReviewDrafts([source, draft], draft), []);
});

test('exact duplicate submissions can merge only into an unauthenticated review fact', () => {
  const draft = memoryFact('review-draft', { statement: 'Keep releases signed.' });
  const candidate = memoryFact('new-candidate', { statement: '  Keep   releases signed. ' });
  assert.strictEqual(findSameUserMemoryFact([draft], candidate), draft);
  assert.doesNotThrow(() => assertUserMemoryFactCanMergeInPlace(draft));

  const confirmed = memoryFact('confirmed', { statement: candidate.statement, status: 'confirmed', confirmationEventId: 'event-1',
    confirmationProjectId: 'project', confirmationVersion: 1, confirmationTrust: 'authenticated' });
  assert.strictEqual(findSameUserMemoryFact([confirmed], candidate), confirmed);
  assert.throws(() => assertUserMemoryFactCanMergeInPlace(confirmed), { message: EXISTING_USER_FACT_CHANGE_REQUIRED });
  assert.equal(findSameUserMemoryFact([confirmed], { ...candidate, projectId: 'other-project' }), undefined);
});

test('review transitions permit only explicit user review actions', () => {
  assert.equal(canReviewMemoryStatusTransition('proposed', 'confirmed'), true);
  assert.equal(canReviewMemoryStatusTransition('proposed', 'rejected'), true);
  assert.equal(canReviewMemoryStatusTransition('needs-review', 'revoked'), false);
  assert.equal(canReviewMemoryStatusTransition('confirmed', 'revoked'), true);
  assert.equal(canReviewMemoryStatusTransition('confirmed', 'expired'), false);
});

test('expiry projection preserves explicit terminal history and expires active records at the boundary', () => {
  const now = 1_800_000_000_000;
  assert.equal(effectiveMemoryStatus('confirmed', now + 1, now), 'confirmed');
  assert.equal(effectiveMemoryStatus('needs-review', now, now), 'expired');
  assert.equal(effectiveMemoryStatus('rejected', now - 1, now), 'rejected');
  assert.equal(effectiveMemoryStatus('expired', undefined, now), 'expired');
});

test('claim normalization catches Unicode width and whitespace duplicates', () => {
  assert.equal(normalizeMemoryClaimText('  Ｕse   HTTPS  '), 'use https');
  assert.equal(sameMemoryClaimText('Use HTTPS', '  use   https '), true);
  assert.equal(sameMemoryClaimText('Use HTTPS', 'Use HTTP'), false);
});

test('cross-origin claims ignore formatting but preserve conflicting task states', () => {
  const user = memoryFact('user', { category: 'task', statement: 'Use HTTPS' });
  const ai = memoryFact('ai', { origin: 'ai', category: 'task', statement: 'Ｕse  HTTPS', taskState: 'unclear' });
  assert.equal(sameMemoryClaim(user, ai), true);
  assert.equal(sameMemoryClaim({ ...user, taskState: 'blocked' }, { ...ai, taskState: 'done' }), false);
  assert.equal(sameMemoryClaim(user, { ...ai, statement: 'Use HTTP' }), false);
});

test('evidence merge removes duplicates from both stored and incoming entries', () => {
  const old = { id: 'old', kind: 'repository' as const, reference: 'src/app.ts', quote: 'safe', commit: 'abc', recordedAt: 1, verification: 'user-recorded' as const };
  const repeated = { ...old, id: 'incoming-repeat' };
  const fresh = { id: 'fresh', kind: 'repository' as const, reference: 'README.md', quote: 'guide', recordedAt: 2, verification: 'user-recorded' as const };
  assert.deepEqual(mergeUniqueMemoryEvidence([old], [repeated, fresh, { ...fresh, id: 'fresh-repeat' }]), [fresh]);
  assert.deepEqual(mergeUniqueMemoryEvidence([], [old, repeated, fresh, { ...fresh, id: 'fresh-repeat' }]), [old, fresh]);
});


test('evidence merge preserves distinct excerpts and ranges within a single message', () => {
  const first = { id: 'first', kind: 'conversation' as const, reference: 'Session v1', quote: 'Use TLS',
    sessionId: 'session', version: 1, messageId: 'message', messageFingerprint: 'a'.repeat(64),
    quoteByteRange: { start: 0, end: 7 }, recordedAt: 1, verification: 'source-matched' as const };
  const duplicate = { ...first, id: 'duplicate' };
  const otherExcerpt = { ...first, id: 'other-excerpt', quote: 'Rotate keys', quoteByteRange: { start: 9, end: 20 } };
  const otherRange = { ...first, id: 'other-range', quoteByteRange: { start: 22, end: 29 } };
  assert.deepEqual(mergeUniqueMemoryEvidence([first], [duplicate, otherExcerpt, otherRange]), [otherExcerpt, otherRange]);
});
