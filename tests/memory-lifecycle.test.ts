import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canReviewMemoryStatusTransition, currentProjectMemorySimilarityDecision, effectiveMemoryStatus, findExpiringMemoryFacts, findPotentialDuplicateMemoryClaims, isTerminalMemoryStatus, memoryFactExpiresAtCommit, normalizeMemoryClaimText, sameMemoryClaimText } from '../src/projects/memory-lifecycle';

test('terminal memory statuses cannot re-enter the active lifecycle', () => {
  for (const terminal of ['rejected', 'superseded', 'expired', 'revoked'] as const) {
    assert.equal(isTerminalMemoryStatus(terminal), true);
    assert.equal(canReviewMemoryStatusTransition(terminal, 'confirmed'), false);
    assert.equal(canReviewMemoryStatusTransition(terminal, 'needs-review'), false);
    assert.equal(canReviewMemoryStatusTransition(terminal, terminal), false);
  }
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

test('confirmation commit rejects an expiry at or before its atomic commit time', () => {
  const deadline = 1_800_000_000_000;
  assert.equal(memoryFactExpiresAtCommit(deadline, deadline - 1), false);
  assert.equal(memoryFactExpiresAtCommit(deadline, deadline), true);
  assert.equal(memoryFactExpiresAtCommit(deadline, deadline + 1), true);
  assert.equal(memoryFactExpiresAtCommit(undefined, deadline), false);
});

test('upcoming expiry reminders use local calendar days and omit terminal or already-expired facts', () => {
  const now = new Date(2026, 11, 17, 23, 30).getTime();
  const facts = [
    { id: 'soon-late', topic: 'Later', status: 'confirmed' as const, expiresAt: new Date(2026, 11, 23, 23, 59, 59, 999).getTime() },
    { id: 'soon-first', topic: 'Today', status: 'needs-review' as const, expiresAt: new Date(2026, 11, 17, 23, 59, 59, 999).getTime() },
    { id: 'outside-window', topic: 'Next week', status: 'confirmed' as const, expiresAt: new Date(2026, 11, 24, 0, 0, 0, 0).getTime() },
    { id: 'expired', topic: 'Already expired', status: 'confirmed' as const, expiresAt: now },
    { id: 'terminal', topic: 'Rejected', status: 'rejected' as const, expiresAt: new Date(2026, 11, 18, 23, 59, 59, 999).getTime() },
    { id: 'no-expiry', topic: 'Permanent', status: 'confirmed' as const },
  ];
  assert.deepEqual(findExpiringMemoryFacts(facts, now).map(fact => fact.id), ['soon-first', 'soon-late']);
});

test('upcoming expiry reminders keep local calendar boundaries across timezone offsets', () => {
  const transitions = [
    { id: 'spring-forward', now: new Date(2026, 2, 7, 23, 30), dateStart: new Date(2026, 2, 8, 0, 0),
      nextDateStart: new Date(2026, 2, 9, 0, 0) },
    { id: 'fall-back', now: new Date(2026, 9, 31, 23, 30), dateStart: new Date(2026, 10, 1, 0, 0),
      nextDateStart: new Date(2026, 10, 2, 0, 0) },
  ];

  for (const transition of transitions) {
    const localDayHours = (transition.nextDateStart.getTime() - transition.dateStart.getTime()) / 3_600_000;
    assert.ok([23, 24, 25].includes(localDayHours), transition.id);
    const facts = [
      { id: `${transition.id}-last-millisecond`, topic: 'Transition', status: 'needs-review' as const,
        expiresAt: transition.nextDateStart.getTime() - 1 },
      { id: `${transition.id}-exclusive-boundary`, topic: 'Boundary', status: 'confirmed' as const,
        expiresAt: transition.nextDateStart.getTime() },
    ];
    assert.deepEqual(findExpiringMemoryFacts(facts, transition.now.getTime(), 2).map(fact => fact.id),
      [`${transition.id}-last-millisecond`], transition.id);
  }
});

test('claim normalization catches Unicode width and whitespace duplicates', () => {
  assert.equal(normalizeMemoryClaimText('  Ｕse   HTTPS  '), 'use https');
  assert.equal(sameMemoryClaimText('Use HTTPS', '  use   https '), true);
  assert.equal(sameMemoryClaimText('Use HTTPS', 'Use HTTP'), false);
});

test('claim normalization ignores equivalent sentence-ending punctuation', () => {
  for (const variant of ['Use HTTPS.', 'Use HTTPS!', 'Use HTTPS?', 'Use HTTPS。', 'Use HTTPS？', 'Use HTTPS…']) {
    assert.equal(sameMemoryClaimText('Use HTTPS', variant), true, variant);
  }
  assert.equal(sameMemoryClaimText('Do not use HTTP.', 'Use HTTP.'), false);
});

test('current comparison requires mirrored decision rationale to match', () => {
  const first = { id: 'first', revision: 2, category: 'decision' as const, similarityDecisions: [{
    otherFactId: 'second', factRevision: 2, otherFactRevision: 3, decision: 'distinct' as const,
    decisionNote: 'The evidence describes separate rollout gates.', recordedAt: 10, trustStatus: 'unverified' as const,
  }] };
  const second = { id: 'second', revision: 3, category: 'decision' as const, similarityDecisions: [{
    otherFactId: 'first', factRevision: 3, otherFactRevision: 2, decision: 'distinct' as const,
    decisionNote: 'The evidence describes separate rollout gates.', recordedAt: 10, trustStatus: 'unverified' as const,
  }] };
  assert.equal(currentProjectMemorySimilarityDecision(first, second)?.decisionNote, 'The evidence describes separate rollout gates.');
  second.similarityDecisions[0]!.decisionNote = 'Tampered rationale';
  assert.equal(currentProjectMemorySimilarityDecision(first, second), undefined);
});

test('potential duplicate hints surface strong cross-topic wording overlap without classifying claims', () => {
  const facts = [
    { id: 'prior', category: 'constraint', topic: 'Release transport', statement: 'The release transport must use HTTPS only.', status: 'rejected' },
    { id: 'exact', category: 'constraint', topic: 'Exact', statement: 'Only HTTPS must be used for release transport.', status: 'confirmed' },
    { id: 'unrelated', category: 'constraint', topic: 'Retention', statement: 'Keep backups for thirty days.', status: 'confirmed' },
    { id: 'other-category', category: 'decision', topic: 'Release transport', statement: 'The release transport must use HTTPS only.', status: 'confirmed' },
  ] as const;
  const matches = findPotentialDuplicateMemoryClaims('Only HTTPS must be used for release transport.', 'constraint', 'unclear', facts);
  assert.deepEqual(matches.map(match => match.fact.id), ['prior']);
  assert.equal(matches[0]!.overlap, 1);
});

test('potential duplicate hints match task progress only within the same task state', () => {
  const facts = [
    { id: 'blocked', category: 'task', topic: 'Release checks', statement: 'Run release transport checks before shipping every version.', status: 'needs-review', taskState: 'blocked' },
    { id: 'active', category: 'task', topic: 'Release checks', statement: 'Run release transport checks before shipping every version.', status: 'needs-review', taskState: 'in-progress' },
  ] as const;
  const matches = findPotentialDuplicateMemoryClaims('Before shipping each version, run release transport checks.', 'task', 'blocked', facts);
  assert.deepEqual(matches.map(match => match.fact.id), ['blocked']);
});

test('potential duplicate hints include low-overlap same-topic paraphrases but not unrelated claims', () => {
  const facts = [
    { id: 'paraphrase', category: 'constraint', topic: 'Session retention', statement: 'The session stays available through client shutdown.', status: 'confirmed' },
    { id: 'unrelated', category: 'constraint', topic: 'Session retention', statement: 'Delete cached responses every week.', status: 'confirmed' },
  ] as const;
  const matches = findPotentialDuplicateMemoryClaims('A session returns after reboot.', 'constraint', 'unclear', facts, 'Session retention');
  assert.deepEqual(matches.map(match => match.fact.id), ['paraphrase']);
  assert.ok(matches[0]!.overlap < 0.32);
});

test('potential duplicate hints normalize topic word forms for manual paraphrase review', () => {
  const facts = [
    { id: 'topic-paraphrase', category: 'constraint', topic: 'Retaining browser sessions', statement: 'Browser sessions persist after the application closes.', status: 'confirmed' },
    { id: 'unrelated-topic', category: 'constraint', topic: 'Release signing', statement: 'The application must use a release certificate.', status: 'confirmed' },
  ] as const;
  const matches = findPotentialDuplicateMemoryClaims('Sessions survive quitting the application.', 'constraint', 'unclear', facts, 'Session retention');
  assert.deepEqual(matches.map(match => match.fact.id), ['topic-paraphrase']);
});

test('potential duplicate hints retain shared plural and gerund topic terms', () => {
  const facts = [
    { id: 'plural-gerund-topic', category: 'constraint', topic: 'Browser warnings', statement: 'Show a browser warning before profile data can be shared.', status: 'confirmed' },
  ] as const;
  const matches = findPotentialDuplicateMemoryClaims('Show warnings before sharing browser profiles.', 'constraint', 'unclear', facts, 'Browser warning');
  assert.deepEqual(matches.map(match => match.fact.id), ['plural-gerund-topic']);
});
