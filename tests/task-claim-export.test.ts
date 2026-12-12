import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTaskClaimExport, taskClaimHistoryFilename } from '../src/projects/task-claim-export';
import { buildTaskClaimMarkdown } from '../src/projects/task-claim-markdown';
import type { ProjectTaskClaim } from '../src/projects/memory-types';

function claim(overrides: Partial<ProjectTaskClaim> = {}): ProjectTaskClaim {
  return {
    projectId: 'project', claimId: 'claim-1', taskId: 'task-1', client: 'local label', action: 'claimed',
    state: 'active', active: true, eventId: 'event-1', claimedAt: 20, leaseSeconds: 300,
    expiresAt: 320, taskTopic: 'Release', taskStatement: 'Ship the signed package.', ...overrides,
  };
}

test('task claim export records its recent or full scope and excludes other projects', () => {
  for (const scope of ['recent', 'full'] as const) {
    const output = JSON.parse(buildTaskClaimExport({
      project: { id: 'project', name: 'Demo' }, scope, exportedAt: 99,
      claims: [claim({ eventId: 'event-current' }), claim({ projectId: 'other', eventId: 'foreign', client: 'FOREIGN_CLIENT' })],
    }));

    assert.equal(output.format, 'threadpack-task-claim-history');
    assert.equal(output.version, 1);
    assert.equal(output.exportedAt, 99);
    assert.equal(output.scope, scope);
    assert.deepEqual(output.project, { id: 'project', name: 'Demo' });
    assert.deepEqual(output.claims.map((item: { eventId: string }) => item.eventId), ['event-current']);
    assert.doesNotMatch(JSON.stringify(output), /FOREIGN_CLIENT|"foreign"/);
  }
});

test('task claim export retains an active task filter, including when it has no claims', () => {
  const project = { id: 'project', name: 'Demo' };
  const filtered = JSON.parse(buildTaskClaimExport({ project, claims: [claim()], scope: 'recent', taskFilter: 'task-1' }));
  const unfiltered = JSON.parse(buildTaskClaimExport({ project, claims: [claim()], scope: 'recent' }));
  const emptyFiltered = JSON.parse(buildTaskClaimExport({ project, claims: [], scope: 'recent', taskFilter: 'task-with-no-claims' }));

  assert.equal(filtered.taskFilter, 'task-1');
  assert.equal(Object.hasOwn(unfiltered, 'taskFilter'), false);
  assert.equal(emptyFiltered.taskFilter, 'task-with-no-claims');
  assert.deepEqual(emptyFiltered.claims, []);
});

test('filtered claim exports mark the view without serializing search or status filters', () => {
  const project = { id: 'project', name: 'Demo' };
  const input = {
    project, claims: [claim()], scope: 'recent' as const, taskFilter: 'task-1', filteredView: true, exportedAt: 99,
    searchQuery: 'PRIVATE_SEARCH_QUERY', stateFilter: 'PRIVATE_STATUS_FILTER',
  };
  const json = buildTaskClaimExport(input);
  const output = JSON.parse(json);
  const markdown = buildTaskClaimMarkdown(input);

  assert.equal(output.filteredView, true);
  assert.equal(output.scope, 'recent');
  assert.equal(output.taskFilter, 'task-1');
  assert.deepEqual(Object.keys(output).sort(), [
    'claims', 'exportedAt', 'filteredView', 'format', 'project', 'scope', 'taskFilter', 'trustBoundary', 'version',
  ]);
  assert.match(markdown, /^Export scope: `+recent`+$/m);
  assert.match(markdown, /^Filtered view: `+true`+$/m);
  assert.match(markdown, /^Task filter: `+task-1`+$/m);
  assert.doesNotMatch(json + markdown, /PRIVATE_SEARCH_QUERY|PRIVATE_STATUS_FILTER/);
});

test('task-filtered claim export filenames identify a task without exposing unsafe path characters', () => {
  const unfiltered = taskClaimHistoryFilename('project-1234', 'json');
  const filtered = taskClaimHistoryFilename('project-1234', 'json', 'task/alpha');
  const otherTask = taskClaimHistoryFilename('project-1234', 'json', 'task\\alpha');
  const unsafe = taskClaimHistoryFilename('project-1234', 'md', '../secret\nname');

  assert.equal(unfiltered, 'threadpack-task-claims-project-.json');
  assert.match(filtered, /^threadpack-task-claims-project--task-task-alpha-[0-9a-f]{16}\.json$/);
  assert.notEqual(filtered, otherTask);
  assert.doesNotMatch(unsafe, /[/\\\x00-\x1f\x7f]/);
});

test('task claim export uses an allowlist, states the trust boundary and serializes deterministically', () => {
  const noisyClaim = {
    ...claim({ eventId: 'b', claimedAt: 20, releasedAt: 30, releasedBy: 'local-user' }),
    idempotencyKey: 'PRIVATE_IDEMPOTENCY_KEY', token: 'PRIVATE_TOKEN', sourcePath: 'PRIVATE_PATH',
  } as ProjectTaskClaim;
  const claims = [claim({ eventId: 'z', claimedAt: 20 }), noisyClaim, claim({ eventId: 'newer', claimedAt: 40 })];
  const input = { project: { id: 'project', name: 'Demo' }, claims, scope: 'full' as const, exportedAt: 99 };
  const serialized = buildTaskClaimExport(input);
  const output = JSON.parse(serialized);

  assert.deepEqual(output.claims.map((item: { eventId: string }) => item.eventId), ['newer', 'b', 'z']);
  assert.deepEqual(Object.keys(output.claims[1]).sort(), [
    'action', 'claimId', 'claimedAt', 'client', 'eventId', 'expiresAt', 'leaseSeconds', 'releasedAt',
    'releasedBy', 'state', 'taskId', 'taskStatement', 'taskTopic',
  ]);
  assert.equal(output.claims[1].releasedBy, 'local-user');
  assert.match(output.trustBoundary, /unverified/);
  assert.match(output.trustBoundary, /do not verify identity/);
  assert.match(output.trustBoundary, /prove task progress or completion/);
  assert.doesNotMatch(serialized, /PRIVATE_IDEMPOTENCY_KEY|PRIVATE_TOKEN|PRIVATE_PATH/);
  assert.equal(buildTaskClaimExport(input), serialized);
  assert.ok(serialized.endsWith('\n'));
});
