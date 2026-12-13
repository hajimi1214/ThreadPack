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

test('a pause during final restore validation cannot publish a partial project', async () => {
  const source = await store.createProject('Pause before publication');
  await store.createProjectMemoryFact(source.id, {
    category: 'decision', topic: 'Publish last', statement: 'Only publish after complete validation.',
    origin: 'user', status: 'needs-review', evidence: [],
  });
  const backup = await store.exportProjectBackup(source.id);
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const pause = new AbortController();
  let allRecordsScanned = false;
  const originalGetAll = IDBObjectStore.prototype.getAll;
  IDBObjectStore.prototype.getAll = function (...args: Parameters<typeof originalGetAll>) {
    const request = Reflect.apply(originalGetAll, this, args);
    if (allRecordsScanned && this.name === 'projects' && this.transaction.mode === 'readwrite') {
      request.addEventListener('success', () => pause.abort(), { once: true });
      IDBObjectStore.prototype.getAll = originalGetAll;
    }
    return request;
  };
  try {
    await assert.rejects(store.restoreProjectBackup(backup, progress => {
      allRecordsScanned ||= progress.recordsProcessed === progress.totalRecords;
    }, sourceChainHash, pause.signal), error => error === pause.signal.reason);
  } finally { IDBObjectStore.prototype.getAll = originalGetAll; }

  const checkpoint = (await store.listInactiveProjectRestoreCheckpoints()).find(item => item.sourceChainHash === sourceChainHash);
  assert.ok(checkpoint);
  assert.ok(!(await store.listProjects()).some(item => item.id === checkpoint.projectId));
  const resumed = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.equal(resumed.project.id, checkpoint.projectId);
  assert.deepEqual((await store.listProjectMemory(resumed.project.id)).map(item => item.topic), ['Publish last']);
  assert.equal((await store.listProjects()).filter(item => item.name === 'Pause before publication').length, 2);
});
