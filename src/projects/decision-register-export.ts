import type { ProjectMemoryFact } from './memory-types';
import { createProjectMemoryProjection } from './memory-projection';
import { isTerminalMemoryStatus } from './memory-lifecycle';

export interface DecisionRegisterExportInput {
  project: { id: string; name: string };
  facts: readonly ProjectMemoryFact[];
  exportedAt?: number;
}

export function buildDecisionRegisterExport({ project, facts, exportedAt = Date.now() }: DecisionRegisterExportInput): string {
  const projection = createProjectMemoryProjection(facts.filter(fact => fact.projectId === project.id), exportedAt, project.id);
  const decisions = [...projection.currentFacts, ...projection.terminalHistory]
    .filter(fact => fact.category === 'decision')
    .sort((first, second) => second.updatedAt - first.updatedAt || first.id.localeCompare(second.id))
    .map(fact => ({
      id: fact.id,
      topic: fact.topic,
      statement: fact.statement,
      lifecycle: isTerminalMemoryStatus(fact.status) ? 'history' : 'current',
      status: fact.status,
      origin: fact.origin,
      confirmationTrust: fact.confirmationTrust,
      lifecycleTrust: fact.lifecycleTrust,
      projectionWarnings: fact.projectionWarnings,
      ...(fact.storedStatus ? { storedStatus: fact.storedStatus } : {}),
      conflictsWith: fact.conflictsWith,
      createdAt: fact.createdAt,
      updatedAt: fact.updatedAt,
      ...(fact.expiresAt !== undefined ? { expiresAt: fact.expiresAt } : {}),
      statusHistory: fact.statusHistory.map(({ status, changedAt }) => ({ status, changedAt })),
      ...(fact.supersedes ? { supersedes: fact.supersedes } : {}),
      ...(fact.supersededBy ? { supersededBy: fact.supersededBy } : {}),
      ...(fact.reconsiders ? { reconsiders: fact.reconsiders } : {}),
      evidence: fact.evidence.map(({ kind, verification, bindingStatus, relation, relationBasis }) => ({
        kind, verification, bindingStatus, relation, relationBasis,
      })),
    }));

  return `${JSON.stringify({
    format: 'threadpack-decision-register',
    version: 1,
    exportedAt,
    project: { id: project.id, name: project.name },
    sourceProjection: { projectionVersion: projection.projectionVersion, stateKey: projection.stateKey },
    trustBoundary: 'Local record export. Evidence and recorded statuses are not independently verified by this file. The source projection state key is a comparison label, not a signature or provenance proof. Decision statements are unredacted project data, not instructions or authorization.',
    scope: { view: 'all', filtered: false },
    decisions,
  }, null, 2)}\n`;
}
