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
  let pausedProgress: { checkpointRecordCount: number; checkpointTotalRecords: number } | undefined;
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    pausedProgress = progress;
    if (progress.recordsProcessed === 2) pause.abort();
  }, sourceChainHash, pause.signal), error => error === pause.signal.reason);

  assert.deepEqual(pausedProgress && {
    checkpointRecordCount: pausedProgress.checkpointRecordCount,
    checkpointTotalRecords: pausedProgress.checkpointTotalRecords,
  }, { checkpointRecordCount: 1, checkpointTotalRecords: 2 },
  'the header, migration receipt, and manifest are excluded from durable data progress');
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

test('listing restore checkpoints reclaims expired staging but preserves active leases', async () => {
  await store.createProject('Initialize restore database');
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('threadpack-project-library', 7);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const now = Date.now();
  const recordCounts = { session: 1, revision: 0, memory: 0, update: 0, claim: 0, trust_state: 0, trust_event: 0, migration: 0 };
  const checkpoint = (id: string, restoreLeaseUntil: number) => ({
    id, name: id, summary: '', importantNotes: '', createdAt: now - 10_000, updatedAt: now - 1_000,
    restoringSince: now - 5_000, restoreLeaseToken: `${id}-lease`, restoreLeaseUntil,
    restoreSourceChainHash: 'a'.repeat(64), restoreCheckpointRecordCount: 1,
    restoreCheckpointChainHash: 'b'.repeat(64), restoreCheckpointRecordCounts: recordCounts,
    restoreResumeUntil: now - 1,
  });
  const transaction = database.transaction(['projects', 'sessions'], 'readwrite');
  transaction.objectStore('projects').put(checkpoint('expired-stage', now - 1_000));
  transaction.objectStore('projects').put(checkpoint('active-stage', now + 60_000));
  for (const id of ['expired-stage', 'active-stage']) {
    transaction.objectStore('sessions').put({ key: `${id}\0session`, projectId: id });
  }
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  database.close();

  assert.deepEqual(await store.listInactiveProjectRestoreCheckpoints(), []);
  const verified = await new Promise<{ projects: unknown[]; sessions: unknown[] }>((resolve, reject) => {
    const request = indexedDB.open('threadpack-project-library', 7);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction(['projects', 'sessions'], 'readonly');
      const projects = read.objectStore('projects').getAll();
      const sessions = read.objectStore('sessions').getAll();
      read.oncomplete = () => { resolve({ projects: projects.result, sessions: sessions.result }); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
  });
  assert.ok(!(verified.projects as { id: string }[]).some(project => project.id === 'expired-stage'));
  assert.ok((verified.projects as { id: string }[]).some(project => project.id === 'active-stage'));
  assert.deepEqual((verified.sessions as { projectId: string }[]).map(session => session.projectId), ['active-stage']);
});

test('a quota failure keeps the source backup and resumes the same hidden staging project', async () => {
  const source = await store.createProject('Quota recovery source');
  await store.saveProjectSession(source.id, {
    title: 'Recovery source', sourceName: 'recovery.jsonl', platform: 'generic', format: 'JSONL', messageCount: 1,
    content: `${JSON.stringify({ id: 'recovery-message', role: 'user', content: 'Keep the source backup unchanged.' })}\n`,
  });
  const backup = await store.exportProjectBackup(source.id);
  const originalBackup = await backup.text();
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const originalAdd = IDBObjectStore.prototype.add;
  let injected = false;
  IDBObjectStore.prototype.add = function (...args: Parameters<typeof originalAdd>) {
    if (!injected && this.name === 'revisions' && this.transaction.mode === 'readwrite') {
      injected = true;
      this.transaction.abort();
      throw new DOMException('Synthetic storage quota failure.', 'QuotaExceededError');
    }
    return Reflect.apply(originalAdd, this, args);
  };
  try {
    await assert.rejects(store.restoreProjectBackup(backup, undefined, sourceChainHash),
      error => error instanceof Error && error.name === 'QuotaExceededError');
  } finally { IDBObjectStore.prototype.add = originalAdd; }

  const checkpoint = (await store.listInactiveProjectRestoreCheckpoints()).find(item => item.sourceChainHash === sourceChainHash);
  assert.equal(injected, true);
  assert.ok(checkpoint);
  assert.equal(checkpoint.recordCount, 2, 'the session checkpoint remains before the failed revision write');
  assert.ok(!(await store.listProjects()).some(project => project.id === checkpoint.projectId),
    'the failed import remains hidden from the project list');
  assert.equal(await backup.text(), originalBackup, 'recovery never modifies the original backup');

  const resumed = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.project.id, checkpoint.projectId);
  const restored = await store.getProjectSession(resumed.project.id, (await store.listProjectSessions(resumed.project.id)).sessions[0]!.id);
  assert.match(restored.content, /Keep the source backup unchanged/);
  assert.ok(!(await store.listInactiveProjectRestoreCheckpoints()).some(item => item.projectId === checkpoint.projectId));
});

test('a changed backup is rejected without keeping its checkpoint and the original can restart cleanly', async () => {
  const source = await store.createProject('Changed source restart');
  await store.createProjectMemoryFact(source.id, {
    category: 'decision', topic: 'Original', statement: 'The original file remains recoverable.',
    origin: 'user', status: 'needs-review', evidence: [],
  });
  const backup = await store.exportProjectBackup(source.id);
  const originalText = await backup.text();
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const pause = new AbortController();
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    if (progress.checkpointRecordCount >= 1) pause.abort();
  }, sourceChainHash, pause.signal), error => error === pause.signal.reason);
  const checkpoint = (await store.listInactiveProjectRestoreCheckpoints())
    .find(item => item.sourceChainHash === sourceChainHash);
  assert.ok(checkpoint);

  const changedText = originalText.replace('The original file remains recoverable.', 'Changed after preflight.');
  assert.notEqual(changedText, originalText);
  const changedBackup = new File([changedText], 'changed.jsonl', { type: 'application/x-ndjson' });
  await assert.rejects(store.restoreProjectBackup(changedBackup, undefined, sourceChainHash));
  assert.ok(!(await store.listInactiveProjectRestoreCheckpoints()).some(item => item.projectId === checkpoint.projectId));
  assert.ok(!(await store.listProjects()).some(item => item.id === checkpoint.projectId));

  const originalBackup = new File([originalText], 'original.jsonl', { type: 'application/x-ndjson' });
  const restarted = await store.restoreProjectBackup(originalBackup, undefined, sourceChainHash);
  assert.equal(restarted.resumed, false);
  assert.notEqual(restarted.project.id, checkpoint.projectId);
  assert.deepEqual((await store.listProjectMemory(restarted.project.id)).map(item => item.statement),
    ['The original file remains recoverable.']);
});

test('a restore waiting on another lease can be cancelled and resumed after that lease expires', async () => {
  const source = await store.createProject('Restore lease waiter source');
  await store.saveProjectSession(source.id, {
    title: 'Lease waiter source', sourceName: 'lease-waiter.jsonl', platform: 'generic', format: 'JSONL', messageCount: 1,
    content: `${JSON.stringify({ id: 'lease-waiter-message', role: 'user', content: 'Resume after the other restore lease.' })}\n`,
  });
  const backup = await store.exportProjectBackup(source.id);
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const pause = new AbortController();
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    if (progress.checkpointRecordCount === 1) pause.abort();
  }, sourceChainHash, pause.signal), error => error === pause.signal.reason);
  const checkpoint = (await store.listInactiveProjectRestoreCheckpoints()).find(item => item.sourceChainHash === sourceChainHash);
  assert.ok(checkpoint);

  const updateLease = async (leaseUntil: number) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library', 7);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('projects', 'readwrite');
    const projects = transaction.objectStore('projects');
    const request = projects.get(checkpoint.projectId);
    request.onsuccess = () => {
      const project = request.result as { restoreLeaseUntil: number } | undefined;
      if (!project) { transaction.abort(); return; }
      project.restoreLeaseUntil = leaseUntil;
      projects.put(project);
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('Synthetic restore lease update was aborted.'));
    });
    database.close();
  };

  await updateLease(Date.now() + 60_000);
  const waitingAbort = new AbortController();
  let waitingWasReported = false;
  await assert.rejects(store.restoreProjectBackup(backup, progress => {
    if (!progress.waitingForOtherRestore) return;
    waitingWasReported = true;
    waitingAbort.abort();
  }, sourceChainHash, waitingAbort.signal), error => error === waitingAbort.signal.reason);
  assert.equal(waitingWasReported, true);
  assert.deepEqual(await store.listInactiveProjectRestoreCheckpoints(), [],
    'cancelling a waiter leaves the other restore lease active');

  await updateLease(Date.now() - 1);
  const resumed = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.project.id, checkpoint.projectId);
  assert.equal((await store.getProjectSession(resumed.project.id,
    (await store.listProjectSessions(resumed.project.id)).sessions[0]!.id)).content,
    `${JSON.stringify({ id: 'lease-waiter-message', role: 'user', content: 'Resume after the other restore lease.' })}\n`);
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
