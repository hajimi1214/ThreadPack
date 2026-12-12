import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTaskClaimMarkdown } from '../src/projects/task-claim-markdown';
import type { ProjectTaskClaim } from '../src/projects/memory-types';

function claim(overrides: Partial<ProjectTaskClaim> = {}): ProjectTaskClaim {
  return {
    projectId: 'project', claimId: 'claim-1', taskId: 'task-1', client: 'local label', action: 'claimed',
    state: 'active', active: true, eventId: 'event-1', claimedAt: 20, leaseSeconds: 300,
    expiresAt: 320, taskTopic: 'Release', taskStatement: 'Ship the signed package.', ...overrides,
  };
}

test('Markdown task claim history is scoped, newest first, and states the trust boundary', () => {
  const markdown = buildTaskClaimMarkdown({
    project: { id: 'project', name: 'Demo project' }, scope: 'full', exportedAt: 99,
    claims: [
      claim({ eventId: 'older', claimedAt: 10 }),
      claim({ eventId: 'newer', claimedAt: 40, action: 'renewed', state: 'active' }),
      claim({ eventId: 'foreign', projectId: 'other', client: 'FOREIGN_CLIENT' }),
    ],
  });

  assert.match(markdown, /# Task claim history/);
  assert.match(markdown, /Project:.*Demo project/);
  assert.match(markdown, /Export scope:.*full/);
  assert.doesNotMatch(markdown, /^Task filter:/m);
  assert.match(markdown, /Claims \(2\)/);
  assert.ok(markdown.indexOf('newer') < markdown.indexOf('older'));
  assert.match(markdown, /Client labels are unverified/);
  assert.match(markdown, /claims and leases do not verify client identity or prove task progress or completion/i);
  assert.doesNotMatch(markdown, /FOREIGN_CLIENT/);
  assert.ok(markdown.endsWith('\n'));
});

test('untrusted claim text stays literal and fields outside the export contract are omitted', () => {
  const noisyClaim = {
    ...claim({
      taskTopic: 'Release\n### Forged heading\n- forged list item',
      taskStatement: 'Use ``` in docs.\n## Forged statement heading\n- still literal.',
    }),
    token: 'PRIVATE_TOKEN', sourcePath: 'PRIVATE_PATH', log: 'PRIVATE_LOG', evidence: 'PRIVATE_EVIDENCE',
    idempotencyKey: 'PRIVATE_IDEMPOTENCY_KEY',
  } as ProjectTaskClaim;
  const markdown = buildTaskClaimMarkdown({
    project: { id: 'project', name: 'Demo' }, claims: [noisyClaim], scope: 'recent', exportedAt: 99,
  });

  const structure = markdown.replace(/(`{3,})text\n[\s\S]*?\1/g, '');
  assert.doesNotMatch(structure, /^### Forged heading|^## Forged statement heading|^- forged list item|^- still literal/m);
  assert.match(markdown, /### Forged heading/);
  assert.match(markdown, /## Forged statement heading/);
  assert.doesNotMatch(markdown, /PRIVATE_TOKEN|PRIVATE_PATH|PRIVATE_LOG|PRIVATE_EVIDENCE|PRIVATE_IDEMPOTENCY_KEY/);
});

test('an empty claim history is represented explicitly', () => {
  const markdown = buildTaskClaimMarkdown({
    project: { id: 'project', name: 'Demo' }, claims: [], scope: 'recent', taskFilter: 'task-with-no-claims',
  });

  assert.match(markdown, /^Task filter: `+task-with-no-claims`+$/m);
  assert.match(markdown, /Claims \(0\)/);
  assert.match(markdown, /No task claims recorded\./);
});

test('a filtered Markdown history labels its task and keeps the identifier literal', () => {
  const markdown = buildTaskClaimMarkdown({
    project: { id: 'project', name: 'Demo' }, claims: [claim()], scope: 'full',
    taskFilter: 'task-1\n### injected heading', exportedAt: 99,
  });

  assert.match(markdown, /^Task filter: `+task-1 ### injected heading`+$/m);
});
