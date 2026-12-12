import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterProjectTaskClaims, filterProjectTaskClaimsByTask, getNextProjectTaskClaimExpiry, getVisibleProjectTaskClaims, isProjectTaskClaimLeaseSeconds, paginateProjectTaskClaims, PROJECT_TASK_CLAIM_LEASE_SECONDS, PROJECT_TASK_CLAIM_PAGE_SIZE, searchProjectTaskClaims } from '../src/projects/task-claim-view';
import type { ProjectTaskClaim } from '../src/projects/memory-types';

const now = 1_000;

test('task claim duration choices stay inside the store lease range', () => {
  assert.deepEqual(PROJECT_TASK_CLAIM_LEASE_SECONDS, [60, 300, 600, 900]);
  for (const seconds of PROJECT_TASK_CLAIM_LEASE_SECONDS) assert.equal(isProjectTaskClaimLeaseSeconds(seconds), true);
  assert.equal(isProjectTaskClaimLeaseSeconds(59), false);
  assert.equal(isProjectTaskClaimLeaseSeconds(901), false);
});

function claim(id: string, state: ProjectTaskClaim['state'], expiresAt?: number): ProjectTaskClaim {
  return {
    projectId: 'project', claimId: id, taskId: `task-${id}`, client: `client-${id}`, action: 'claimed',
    state, active: state === 'active' || state === 'task-ineligible', eventId: `event-${id}`, claimedAt: 1,
    ...(expiresAt === undefined ? {} : { expiresAt }),
  };
}

test('task claim focus matches the exact task id in input order without mixing other projects', () => {
  const firstMatch = { ...claim('first', 'released'), taskId: 'task-1' };
  const prefixCollision = { ...claim('prefix', 'released'), taskId: 'task-10' };
  const otherProject = { ...claim('other-project', 'released'), projectId: 'other-project', taskId: 'task-other' };
  const lastMatch = { ...claim('last', 'active', now + 10), taskId: 'task-1' };
  const claims = [firstMatch, prefixCollision, otherProject, lastMatch];
  const original = [...claims];

  const focused = filterProjectTaskClaimsByTask(claims, 'task-1');

  assert.deepEqual(focused, [firstMatch, lastMatch]);
  assert.deepEqual(focused.map(item => item.projectId), ['project', 'project']);
  assert.deepEqual(claims, original);
  assert.notStrictEqual(focused, claims);
});

test('active-only task claim view keeps unexpired active and ineligible claims', () => {
  const active = claim('active', 'active', now + 1);
  const ineligible = claim('ineligible', 'task-ineligible', now + 2);

  assert.deepEqual(getVisibleProjectTaskClaims([active, ineligible], true, now), [active, ineligible]);
});

test('active-only task claim view excludes expired and terminal claims', () => {
  const claims = [
    claim('expired', 'active', now - 1),
    claim('released', 'released', now + 10),
    claim('superseded', 'superseded', now + 10),
  ];

  assert.deepEqual(getVisibleProjectTaskClaims(claims, true, now), []);
});

test('full task claim history remains unchanged when active-only is disabled', () => {
  const claims = [
    claim('active', 'active', now + 1),
    claim('expired', 'expired', now),
    claim('released', 'released'),
    claim('superseded', 'superseded'),
  ];

  assert.deepEqual(getVisibleProjectTaskClaims(claims, false, now), claims);
});

test('task claim state filtering preserves matching order and returns all claims unchanged for all states', () => {
  const claims = [claim('released-1', 'released'), claim('active', 'active', now + 10), claim('released-2', 'released')];

  assert.deepEqual(filterProjectTaskClaims(claims, 'released'), [claims[0], claims[2]]);
  assert.strictEqual(filterProjectTaskClaims(claims, 'all'), claims);
});

test('active-only task claim view excludes a claim at its exact expiry boundary', () => {
  const boundary = claim('boundary', 'active', now);

  assert.deepEqual(getVisibleProjectTaskClaims([boundary], true, now), []);
});

test('active claim filter schedules its next expiry and ignores terminal or elapsed leases', () => {
  const claims = [
    claim('active-later', 'active', now + 20),
    claim('ineligible-soon', 'task-ineligible', now + 5),
    claim('expired', 'active', now),
    claim('released', 'released', now + 1),
    claim('no-expiry', 'active'),
  ];

  assert.equal(getNextProjectTaskClaimExpiry(claims, now), now + 5);
  assert.equal(getNextProjectTaskClaimExpiry(claims.slice(2), now), null);
});

test('task claim pages preserve order and stay within the fixed page size', () => {
  const claims = Array.from({ length: PROJECT_TASK_CLAIM_PAGE_SIZE * 2 + 1 }, (_, index) =>
    claim(`page-${index}`, 'released'));

  const first = paginateProjectTaskClaims(claims, 0);
  const second = paginateProjectTaskClaims(claims, 1);
  const last = paginateProjectTaskClaims(claims, 2);

  assert.deepEqual(first, { items: claims.slice(0, PROJECT_TASK_CLAIM_PAGE_SIZE), page: 0, pageCount: 3 });
  assert.deepEqual(second.items, claims.slice(PROJECT_TASK_CLAIM_PAGE_SIZE, PROJECT_TASK_CLAIM_PAGE_SIZE * 2));
  assert.deepEqual(last.items, claims.slice(PROJECT_TASK_CLAIM_PAGE_SIZE * 2));
  assert.ok(first.items.length <= PROJECT_TASK_CLAIM_PAGE_SIZE);
  assert.ok(second.items.length <= PROJECT_TASK_CLAIM_PAGE_SIZE);
  assert.ok(last.items.length <= PROJECT_TASK_CLAIM_PAGE_SIZE);
});

test('task claim pagination clamps pages after the filtered list shrinks', () => {
  const claims = Array.from({ length: PROJECT_TASK_CLAIM_PAGE_SIZE + 1 }, (_, index) =>
    claim(`shrink-${index}`, 'expired'));

  assert.deepEqual(paginateProjectTaskClaims(claims, 99), {
    items: [claims.at(-1)], page: 1, pageCount: 2,
  });
  assert.deepEqual(paginateProjectTaskClaims(claims.slice(0, 1), 1), {
    items: [claims[0]], page: 0, pageCount: 1,
  });
});

test('empty task claim pagination returns one empty page', () => {
  assert.deepEqual(paginateProjectTaskClaims([], 7), { items: [], page: 0, pageCount: 1 });
});

test('task claim search trims and normalizes text while preserving input order', () => {
  const topicMatch = { ...claim('topic', 'released'), taskTopic: 'Restore Plan' };
  const other = { ...claim('other', 'released'), taskTopic: 'Archive Plan' };
  const clientMatch = { ...claim('client', 'released'), client: 'RestoreBot' };
  const statementMatch = { ...claim('statement', 'released'), taskStatement: 'Restore the project backup' };

  assert.deepEqual(searchProjectTaskClaims([topicMatch, other, clientMatch, statementMatch], '  ＲＥＳＴＯＲＥ  ', 'en'),
    [topicMatch, clientMatch, statementMatch]);
});

test('task claim search returns no records when no searchable field matches', () => {
  const claims = [claim('one', 'released'), claim('two', 'expired')];

  assert.deepEqual(searchProjectTaskClaims(claims, 'missing phrase', 'en'), []);
});
