import type { ProjectMemoryFact } from './memory-types';
import { isTerminalMemoryStatus } from './memory-lifecycle';

export interface TaskRegisterExportInput {
  project: { id: string; name: string };
  facts: readonly ProjectMemoryFact[];
  exportedAt?: number;
  scope?: { view: 'current' | 'history'; filtered: boolean };
}

export function buildTaskRegisterExport({ project, facts, exportedAt = Date.now(), scope }: TaskRegisterExportInput): string {
  const tasks = facts.filter(fact => fact.projectId === project.id && fact.category === 'task')
    .sort((first, second) => second.updatedAt - first.updatedAt || first.id.localeCompare(second.id))
    .map(fact => ({
      id: fact.id,
      topic: fact.topic,
      statement: fact.statement,
      taskState: fact.taskState ?? 'unclear',
      lifecycle: isTerminalMemoryStatus(fact.status) || (fact.status === 'confirmed' && fact.taskState === 'done') ? 'history' : 'current',
      status: fact.status,
      origin: fact.origin,
      confirmationTrust: fact.confirmationTrust ?? null,
      lifecycleTrust: fact.lifecycleTrust ?? null,
      createdAt: fact.createdAt,
      updatedAt: fact.updatedAt,
      ...(fact.expiresAt !== undefined ? { expiresAt: fact.expiresAt } : {}),
      statusHistory: fact.statusHistory?.length
        ? fact.statusHistory.map(({ status, changedAt }) => ({ status, changedAt }))
        : [{ status: fact.status, changedAt: fact.createdAt }],
      ...(fact.supersedes ? { supersedes: fact.supersedes } : {}),
      ...(fact.supersededBy ? { supersededBy: fact.supersededBy } : {}),
      ...(fact.reconsiders ? { reconsiders: fact.reconsiders } : {}),
      evidence: fact.evidence.map(({ kind, verification, bindingStatus, relation, relationBasis }) => ({
        kind, verification, bindingStatus, relation, relationBasis,
      })),
    }));

  return `${JSON.stringify({
    format: 'threadpack-task-register',
    version: 1,
    exportedAt,
    project: { id: project.id, name: project.name },
    trustBoundary: 'Local task register export. Evidence, recorded statuses and task claims are not independently verified by this file.',
    ...(scope ? { scope: { view: scope.view, filtered: scope.filtered } } : {}),
    tasks,
  }, null, 2)}\n`;
}
