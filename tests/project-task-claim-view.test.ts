import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getVisibleProjectTaskClaims } from '../src/projects/task-claim-view';
import type { ProjectTaskClaim } from '../src/projects/memory-types';

const now = 1_000;

function claim(id: string, state: ProjectTaskClaim['state'], expiresAt?: number): ProjectTaskClaim {
  return {
    projectId: 'project', claimId: id, taskId: `task-${id}`, client: `client-${id}`, action: 'claimed',
    state, active: state === 'active' || state === 'task-ineligible', eventId: `event-${id}`, claimedAt: 1,
    ...(expiresAt === undefined ? {} : { expiresAt }),
  };
}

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

test('active-only task claim view excludes a claim at its exact expiry boundary', () => {
  const boundary = claim('boundary', 'active', now);

  assert.deepEqual(getVisibleProjectTaskClaims([boundary], true, now), []);
});
