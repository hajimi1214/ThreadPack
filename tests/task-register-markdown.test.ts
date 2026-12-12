import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTaskRegisterMarkdown } from '../src/projects/task-register-markdown';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

function fact(overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: 'project\0task', id: 'task', projectId: 'project', normalizedTopic: 'release',
    category: 'task', topic: 'Release task', statement: 'Ship the signed package.', taskState: 'in-progress',
    origin: 'user', status: 'confirmed', statusHistory: [
      { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 },
    ], confirmationTrust: 'authenticated', lifecycleTrust: 'authenticated',
    evidence: [{ id: 'evidence', kind: 'repository', reference: 'PRIVATE_REFERENCE', quote: 'PRIVATE_QUOTE',
      verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation',
      sessionId: 'PRIVATE_SESSION', commit: 'PRIVATE_COMMIT', command: 'PRIVATE_COMMAND', recordedAt: 20 }],
    conflictsWith: [], createdAt: 10, updatedAt: 20,
    ...overrides,
  };
}

test('Markdown task register includes scoped current and terminal tasks with lifecycle links and trust boundary', () => {
  const current = fact({ id: 'current', topic: 'Current task', taskState: 'in-progress', updatedAt: 40 });
  const terminal = fact({ id: 'terminal', topic: 'Replaced task', statement: 'Use the signed package.', taskState: 'done',
    status: 'superseded', statusHistory: [{ status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 }],
    supersededBy: 'replacement', updatedAt: 30 });
  const markdown = buildTaskRegisterMarkdown({ project: { id: 'project', name: 'Demo project' }, facts: [
    terminal,
    current,
    fact({ id: 'other-project', projectId: 'other', topic: 'Other project task' }),
    fact({ id: 'decision', category: 'decision', topic: 'Not a task' }),
  ], exportedAt: 99 });

  assert.match(markdown, /Task register/i);
  assert.match(markdown, /Project:.*Demo project/);
  assert.match(markdown, /trust|not independently verified/i);
  assert.match(markdown, /Current task/);
  assert.match(markdown, /Replaced task/);
  assert.match(markdown, /in-progress/);
  assert.match(markdown, /done/);
  assert.match(markdown, /needs-review/);
  assert.match(markdown, /superseded/);
  assert.match(markdown, /replacement/);
  assert.doesNotMatch(markdown, /Other project task|Not a task/);
  assert.doesNotMatch(markdown, /PRIVATE_REFERENCE|PRIVATE_QUOTE|PRIVATE_SESSION|PRIVATE_COMMIT|PRIVATE_COMMAND/);
});

test('user Markdown delimiters stay inside literals instead of creating register structure', () => {
  const markdown = buildTaskRegisterMarkdown({
    project: { id: 'project', name: 'Project `name`' },
    facts: [fact({ topic: 'Release\n## Forged heading\n- forged item', statement: 'Use ``` in documentation.\n## Also literal\n- still literal.' })],
    exportedAt: 99,
  });

  assert.doesNotMatch(markdown, /\n## Forged heading|\n- forged item/);
  const statementOffset = markdown.indexOf('Statement:\n\n');
  assert.ok(statementOffset >= 0, 'statement heading should be present');
  assert.doesNotMatch(markdown.slice(0, statementOffset), /\n## Also literal|\n- still literal/);
  const statementFence = markdown.slice(statementOffset).match(/Statement:\n\n(`+)text\n([\s\S]*?)\n(`+)\n?$/);
  assert.ok(statementFence, 'task statement should be inside a fenced literal block');
  assert.ok(statementFence[1].length > 3, 'the statement fence should exceed its embedded triple-backtick delimiter');
  assert.equal(statementFence[1], statementFence[3], 'the literal block should end with its matching fence');
  assert.match(statementFence[2], /## Also literal\n- still literal/);
});

test('empty Markdown task register is explicit', () => {
  const markdown = buildTaskRegisterMarkdown({ project: { id: 'project', name: 'Empty project' }, facts: [] });

  assert.match(markdown, /tasks?\s*\(0\)|no tasks recorded/i);
  assert.match(markdown, /no tasks recorded/i);
  assert.doesNotMatch(markdown, /Additional filters applied:/);
});

test('scoped empty task export names its view and applied filters', () => {
  const markdown = buildTaskRegisterMarkdown({ project: { id: 'project', name: 'Filtered project' }, facts: [],
    scope: { view: 'current', filtered: false } });

  assert.match(markdown, /View: `+current`+/);
  assert.match(markdown, /Additional filters applied: no/);
  assert.match(markdown, /No tasks in this export\./);
  assert.doesNotMatch(markdown, /No tasks recorded\./);
});
