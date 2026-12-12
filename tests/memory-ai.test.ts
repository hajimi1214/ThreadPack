import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awaitWithAbort, findMissingSelectedSessionIds, saveAISuggestionBatch } from '../src/projects/memory-ai';
import { REJECTED_TOPIC_RECONSIDERATION_REQUIRED } from '../src/projects/memory-lifecycle';
import type { ProjectSessionChoicePage } from '../src/projects/store';

const choice = (id: string) => ({ id, title: id, currentVersion: 1, updatedAt: 1 });
const suggestion = (topic: string) => ({ category: 'decision' as const, topic, statement: `Statement ${topic}`,
  evidence: [{ sessionId: 'session', version: 1, messageId: 'message', quote: 'evidence' }] });

test('AI suggestion batches skip only rejected topics, stop on other failures, and cancel before more writes', async () => {
  const proposals = [suggestion('rejected'), suggestion('accepted'), suggestion('blocked'), suggestion('never')];
  const saved: string[] = [];
  const rejectedResult = await saveAISuggestionBatch(proposals.slice(0, 2), async proposal => {
    if (proposal.topic === 'rejected') throw new Error(REJECTED_TOPIC_RECONSIDERATION_REQUIRED);
    saved.push(proposal.topic);
  }, () => true);
  assert.deepEqual(rejectedResult, { savedCount: 1, skippedRejectedCount: 1, cancelled: false, failed: false });
  assert.deepEqual(saved, ['accepted']);

  const failure = new Error('storage unavailable');
  const failedResult = await saveAISuggestionBatch(proposals, async proposal => {
    if (proposal.topic === 'rejected') throw new Error(REJECTED_TOPIC_RECONSIDERATION_REQUIRED);
    if (proposal.topic === 'blocked') throw failure;
  }, () => true);
  assert.deepEqual(failedResult, { savedCount: 1, skippedRejectedCount: 1, cancelled: false, failed: true, failure });

  let current = true;
  const attempted: string[] = [];
  const cancelledResult = await saveAISuggestionBatch(proposals, async proposal => {
    attempted.push(proposal.topic);
    if (proposal.topic === 'accepted') current = false;
  }, () => current);
  assert.deepEqual(cancelledResult, { savedCount: 2, skippedRejectedCount: 0, cancelled: true, failed: false });
  assert.deepEqual(attempted, ['rejected', 'accepted']);
});

test('only a successful choice page can identify missing selections and preserves their order', () => {
  const page: ProjectSessionChoicePage = {
    choices: [choice('visible')], selected: [choice('selected-off-page')], total: 1, page: 0, pageCount: 1,
  };

  assert.deepEqual(findMissingSelectedSessionIds(['removed-a', 'visible', 'removed-b', 'selected-off-page'], page),
    ['removed-a', 'removed-b']);
  assert.deepEqual(findMissingSelectedSessionIds(['removed-a', 'removed-b']), []);
});

test('aborting a pending local read rejects immediately and handles its later rejection', async () => {
  const controller = new AbortController();
  let rejectRead!: (reason: Error) => void;
  const pendingRead = new Promise<never>((_resolve, reject) => { rejectRead = reject; });
  const localWait = awaitWithAbort(pendingRead, controller.signal);

  controller.abort();
  await assert.rejects(localWait, { name: 'AbortError' });

  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    rejectRead(new Error('the underlying read finished after cancellation'));
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
