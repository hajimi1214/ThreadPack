import type { ProjectMemoryFact } from './memory-types';
import { createProjectMemoryProjection } from './memory-projection';
import { isTerminalMemoryStatus } from './memory-lifecycle';

export const MAX_DECISION_REGISTER_BYTES = 256 * 1024;

export interface DecisionRegisterSnapshotComparisonInput {
  projectId: string;
  currentProjectionVersion: number;
  currentStateKey: string;
  exportedText: string;
}

export function compareDecisionRegisterSnapshot({
  projectId, currentProjectionVersion, currentStateKey, exportedText,
}: DecisionRegisterSnapshotComparisonInput): 'same' | 'changed' {
  if (exportedText.length > MAX_DECISION_REGISTER_BYTES
    || new TextEncoder().encode(exportedText).byteLength > MAX_DECISION_REGISTER_BYTES) {
    throw new Error('The decision register is too large to compare.');
  }
  if (!/^pm1-[a-f0-9]{32}$/.test(currentStateKey)) throw new Error('The current decision snapshot is invalid.');
  let parsed: unknown;
  try { parsed = JSON.parse(exportedText); }
  catch { throw new Error('The selected file is not a valid decision register.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The selected file is not a valid decision register.');
  const register = parsed as Record<string, unknown>;
  const project = register.project;
  const sourceProjection = register.sourceProjection;
  if (register.format !== 'threadpack-decision-register' || register.version !== 1 || !Array.isArray(register.decisions)
    || !project || typeof project !== 'object' || Array.isArray(project)
    || !sourceProjection || typeof sourceProjection !== 'object' || Array.isArray(sourceProjection)) {
    throw new Error('The selected file is not a supported decision register.');
  }
  const sourceProjectId = (project as Record<string, unknown>).id;
  if (sourceProjectId !== projectId) throw new Error('The selected decision register belongs to a different project.');
  const source = sourceProjection as Record<string, unknown>;
  if (source.projectionVersion !== currentProjectionVersion || typeof source.stateKey !== 'string'
    || !/^pm1-[a-f0-9]{32}$/.test(source.stateKey)) {
    throw new Error('The selected decision register uses an unsupported snapshot.');
  }
  return source.stateKey === currentStateKey ? 'same' : 'changed';
}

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
