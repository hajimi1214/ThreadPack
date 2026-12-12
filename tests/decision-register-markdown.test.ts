import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDecisionRegisterMarkdown } from '../src/projects/decision-register-markdown';
import type { ProjectMemoryFact } from '../src/projects/memory-types';

function fact(overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: 'project\0decision', id: 'decision', projectId: 'project', normalizedTopic: 'release',
    category: 'decision', topic: 'Release policy', statement: 'Keep signed manifests.', origin: 'user',
    status: 'confirmed', statusHistory: [
      { status: 'needs-review', changedAt: 10 }, { status: 'confirmed', changedAt: 20 },
    ], confirmationTrust: 'authenticated', lifecycleTrust: 'authenticated',
    evidence: [{ id: 'evidence', kind: 'repository', reference: 'PRIVATE_REFERENCE', quote: 'PRIVATE_QUOTE',
      verification: 'source-matched', bindingStatus: 'source_matched', relation: 'supports', relationBasis: 'user_attestation',
      sessionId: 'PRIVATE_SESSION', recordedAt: 20 }],
    conflictsWith: [], createdAt: 10, updatedAt: 20,
    ...overrides,
  };
}

test('Markdown decision register includes current and terminal decisions with status history, but omits evidence details', () => {
  const current = fact({ id: 'current', topic: 'Current policy', expiresAt: 50, updatedAt: 40 });
  const terminal = fact({ id: 'terminal', topic: 'Replaced policy', statement: 'Use the signed manifest.', status: 'superseded',
    statusHistory: [{ status: 'confirmed', changedAt: 20 }, { status: 'superseded', changedAt: 30 }],
    supersededBy: 'replacement', updatedAt: 30 });
  const reconsidered = fact({ id: 'reconsidered-terminal', topic: 'Replaced policy', status: 'needs-review',
    statusHistory: [{ status: 'needs-review', changedAt: 35 }], reconsiders: 'terminal', updatedAt: 35 });
  const markdown = buildDecisionRegisterMarkdown({ project: { id: 'project', name: 'Demo project' }, facts: [
    terminal,
    current,
    reconsidered,
    fact({ id: 'other-project', projectId: 'other', topic: 'Other project decision' }),
    fact({ id: 'risk', category: 'risk', topic: 'Not a decision' }),
  ], exportedAt: 99 });

  assert.match(markdown, /# Decision register/);
  assert.match(markdown, /Project: `+Demo project`+/);
  assert.match(markdown, /Local record export[\s\S]*not independently verified/);
  assert.match(markdown, /Decisions \(3\)/);
  assert.ok(markdown.indexOf('Current policy') < markdown.indexOf('Replaced policy'));
  assert.match(markdown, /Decision ID: `+current`+/);
  assert.match(markdown, /Decision ID: `+terminal`+/);
  assert.match(markdown, /Decision ID: `+reconsidered-terminal`+/);
  assert.match(markdown, /Lifecycle: `+current`+/);
  assert.match(markdown, /Lifecycle: `+history`+/);
  assert.match(markdown, /Expires: `+1970-01-01T00:00:00.050Z`+/);
  assert.match(markdown, /Reconsiders decision: `+terminal`+/);
  assert.equal((markdown.match(/- Expires:/g) ?? []).length, 1);
  assert.match(markdown, /Status: `+confirmed`+/);
  assert.match(markdown, /Status: `+superseded`+/);
  assert.match(markdown, /`+needs-review`+ — `+1970-01-01T00:00:00.010Z`+/);
  assert.match(markdown, /`+superseded`+ — `+1970-01-01T00:00:00.030Z`+/);
  assert.match(markdown, /Statement:[\s\S]*Keep signed manifests\./);
  assert.doesNotMatch(markdown, /PRIVATE_REFERENCE|PRIVATE_QUOTE|PRIVATE_SESSION|Other project decision|Not a decision/);
});

test('Markdown delimiters in user text remain literal and cannot create headings or list entries', () => {
  const markdown = buildDecisionRegisterMarkdown({
    project: { id: 'project', name: 'Project `name`' },
    facts: [fact({ topic: 'Release\n## Forged heading\n- forged item', statement: 'Use ``` in documentation.\n## Also literal\n- still literal.' })],
    exportedAt: 99,
  });

  assert.match(markdown, /Project: `+ Project `name` `+/);
  const outsideLiteralBlocks = markdown.replace(/(`{3,})text\n[\s\S]*?\1/g, '');
  assert.doesNotMatch(outsideLiteralBlocks, /\n## Forged heading|\n- forged item|\n## Also literal|\n- still literal/);
  const statementFence = markdown.match(/Statement:\n\n(`+)text\n/);
  assert.ok(statementFence, 'statement should be inside a fenced literal block');
  assert.ok(statementFence[1].length > 3, 'the statement fence must be longer than the embedded triple-backtick delimiter');
  assert.match(markdown, /## Also literal\n- still literal\./, 'the statement should remain readable within the literal block');
  assert.ok(markdown.includes(`\n${statementFence[1]}\n`), 'the literal block must close with its matching fence');
});

test('an empty decision register is represented explicitly', () => {
  const markdown = buildDecisionRegisterMarkdown({ project: { id: 'project', name: 'Empty project' }, facts: [] });

  assert.match(markdown, /Decisions \(0\)/);
  assert.match(markdown, /No decisions recorded\./);
  assert.doesNotMatch(markdown, /Additional filters applied:/);
});

test('scoped empty decision export names its view and applied filters', () => {
  const markdown = buildDecisionRegisterMarkdown({ project: { id: 'project', name: 'Filtered project' }, facts: [],
    scope: { view: 'history', filtered: true } });

  assert.match(markdown, /View: `+history`+/);
  assert.match(markdown, /Additional filters applied: yes/);
  assert.match(markdown, /No decisions in this export\./);
  assert.doesNotMatch(markdown, /No decisions recorded\./);
});
