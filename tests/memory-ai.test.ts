import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findMissingSelectedSessionIds } from '../src/projects/memory-ai';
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
