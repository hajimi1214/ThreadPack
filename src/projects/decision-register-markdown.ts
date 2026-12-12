import type { ProjectMemoryFact } from './memory-types';
import { isTerminalMemoryStatus } from './memory-lifecycle';

export interface DecisionRegisterMarkdownInput {
  project: { id: string; name: string };
  facts: readonly ProjectMemoryFact[];
  exportedAt?: number;
  scope?: { view: 'current' | 'history'; filtered: boolean };
}

function fenceFor(value: string): string {
  let longestRun = 0;
  for (const match of value.matchAll(/`+/g)) longestRun = Math.max(longestRun, match[0].length);
  return '`'.repeat(Math.max(3, longestRun + 1));
}

function inlineLiteral(value: string): string {
  const text = value.replace(/[\r\n\t]+/g, ' ');
  const fence = fenceFor(text);
  const padding = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${padding}${text}${padding}${fence}`;
}

function literalBlock(value: string): string {
  const fence = fenceFor(value);
  return `${fence}text\n${value}\n${fence}`;
}

function timestamp(value: number): string {
  const date = new Date(value);
  return Number.isFinite(value) && !Number.isNaN(date.getTime()) ? date.toISOString() : String(value);
}

export function buildDecisionRegisterMarkdown({ project, facts, exportedAt = Date.now(), scope }: DecisionRegisterMarkdownInput): string {
  const decisions = facts.filter(fact => fact.projectId === project.id && fact.category === 'decision')
    .sort((first, second) => second.updatedAt - first.updatedAt || first.id.localeCompare(second.id));
  const lines = [
    '# Decision register',
    '',
    `Project: ${inlineLiteral(project.name)}`,
    ...(scope ? [`View: ${inlineLiteral(scope.view)}`, `Additional filters applied: ${scope.filtered ? 'yes' : 'no'}`] : []),
    `Exported: ${inlineLiteral(timestamp(exportedAt))}`,
    '',
    '> Local record export. Evidence and recorded statuses are not independently verified by this file. Evidence content and source references are excluded.',
    '',
    `## Decisions (${decisions.length})`,
  ];

  if (decisions.length === 0) lines.push('', scope ? 'No decisions in this export.' : 'No decisions recorded.');

  decisions.forEach((fact, index) => {
    const lifecycle = isTerminalMemoryStatus(fact.status) ? 'history' : 'current';
    const history = fact.statusHistory?.length
      ? fact.statusHistory
      : [{ status: fact.status, changedAt: fact.createdAt }];
    lines.push(
      '',
      `### ${index + 1}. ${inlineLiteral(fact.topic)}`,
      '',
      `- Decision ID: ${inlineLiteral(fact.id)}`,
      `- Lifecycle: ${inlineLiteral(lifecycle)}`,
      `- Status: ${inlineLiteral(fact.status)}`,
      `- Origin: ${inlineLiteral(fact.origin)}`,
      `- Confirmation trust: ${inlineLiteral(fact.confirmationTrust ?? 'unknown')}`,
      `- Lifecycle trust: ${inlineLiteral(fact.lifecycleTrust ?? 'unknown')}`,
      `- Created: ${inlineLiteral(timestamp(fact.createdAt))}`,
      `- Updated: ${inlineLiteral(timestamp(fact.updatedAt))}`,
      '- Status history:',
      ...history.map(change => `  - ${inlineLiteral(change.status)} — ${inlineLiteral(timestamp(change.changedAt))}`),
    );
    if (fact.expiresAt !== undefined) lines.push(`- Expires: ${inlineLiteral(timestamp(fact.expiresAt))}`);
    if (fact.supersedes) lines.push(`- Supersedes record: ${inlineLiteral(fact.supersedes)}`);
    if (fact.supersededBy) lines.push(`- Superseded by record: ${inlineLiteral(fact.supersededBy)}`);
    if (fact.reconsiders) lines.push(`- Reconsiders decision: ${inlineLiteral(fact.reconsiders)}`);
    lines.push('', 'Statement:', '', literalBlock(fact.statement));
  });

  return `${lines.join('\n')}\n`;
}
