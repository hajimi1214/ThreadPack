import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebaseProjectDetails } from '../src/projects/project-details-conflict';
import type { ProjectDetailsSnapshot } from '../src/projects/store';

function details(overrides: Partial<ProjectDetailsSnapshot> = {}): ProjectDetailsSnapshot {
  return { name: 'Original name', summary: 'Original summary', importantNotes: 'Original notes', ...overrides };
}

test('rebase adopts latest values for fields the draft did not change', () => {
  const result = rebaseProjectDetails({
    baseline: details(),
    draft: details(),
    latest: details({ name: 'Renamed elsewhere', summary: 'Updated elsewhere' }),
  });

  assert.deepEqual(result.values, details({ name: 'Renamed elsewhere', summary: 'Updated elsewhere' }));
  assert.deepEqual(result.adoptedFields, ['name', 'summary', 'importantNotes']);
  assert.deepEqual(result.preservedFields, []);
  assert.deepEqual(result.conflictFields, []);
});

test('rebase preserves local edits and reports only overlapping remote changes as conflicts', () => {
  const result = rebaseProjectDetails({
    baseline: details(),
    draft: details({ name: 'My name', importantNotes: 'My notes' }),
    latest: details({ name: 'Remote name', summary: 'Remote summary', importantNotes: 'Original notes' }),
  });

  assert.deepEqual(result.values, details({ name: 'My name', summary: 'Remote summary', importantNotes: 'My notes' }));
  assert.deepEqual(result.preservedFields, ['name', 'importantNotes']);
  assert.deepEqual(result.adoptedFields, ['summary']);
  assert.deepEqual(result.conflictFields, ['name']);
});

test('matching local and remote edits to the same value do not conflict', () => {
  const sharedValue = 'Shared name';
  const result = rebaseProjectDetails({
    baseline: details(),
    draft: details({ name: sharedValue }),
    latest: details({ name: sharedValue }),
  });

  assert.deepEqual(result.values, details({ name: sharedValue }));
  assert.deepEqual(result.conflictFields, []);
});
