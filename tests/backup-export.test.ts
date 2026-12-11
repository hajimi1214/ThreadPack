import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportProjectBackup } from '../src/projects/store';

test('an already-aborted backup export skips IndexedDB and progress notifications', async () => {
  assert.equal(typeof indexedDB, 'undefined');
  const controller = new AbortController();
  controller.abort();
  let progressCalls = 0;

  await assert.rejects(exportProjectBackup('cancelled-export-project', () => {
    progressCalls++;
  }, controller.signal), { name: 'AbortError' });

  assert.equal(progressCalls, 0);
});
