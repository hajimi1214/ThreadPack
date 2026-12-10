import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { loadEvidenceSource, uniqueExactQuoteRange } from '../src/projects/evidence-source-view';
import type { EvidenceSessionReader } from '../src/projects/evidence-source-view';
import type { MemoryEvidence } from '../src/projects/memory-types';
import type { ProjectSessionContent } from '../src/projects/store';

const digest = (content: string) => createHash('sha256').update(content, 'utf8').digest('hex');
const message = { id: 'message-original', role: 'assistant', timestamp: '2026-12-07T01:00:00Z',
  content: 'Before the quote. <script>untrusted()</script> After the quote. 中文 😀' };
const content = JSON.stringify(message) + '\n';

function evidence(overrides: Partial<MemoryEvidence> = {}): MemoryEvidence {
  return { id: 'evidence-a', kind: 'conversation', reference: 'Saved conversation', quote: 'Before the quote.',
    projectId: 'project-a', sessionId: 'session-a', version: 2, messageId: message.id, revisionFingerprint: digest(content),
    recordedAt: 1, verification: 'source-matched', ...overrides };
}

function saved(overrides: Partial<ProjectSessionContent> = {}): ProjectSessionContent {
  return { summary: { key: 'project-a\0session-a', projectId: 'project-a', id: 'session-a', sessionKey: 'source-a',
    title: 'Current title', sourceName: 'current.jsonl', platform: 'generic', format: 'jsonl', messageCount: 1,
    fingerprint: digest('newer version'), currentVersion: 7, createdAt: 1, updatedAt: 7 },
  version: 2, sourceName: 'historical.jsonl', content, ...overrides };
}

test('source viewer reads only the exact cited historical version and preserves plain source text', async () => {
  const calls: Parameters<EvidenceSessionReader>[] = [];
  const source = await loadEvidenceSource('project-a', evidence(), async (...args) => { calls.push(args); return saved(); });
  assert.deepEqual(calls, [['project-a', 'session-a', 2]]);
  assert.deepEqual(source, { sessionId: 'session-a', version: 2, sourceName: 'historical.jsonl', messageId: message.id,
    role: message.role, timestamp: message.timestamp, content: message.content,
    quoteRange: { start: message.content.indexOf('Before the quote.'), end: message.content.indexOf('Before the quote.') + 'Before the quote.'.length },
    revisionFingerprintMatched: true });
});

test('source excerpt is highlighted only for one exact match and uses JavaScript string offsets', () => {
  const content = '😀 quote here';
  assert.deepEqual(uniqueExactQuoteRange(content, 'quote'), { start: 3, end: 8 });
  assert.equal(uniqueExactQuoteRange('repeat quote then quote', 'quote'), undefined);
  assert.equal(uniqueExactQuoteRange('aaa', 'aa'), undefined);
  assert.equal(uniqueExactQuoteRange('different text', 'quote'), undefined);
});

test('restored citation uses its current local project rather than the original source project', async () => {
  const calls: Parameters<EvidenceSessionReader>[] = [];
  const source = await loadEvidenceSource('project-a', evidence({ sourceProjectId: 'original-project' }), async (...args) => {
    calls.push(args); return saved();
  });
  assert.equal(source.content, message.content);
  assert.deepEqual(calls, [['project-a', 'session-a', 2]]);
});

test('malformed, non-conversation and cross-project references fail before any read', async () => {
  let calls = 0;
  const reader: EvidenceSessionReader = async () => { ++calls; return saved(); };
  const invalid: Partial<MemoryEvidence>[] = [
    { kind: 'repository' }, { sessionId: undefined }, { sessionId: '  ' }, { messageId: undefined }, { messageId: '' },
    { version: undefined }, { version: 0 }, { version: 1.5 }, { version: Number.MAX_SAFE_INTEGER + 1 },
    { projectId: 'project-other' }, { projectId: '' },
  ];
  for (const input of invalid) await assert.rejects(loadEvidenceSource('project-a', evidence(input), reader), /unavailable/);
  await assert.rejects(loadEvidenceSource('', evidence(), reader), /unavailable/);
  assert.equal(calls, 0);
});

test('returned project, session or version mismatch fails closed without trying another revision', async () => {
  const original = saved();
  const invalid = [saved({ summary: { ...original.summary, projectId: 'project-other' } }),
    saved({ summary: { ...original.summary, id: 'session-other' } }), saved({ version: 7 })];
  for (const result of invalid) {
    let calls = 0;
    await assert.rejects(loadEvidenceSource('project-a', evidence(), async () => { ++calls; return result; }), /unavailable/);
    assert.equal(calls, 1);
  }
});

test('citation fingerprint rejects a rewritten revision even if its database fingerprint was also replaced', async () => {
  const rewrittenContent = JSON.stringify({ ...message, content: 'Changed source text.' }) + '\n';
  const rewritten = saved({ content: rewrittenContent,
    summary: { ...saved().summary, fingerprint: digest(rewrittenContent) } });
  await assert.rejects(loadEvidenceSource('project-a', evidence(), async () => rewritten), /unavailable/);
  await assert.rejects(loadEvidenceSource('project-a', evidence({ revisionFingerprint: '' }), async () => saved()), /unavailable/);
});

test('legacy citation without a retained revision fingerprint remains explicitly unbound', async () => {
  const result = await loadEvidenceSource('project-a', evidence({ projectId: undefined, revisionFingerprint: undefined }), async () => saved());
  assert.equal(result.revisionFingerprintMatched, false);
  assert.equal(result.content, message.content);
});

test('missing messages, duplicate IDs and malformed revision records are unavailable', async () => {
  const invalid = [JSON.stringify({ ...message, id: 'different-message' }) + '\n', content + content,
    '{not valid JSON}\n', JSON.stringify({ ...message, role: 'unknown' }) + '\n'];
  for (const value of invalid) {
    await assert.rejects(loadEvidenceSource('project-a', evidence({ revisionFingerprint: digest(value) }),
      async () => saved({ content: value })), /unavailable/);
  }
});

test('wrapped session messages use the existing strict message index', async () => {
  const wrapped = JSON.stringify({ type: 'threadpack_session', title: 'Saved source' }) + '\n'
    + JSON.stringify({ type: 'threadpack_message', message }) + '\n';
  const result = await loadEvidenceSource('project-a', evidence({ revisionFingerprint: digest(wrapped) }),
    async () => saved({ content: wrapped }));
  assert.equal(result.content, message.content);
});

test('deleted or corrupt saved revisions expose a fixed error without fallback or raw read diagnostics', async () => {
  let calls = 0;
  await assert.rejects(loadEvidenceSource('project-a', evidence(), async () => {
    ++calls; throw new Error('Private path and database detail must remain internal.');
  }), { message: 'The saved evidence source is unavailable.' });
  assert.equal(calls, 1);
});
