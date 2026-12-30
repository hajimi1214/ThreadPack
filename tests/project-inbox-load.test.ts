import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runProjectScopedInboxLoad, syncChangedProjectInbox, type ProjectInboxLoadState } from '../src/projects/project-inbox-load';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}

test('a reselected project reloads after its inactive request finishes', async () => {
  const inFlight = new Map<string, ProjectInboxLoadState>();
  const oldRequest = deferred<void>();
  const oldOwner = {};
  const currentOwner = {};
  let oldViewActive = true;
  let currentViewActive = true;
  const completedLoads: string[] = [];

  const firstLoad = runProjectScopedInboxLoad(inFlight, 'project-a', oldOwner, () => oldViewActive, async () => {
    await oldRequest.promise;
    if (oldViewActive) completedLoads.push('stale');
  });
  await Promise.resolve();

  oldViewActive = false;
  const reselectedLoad = runProjectScopedInboxLoad(inFlight, 'project-a', currentOwner, () => currentViewActive, async () => {
    completedLoads.push('current');
  });
  oldRequest.resolve();
  await Promise.all([firstLoad, reselectedLoad]);

  assert.deepEqual(completedLoads, ['current']);
  assert.equal(inFlight.has('project-a'), false);
});

test('loads for different projects do not block one another', async () => {
  const inFlight = new Map<string, ProjectInboxLoadState>();
  const firstRequest = deferred<void>();
  const ownerA = {};
  const ownerB = {};
  const completedLoads: string[] = [];
  const firstLoad = runProjectScopedInboxLoad(inFlight, 'project-a', ownerA, () => true, async () => {
    await firstRequest.promise;
    completedLoads.push('project-a');
  });
  await Promise.resolve();

  await runProjectScopedInboxLoad(inFlight, 'project-b', ownerB, () => true, async () => {
    completedLoads.push('project-b');
  });
  assert.deepEqual(completedLoads, ['project-b']);

  firstRequest.resolve();
  await firstLoad;
  assert.deepEqual(completedLoads, ['project-b', 'project-a']);
});

test('repeat polls from one project view do not enqueue duplicate loads', async () => {
  const inFlight = new Map<string, ProjectInboxLoadState>();
  const request = deferred<void>();
  const owner = {};
  let operations = 0;
  const firstLoad = runProjectScopedInboxLoad(inFlight, 'project-a', owner, () => true, async () => {
    operations++;
    await request.promise;
  });
  await Promise.resolve();

  const repeatedPoll = runProjectScopedInboxLoad(inFlight, 'project-a', owner, () => true, async () => {
    operations++;
  });
  request.resolve();
  await Promise.all([firstLoad, repeatedPoll]);

  assert.equal(operations, 1);
});

test('a completed inbox import still synchronizes its snapshot after the view changes', async () => {
  const viewActive = false;
  let syncCount = 0;
  const sync = async () => ({ state: 'synced' });
  const status = await syncChangedProjectInbox(true, async () => {
    assert.equal(viewActive, false);
    syncCount++;
    return sync();
  });

  assert.equal(viewActive, false);
  assert.equal(syncCount, 1);
  assert.deepEqual(status, { state: 'synced' });
});

test('an unchanged inbox import does not write a shared snapshot', async () => {
  let syncCount = 0;
  const status = await syncChangedProjectInbox(false, async () => {
    syncCount++;
    return { state: 'synced' };
  });

  assert.equal(status, undefined);
  assert.equal(syncCount, 0);
});
