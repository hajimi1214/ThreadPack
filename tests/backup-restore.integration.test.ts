import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as store from '../src/projects/store';

test('pausing a restore releases the last committed checkpoint and resumes exactly once', async () => {
  const source = await store.createProject('Pause and resume');
  for (const topic of ['Rollout', 'Retention']) {
    await store.createProjectMemoryFact(source.id, {
      category: 'decision', topic, statement: `Review ${topic}`, origin: 'user', status: 'needs-review', evidence: [],
    });
  }
  const backup = await store.exportProjectBackup(source.id);
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const pause = new AbortController();
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    if (progress.recordsProcessed === 2) pause.abort();
  }, sourceChainHash, pause.signal), error => error === pause.signal.reason);

  const checkpoint = (await store.listInactiveProjectRestoreCheckpoints()).find(item => item.sourceChainHash === sourceChainHash);
  assert.equal(checkpoint?.recordCount, 2);
  assert.ok(!(await store.listProjects()).some(item => item.id === checkpoint.projectId));
  const result = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.equal(result.resumed, true);
  assert.equal(result.project.id, checkpoint.projectId);
  assert.equal(result.project.migrationHistory?.length, 1);
  assert.deepEqual((await store.listProjectMemory(result.project.id)).map(item => item.topic).sort(), ['Retention', 'Rollout']);
  assert.ok(!(await store.listInactiveProjectRestoreCheckpoints()).some(item => item.projectId === checkpoint.projectId));
  const repeated = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.equal(repeated.alreadyImported, true);
  assert.equal(repeated.project.id, result.project.id);
});
