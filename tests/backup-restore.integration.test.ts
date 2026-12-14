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

test('a progress observer failure does not discard an otherwise valid restore', async () => {
  const source = await store.createProject('Progress observer failure');
  await store.createProjectMemoryFact(source.id, {
    category: 'decision', topic: 'Keep checkpoint', statement: 'Observer errors are isolated.',
    origin: 'user', status: 'needs-review', evidence: [],
  });
  const backup = await store.exportProjectBackup(source.id);
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const result = await store.restoreProjectBackup(backup, () => { throw new Error('UI observer failed'); }, sourceChainHash);
  assert.equal(result.alreadyImported, false);
  assert.equal((await store.listProjectMemory(result.project.id))[0]?.topic, 'Keep checkpoint');
});

test('resume progress reports durable checkpoint count while replaying its prefix', async () => {
  const source = await store.createProject('Checkpoint progress');
  for (const topic of ['One', 'Two', 'Three']) {
    await store.createProjectMemoryFact(source.id, {
      category: 'decision', topic, statement: `Review ${topic}`, origin: 'user', status: 'needs-review', evidence: [],
    });
  }
  const backup = await store.exportProjectBackup(source.id);
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const initialPause = new AbortController();
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    if (progress.checkpointRecordCount >= 3) initialPause.abort();
  }, sourceChainHash, initialPause.signal), error => error === initialPause.signal.reason);
  const checkpoint = (await store.listInactiveProjectRestoreCheckpoints())
    .find(item => item.sourceChainHash === sourceChainHash);
  assert.ok(checkpoint && checkpoint.recordCount >= 3);
  const priorHash = checkpoint.checkpointChainHash;
  const replayPause = new AbortController();
  let replayProgress: { recordsProcessed: number; checkpointRecordCount: number; checkpointTotalRecords: number } | undefined;
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    replayProgress = progress;
    if (progress.recordsProcessed === checkpoint.recordCount) replayPause.abort();
  }, sourceChainHash, replayPause.signal), error => error === replayPause.signal.reason);
  assert.ok(replayProgress);
  assert.equal(replayProgress.checkpointRecordCount, checkpoint.recordCount - 1);
  assert.equal(replayProgress.checkpointTotalRecords, 3);
  const afterPause = (await store.listInactiveProjectRestoreCheckpoints())
    .find(item => item.projectId === checkpoint.projectId);
  assert.equal(afterPause?.recordCount, checkpoint.recordCount);
  assert.equal(afterPause?.checkpointChainHash, priorHash);
  assert.ok(!(await store.listProjects()).some(item => item.id === checkpoint.projectId));
  const resumed = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.equal(resumed.project.id, checkpoint.projectId);
  assert.deepEqual((await store.listProjectMemory(resumed.project.id)).map(item => item.topic).sort(), ['One', 'Three', 'Two']);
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
