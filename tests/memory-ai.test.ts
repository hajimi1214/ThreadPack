import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awaitWithAbort, findMissingSelectedSessionIds } from '../src/projects/memory-ai';
import type { ProjectSessionChoicePage } from '../src/projects/store';

const choice = (id: string) => ({ id, title: id, currentVersion: 1, updatedAt: 1 });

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
