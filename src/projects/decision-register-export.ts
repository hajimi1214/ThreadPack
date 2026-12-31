import type { ProjectMemoryFact } from './memory-types';
import { createProjectMemoryProjection } from './memory-projection';
import { isTerminalMemoryStatus } from './memory-lifecycle';

export const MAX_DECISION_REGISTER_BYTES = 256 * 1024;

export interface DecisionRegisterSnapshotComparisonInput {
  projectId: string;
  currentProjectionVersion: number;
  currentStateKey: string;
  currentDecisions: readonly DecisionRegisterComparisonDecision[];
  exportedText: string;
}

export interface DecisionRegisterComparisonDecision {
  id: string;
  topic: string;
  statement: string;
  lifecycle: 'current' | 'history';
  status: ProjectMemoryFact['status'];
}

export interface DecisionRegisterSnapshotComparison {
  status: 'same' | 'changed';
  projectionStatus: 'same' | 'changed';
  decisionRowsStatus: 'same' | 'changed';
  stateKey: string;
  previousExportedAt?: number;
  addedDecisionCount: number;
  changedDecisionCount: number;
  removedDecisionCount: number;
  details: {
    added: DecisionRegisterChangeDetail[];
    changed: DecisionRegisterChangedDetail[];
    removed: DecisionRegisterChangeDetail[];
  };
}

export interface DecisionRegisterComparisonExportInput {
  projectId: string;
  currentProjectionVersion: number;
  currentStateKey: string;
  comparison: DecisionRegisterSnapshotComparison;
  exportedAt?: number;
}

export interface DecisionRegisterChangeDetail {
  id: string;
  topic: string;
  previousTopic?: string;
}

export interface DecisionRegisterChangedDetail extends DecisionRegisterChangeDetail {
  previousStatement: string;
  statement: string;
  previousStatus: ProjectMemoryFact['status'];
  status: ProjectMemoryFact['status'];
  previousLifecycle: DecisionRegisterComparisonDecision['lifecycle'];
  lifecycle: DecisionRegisterComparisonDecision['lifecycle'];
}

const DECISION_REGISTER_DETAIL_LIMIT = 20;
const DECISION_REGISTER_DETAIL_TEXT_LIMIT = 240;

export function compareDecisionRegisterSnapshot({
  projectId, currentProjectionVersion, currentStateKey, currentDecisions, exportedText,
}: DecisionRegisterSnapshotComparisonInput): DecisionRegisterSnapshotComparison {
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
  const exportedAt = register.exportedAt;
  if (exportedAt !== undefined && (!Number.isSafeInteger(exportedAt)
    || !Number.isFinite(new Date(exportedAt as number).getTime()))) {
    throw new Error('The selected decision register uses an unsupported export time.');
  }
  const source = sourceProjection as Record<string, unknown>;
  if (source.projectionVersion !== currentProjectionVersion || typeof source.stateKey !== 'string'
    || !/^pm1-[a-f0-9]{32}$/.test(source.stateKey)) {
    throw new Error('The selected decision register uses an unsupported snapshot.');
  }
  const currentRows = decisionRows(currentDecisions, 'The current decision snapshot is invalid.');
  const previousRows = decisionRows(register.decisions, 'The selected decision register contains an invalid decision.');
  let addedDecisionCount = 0;
  let changedDecisionCount = 0;
  let removedDecisionCount = 0;
  const details: DecisionRegisterSnapshotComparison['details'] = { added: [], changed: [], removed: [] };
  for (const [id, current] of currentRows) {
    const previous = previousRows.get(id);
    if (!previous) {
      addedDecisionCount++;
      if (details.added.length < DECISION_REGISTER_DETAIL_LIMIT) details.added.push({ id, topic: current.topic });
    } else if (decisionComparisonKey(previous) !== decisionComparisonKey(current)) {
      changedDecisionCount++;
      if (details.changed.length < DECISION_REGISTER_DETAIL_LIMIT) {
        details.changed.push({ id, topic: current.topic,
          ...(previous.topic !== current.topic ? { previousTopic: previous.topic } : {}),
          previousStatement: decisionDetailText(previous.statement), statement: decisionDetailText(current.statement),
          previousStatus: previous.status, status: current.status,
          previousLifecycle: previous.lifecycle, lifecycle: current.lifecycle });
      }
    }
  }
  for (const [id, previous] of previousRows) {
    if (!currentRows.has(id)) {
      removedDecisionCount++;
      if (details.removed.length < DECISION_REGISTER_DETAIL_LIMIT) details.removed.push({ id, topic: previous.topic });
    }
  }
  const projectionStatus = source.stateKey === currentStateKey ? 'same' : 'changed';
  const decisionRowsStatus = addedDecisionCount || changedDecisionCount || removedDecisionCount ? 'changed' : 'same';
  const status = projectionStatus === 'same' && decisionRowsStatus === 'same' ? 'same' : 'changed';
  return { status, projectionStatus, decisionRowsStatus, stateKey: currentStateKey,
    ...(typeof exportedAt === 'number' ? { previousExportedAt: exportedAt } : {}),
    addedDecisionCount, changedDecisionCount, removedDecisionCount, details };
}

export function buildDecisionRegisterComparisonExport({
  projectId, currentProjectionVersion, currentStateKey, comparison, exportedAt = Date.now(),
}: DecisionRegisterComparisonExportInput): string {
  if (typeof projectId !== 'string' || !projectId || projectId.length > 200
    || !Number.isSafeInteger(currentProjectionVersion) || currentProjectionVersion < 1
    || !/^pm1-[a-f0-9]{32}$/.test(currentStateKey) || comparison.stateKey !== currentStateKey
    || (comparison.projectionStatus !== 'same' && comparison.projectionStatus !== 'changed')
    || (comparison.decisionRowsStatus !== 'same' && comparison.decisionRowsStatus !== 'changed')
    || !Number.isSafeInteger(exportedAt) || !Number.isFinite(new Date(exportedAt).getTime())
    || !Number.isSafeInteger(comparison.addedDecisionCount) || comparison.addedDecisionCount < 0
    || !Number.isSafeInteger(comparison.changedDecisionCount) || comparison.changedDecisionCount < 0
    || !Number.isSafeInteger(comparison.removedDecisionCount) || comparison.removedDecisionCount < 0
    || !comparison.details || !Array.isArray(comparison.details.added) || !Array.isArray(comparison.details.changed)
    || !Array.isArray(comparison.details.removed)
    || comparison.details.added.length > DECISION_REGISTER_DETAIL_LIMIT
    || comparison.details.changed.length > DECISION_REGISTER_DETAIL_LIMIT
    || comparison.details.removed.length > DECISION_REGISTER_DETAIL_LIMIT
    || comparison.details.added.length > comparison.addedDecisionCount
    || comparison.details.changed.length > comparison.changedDecisionCount
    || comparison.details.removed.length > comparison.removedDecisionCount
    || comparison.status !== (comparison.projectionStatus === 'same' && comparison.decisionRowsStatus === 'same' ? 'same' : 'changed')
    || comparison.decisionRowsStatus !== (comparison.addedDecisionCount || comparison.changedDecisionCount || comparison.removedDecisionCount ? 'changed' : 'same')) {
    throw new Error('The decision comparison receipt is invalid.');
  }
  const omittedDetailCounts = {
    added: comparison.addedDecisionCount - comparison.details.added.length,
    changed: comparison.changedDecisionCount - comparison.details.changed.length,
    removed: comparison.removedDecisionCount - comparison.details.removed.length,
  };
  return JSON.stringify({
    format: 'threadpack-decision-register-comparison',
    version: 1,
    exportedAt,
    project: { id: projectId },
    sourceProjection: { projectionVersion: currentProjectionVersion, stateKey: currentStateKey },
    comparisonBoundary: 'This local comparison receipt is unverified data, not a signed decision history or proof of either export time.',
    ...(comparison.previousExportedAt !== undefined ? { previousExportedAt: comparison.previousExportedAt } : {}),
    status: comparison.status,
    projectionStatus: comparison.projectionStatus,
    decisionRowsStatus: comparison.decisionRowsStatus,
    counts: {
      added: comparison.addedDecisionCount,
      changed: comparison.changedDecisionCount,
      removed: comparison.removedDecisionCount,
    },
    omittedDetailCounts,
    details: comparison.details,
  }, null, 2) + '\n';
}

const decisionStatuses = new Set<ProjectMemoryFact['status']>([
  'proposed', 'confirmed', 'needs-review', 'rejected', 'superseded', 'expired', 'revoked',
]);

function decisionRows(value: unknown, message: string): Map<string, DecisionRegisterComparisonDecision> {
  if (!Array.isArray(value) || value.length > 10_000) throw new Error(message);
  const rows = new Map<string, DecisionRegisterComparisonDecision>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(message);
    const row = item as Record<string, unknown>;
    if (typeof row.id !== 'string' || !row.id || row.id.length > 200 || rows.has(row.id)
      || typeof row.topic !== 'string' || row.topic.length > 160
      || typeof row.statement !== 'string' || !row.statement || row.statement.length > 4000
      || row.lifecycle !== 'current' && row.lifecycle !== 'history'
      || typeof row.status !== 'string' || !decisionStatuses.has(row.status as ProjectMemoryFact['status'])) {
      throw new Error(message.includes('selected') ? 'The selected decision register contains an invalid or duplicate decision.' : message);
    }
    rows.set(row.id, { id: row.id, topic: row.topic, statement: row.statement,
      lifecycle: row.lifecycle, status: row.status as ProjectMemoryFact['status'] });
  }
  return rows;
}

function decisionComparisonKey(decision: DecisionRegisterComparisonDecision): string {
  return JSON.stringify([decision.topic, decision.statement, decision.lifecycle, decision.status]);
}

function decisionDetailText(value: string): string {
  const segments = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value), item => item.segment);
  return segments.length > DECISION_REGISTER_DETAIL_TEXT_LIMIT
    ? segments.slice(0, DECISION_REGISTER_DETAIL_TEXT_LIMIT - 1).join('') + '…' : value;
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
