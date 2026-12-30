import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertHandoffProjectContextMatches, handoffProjectContextStateKey, MAX_HANDOFF_DRAFT_BYTES, parseHandoffDraft, serializeHandoffDraft, sha256Fingerprint } from '../src/handoff-draft';

const draft = {
  format: 'threadpack-handoff-draft' as const,
  version: 1 as const,
  source: { format: 'Messages JSON export', fingerprint: 'a'.repeat(64), messageCount: 2 },
  notes: { goal: 'Keep this note as entered', decisions: '', constraints: '', nextSteps: '' },
  pinnedMessages: [{ number: 2, fingerprint: 'b'.repeat(64) }],
  recentCount: 8,
  recentMode: 'source' as const,
  maxCharacters: 12000 as const,
};

test('handoff drafts round-trip only versioned settings and validate pinned message numbers', () => {
  const text = serializeHandoffDraft(draft);
  assert.deepEqual(parseHandoffDraft(text), draft);
  assert.ok(!text.includes('provider-message-id'));
  assert.ok(!text.includes('message body'));
});

test('handoff drafts optionally bind to a local project and retain legacy v1 compatibility', () => {
  assert.equal(parseHandoffDraft(JSON.stringify(draft)).projectContext, undefined);
  const expectedKey = 'pm1-' + 'c'.repeat(32);
  const bound = { ...draft, projectContext: { projectId: 'project-17', contextStateKey: expectedKey } };
  assert.deepEqual(parseHandoffDraft(serializeHandoffDraft(bound)), bound);
  for (const projectContext of [
    { projectId: '', contextStateKey: expectedKey },
    { projectId: 'project-17', contextStateKey: 'not-a-state-key' },
    { projectId: 'project-17', contextStateKey: expectedKey, extra: true },
  ]) assert.throws(() => parseHandoffDraft(JSON.stringify({ ...draft, projectContext })));
});

test('handoff drafts persist task coordination as a boolean without task snapshots', () => {
  const projectContext = { projectId: 'project-17', contextStateKey: 'pm1-' + 'c'.repeat(32) };
  for (const includeTaskCoordination of [false, true]) {
    const expected = { ...draft, projectContext, includeTaskCoordination };
    const text = serializeHandoffDraft(expected);
    const restored = parseHandoffDraft(text) as typeof expected;
    assert.deepEqual(restored, expected);
    assert.equal(typeof restored.includeTaskCoordination, 'boolean');
    assert.equal(Object.hasOwn(restored, 'taskCoordination'), false);
    assert.equal(Object.hasOwn(restored, 'taskResults'), false);
  }
});

test('handoff drafts reject malformed task coordination settings and task snapshots', () => {
  for (const includeTaskCoordination of [null, 1, 'true']) {
    assert.throws(() => parseHandoffDraft(JSON.stringify({ ...draft, includeTaskCoordination })));
  }
  assert.throws(() => parseHandoffDraft(JSON.stringify({ ...draft, includeTaskCoordination: false })));
  assert.throws(() => parseHandoffDraft(JSON.stringify({
    ...draft, includeTaskCoordination: true, taskResults: [{ statement: 'TASK_RESULT_PRIVATE_SENTINEL' }],
  })));
});

test('handoff project binding requires the same local project and combined context key', () => {
  const expected = { projectId: 'project-17', contextStateKey: 'pm1-' + 'c'.repeat(32) };
  assert.doesNotThrow(() => assertHandoffProjectContextMatches(expected, expected));
  assert.throws(() => assertHandoffProjectContextMatches(expected, null), { message: 'draft-project-missing' });
  assert.throws(() => assertHandoffProjectContextMatches(expected, {
    projectId: 'project-18', contextStateKey: expected.contextStateKey,
  }), { message: 'draft-project-missing' });
  assert.throws(() => assertHandoffProjectContextMatches(expected, {
    projectId: expected.projectId, contextStateKey: 'pm1-' + 'd'.repeat(32),
  }), { message: 'draft-project-state-mismatch' });
});

test('handoff context state key covers memory, project metadata, saved sessions and task coordination', async () => {
  const state = { projectionStateKey: 'memory-v1', projectStateKey: 'project-v1', sessionStateKey: 'sessions-v1', taskCoordinationStateKey: 'tasks-v1' };
  const key = await handoffProjectContextStateKey(state);
  assert.match(key, /^pm1-[a-f0-9]{32}$/);
  assert.equal(await handoffProjectContextStateKey(state), key);
  assert.notEqual(await handoffProjectContextStateKey({ ...state, projectStateKey: 'project-v2' }), key);
  assert.notEqual(await handoffProjectContextStateKey({ ...state, sessionStateKey: 'sessions-v2' }), key);
  assert.notEqual(await handoffProjectContextStateKey({ ...state, projectionStateKey: 'memory-v2' }), key);
  assert.notEqual(await handoffProjectContextStateKey({ ...state, taskCoordinationStateKey: 'tasks-v2' }), key);
  const legacyKey = await sha256Fingerprint(JSON.stringify([
    'threadpack-handoff-project-context-v1', state.projectionStateKey, state.projectStateKey, state.sessionStateKey,
  ]));
  assert.equal(await handoffProjectContextStateKey({ ...state, taskCoordinationStateKey: undefined }),
    'pm1-' + legacyKey.slice(0, 32));
});

test('handoff drafts reject malformed structure, unsupported keys, duplicate pins and out-of-range numbers', () => {
  const cases = [
    '{ malformed',
    JSON.stringify({ ...draft, version: 2 }),
    JSON.stringify({ ...draft, extra: 'unexpected' }),
    JSON.stringify({ ...draft, pinnedMessages: [{ number: 0, fingerprint: 'b'.repeat(64) }] }),
    JSON.stringify({ ...draft, pinnedMessages: [{ number: 3, fingerprint: 'b'.repeat(64) }] }),
    JSON.stringify({ ...draft, pinnedMessages: [{ number: 1, fingerprint: 'b'.repeat(64) }, { number: 1, fingerprint: 'c'.repeat(64) }] }),
  ];
  for (const text of cases) assert.throws(() => parseHandoffDraft(text));
});

test('handoff draft size limit is enforced on UTF-8 bytes for import and export', () => {
  assert.throws(() => parseHandoffDraft(' '.repeat(MAX_HANDOFF_DRAFT_BYTES + 1)));
  const oversized = { ...draft, notes: { ...draft.notes, goal: '文'.repeat(MAX_HANDOFF_DRAFT_BYTES) } };
  assert.throws(() => serializeHandoffDraft(oversized as typeof draft));
});

test('SHA-256 fingerprints are stable without exposing the input', async () => {
  const value = 'synthetic private message body';
  const first = await sha256Fingerprint(value);
  assert.equal(first, await sha256Fingerprint(value));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.ok(!first.includes(value));
  assert.notEqual(first, await sha256Fingerprint(`${value}!`));
});
