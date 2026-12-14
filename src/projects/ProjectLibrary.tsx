import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDownToLine, Check, Clipboard, Clock3, FileJson, FolderPlus, Inbox, Link2, LoaderCircle, RefreshCw, Search, ShieldCheck, Stethoscope, Trash2, Unlink, Upload, X } from 'lucide-react';
import type { TranslationKey } from '../i18n';
import type { Lang } from '../i18n';
import {
  archiveProject, connectSharedProjectBackup, connectSharedProjectInbox, createProject, deleteArchivedProject, deleteProject, disconnectSharedProjectBackup, exportProjectBackup,
  discardInactiveProjectRestoreCheckpoint, getProjectLibraryCounts, getProjectSession, getSharedProjectBackupStatus,
  listArchivedProjects, listInactiveProjectRestoreCheckpoints, listProjectRevisions, listProjects, listProjectSessions,
  claimProjectTask, importSharedProjectUpdates, listProjectTaskClaims, listProjectUpdateProposals, reconnectSharedProjectBackup, reconnectSharedProjectInbox, recoverStaleProjectUpdateReviews, releaseProjectTaskClaim, renewProjectTaskClaim, reviewProjectUpdateProposal,
  editProjectUpdateProposal, preflightProjectBackup, reopenRejectedProjectUpdateProposal, revokeAcceptedProjectUpdate, restoreProjectBackup, restoreProjectRevision,
  PROJECT_DETAILS_CONFLICT_ERROR, readProjectBackupMemoryPreviewEntry, restoreArchivedProject, saveProjectSession, syncSharedProjectBackup, updateProject,
  PROJECT_BACKUP_UNSUPPORTED_VERSION_CODE, PROJECT_SESSION_PAGE_SIZE, PROJECT_UPDATE_REVIEW_NOTE_MAX_LENGTH,
} from './store';
import type { InactiveProjectRestoreCheckpoint, ProjectBackupExportProgress, ProjectBackupPreflightResult, ProjectBackupRestoreProgress, ProjectDetailsSnapshot, ProjectRecord, ProjectRevisionSummary, ProjectSessionInput, ProjectSessionSummary, SharedProjectBackupStatus, SharedProjectFileHandle } from './store';
import type { MemoryCategory, MemoryOrigin, MemoryStatus, ProjectTaskClaim, ProjectUpdateProposal } from './memory-types';
import type { MemoryEvidence } from './memory-types';
import { REJECTED_TOPIC_RECONSIDERATION_REQUIRED } from './memory-lifecycle';
import { filterProjectTaskClaims, filterProjectTaskClaimsByTask, getNextProjectTaskClaimExpiry, getVisibleProjectTaskClaims, isProjectTaskClaimLeaseSeconds, paginateProjectTaskClaims, searchProjectTaskClaims } from './task-claim-view';
import type { ProjectTaskClaimLeaseSeconds } from './task-claim-view';
import { filterProjectUpdateHistory, latestProjectUpdateRejectionNote, paginateProjectUpdateHistory, PROJECT_UPDATE_HISTORY_PAGE_SIZE, searchProjectUpdateHistory } from './proposal-history-view';
import { rebaseProjectDetails } from './project-details-conflict';
import { createSupportReport } from './support-report';
import type { ProjectDiagnosticReport } from './support-report';
import { backupFilenameProjectName } from './backup-filename';
import { readBrowserStorageDiagnostics } from './browser-storage-diagnostics';
import { buildTaskClaimExport, taskClaimHistoryFilename } from './task-claim-export';
import { buildTaskClaimMarkdown } from './task-claim-markdown';
import EvidenceSourceViewer from './EvidenceSourceViewer';
import ProjectMemoryPanel from './ProjectMemoryPanel';
import McpSetupGuide from './McpSetupGuide';
import { APP_VERSION } from '../version';
import { clearSupportEvents, getSupportEventSnapshot, recordSupportEvent, subscribeToSupportEvents } from '../support-event-log';
import type { SupportEventCode } from '../support-event-log';

interface ActiveSession { conversationId: string; title: string; messageCount: number }
type DiagnosticStatus = 'available' | 'unavailable' | 'unsupported';
type PersistenceRequestStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported' | 'error';
type StoragePersistenceCapability = 'supported' | 'unsupported' | 'unavailable';

function storageEstimateNearQuota(usageBytes: number | null, quotaBytes: number | null): boolean {
  return usageBytes !== null && Number.isFinite(usageBytes) && usageBytes >= 0
    && quotaBytes !== null && Number.isFinite(quotaBytes) && quotaBytes > 0
    && usageBytes / quotaBytes >= 0.9;
}

function restoreErrorIsQuotaExceeded(value: unknown, seen = new Set<unknown>()): boolean {
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  const error = value as { name?: unknown; cause?: unknown; errors?: unknown };
  return error.name === 'QuotaExceededError'
    || Array.isArray(error.errors) && error.errors.some(item => restoreErrorIsQuotaExceeded(item, seen))
    || restoreErrorIsQuotaExceeded(error.cause, seen);
}

type BackupPreflightState =
  | { phase: 'scanning'; bytesRead: number }
  | { phase: 'ready'; result: ProjectBackupPreflightResult }
  | { phase: 'failed'; error: string; errorCode?: typeof PROJECT_BACKUP_UNSUPPORTED_VERSION_CODE };
interface BackupCompletionSummary {
  outcome: 'restored' | 'resumed' | 'already-imported';
  projectId: string;
  projectName: string;
  sourceVersion: ProjectBackupPreflightResult['version'];
  targetVersion: ProjectBackupPreflightResult['targetVersion'];
  totalRecords: number;
  recordCounts: ProjectBackupPreflightResult['recordCounts'];
  manifestVerified: boolean;
  completedAt: string;
}
interface RevisionRestoreConfirmation {
  projectId: string;
  sessionId: string;
  sessionTitle: string;
  version: number;
  scopeKey: string;
}
function revisionRestoreKey(projectId: string, sessionId: string, version: number): string {
  return JSON.stringify([projectId, sessionId, version]);
}
function proposalFactTargetKey(proposal: Pick<ProjectUpdateProposal,
  'id' | 'projectId' | 'sessionId' | 'sessionVersion' | 'messageId' | 'evidenceQuote' | 'acceptedFactId'>): string {
  return JSON.stringify([proposal.projectId, proposal.id, proposal.acceptedFactId,
    proposal.sessionId, proposal.sessionVersion, proposal.messageId, proposal.evidenceQuote]);
}
interface ProposalRevokeConfirmation {
  projectId: string;
  proposalId: string;
  acceptedFactId: string;
  snapshotKey: string;
}
interface ProposalReviewFocus extends ProjectSelectionScope {
  proposalId: string;
  decision: 'accepted' | 'rejected';
}
interface ProposalReopenFocus extends ProjectSelectionScope {
  proposalId: string;
}
function proposalHistoryRowKey(projectId: string, proposalId: string): string {
  return JSON.stringify([projectId, proposalId]);
}
interface SessionPageSelection {
  projectId: string;
  query: string;
  page: number;
}
interface SessionPageResult {
  key: string;
  projectId: string;
  query: string;
  sessions: ProjectSessionSummary[];
  total: number;
}
interface ProjectSelectionScope { projectId: string; generation: number }
type ProposalFactTarget = Pick<ProjectUpdateProposal,
  'id' | 'projectId' | 'sessionId' | 'sessionVersion' | 'messageId' | 'evidenceQuote' | 'acceptedFactId' | 'status'> & { targetKey: string };
interface ProposalFactLink { proposalId: string; factId: string; targetKey: string }
type MemoryFactFocusRequest = {
  projectId: string;
  generation: number;
  reloadKey: number;
  requestId: number;
} & ({ kind: 'task'; factId: string }
  | { kind: 'proposal'; factId: string; proposalId: string }
  | { kind: 'rejected-topic'; category: MemoryCategory; normalizedTopic: string });
interface RejectedProposalMemoryNavigation extends ProjectSelectionScope {
  proposalId: string;
  category: MemoryCategory;
  normalizedTopic: string;
}
interface ScopedRead<T> extends ProjectSelectionScope {
  phase: 'loading' | 'ready' | 'failed';
  data?: T;
}
interface ScopedTaskClaimsRead extends ScopedRead<ProjectTaskClaim[]> {
  includeFullHistory: boolean;
}
interface ProjectDetailsDraft {
  values: ProjectDetailsSnapshot;
  baseline: ProjectDetailsSnapshot;
  conflict: boolean;
}
const BACKUP_MEMORY_PREVIEW_PAGE_SIZE = 50;
const EMPTY_PROJECT_UPDATE_PROPOSALS: ProjectUpdateProposal[] = [];
const taskClaimActionLabelKeys: Record<ProjectTaskClaim['action'], TranslationKey> = {
  claimed: 'projectTaskClaimActionClaimed', renewed: 'projectTaskClaimActionRenewed', released: 'projectTaskClaimActionReleased',
};
const taskClaimStateLabelKeys: Record<ProjectTaskClaim['state'], TranslationKey> = {
  active: 'projectTaskClaimActive', released: 'projectTaskClaimReleased', expired: 'projectTaskClaimExpired',
  superseded: 'projectTaskClaimSuperseded', 'task-ineligible': 'projectTaskClaimTaskIneligible',
};
const supportEventLabelKeys: Record<SupportEventCode, TranslationKey> = {
  'runtime.javascript_error': 'projectSupportEventApplicationError',
  'runtime.unhandled_rejection': 'projectSupportEventBackgroundError',
  'workbench.operation_error': 'projectSupportEventWorkbenchError',
  'project_library.operation_error': 'projectSupportEventLibraryError',
  'project_memory.operation_error': 'projectSupportEventMemoryError',
};

function isReleasableTaskClaim(claim: ProjectTaskClaim | undefined): claim is ProjectTaskClaim {
  return !!claim && (claim.state === 'active' || claim.state === 'task-ineligible') && (claim.expiresAt ?? 0) > Date.now();
}

function isAbortError(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'name' in value && value.name === 'AbortError';
}

function normalizeMemoryTopic(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

function proposalRevokeSnapshot(proposal: ProjectUpdateProposal): string {
  // Explicit tuples bind the reviewed content and history without depending on
  // object property order or treating a client-provided fingerprint as trust.
  return JSON.stringify([
    proposal.projectId, proposal.id, proposal.status, proposal.acceptedFactId,
    proposal.category, proposal.taskState, proposal.topic, proposal.statement,
    proposal.evidenceReference, proposal.evidenceQuote, proposal.reviewedAt, proposal.reviewNote,
    proposal.statusHistory.map(entry => [entry.status, entry.changedAt]),
    proposal.auditHistory.map(entry => [entry.action, entry.actor, entry.clientClaim, entry.status, entry.changedAt,
      [entry.snapshot.category, entry.snapshot.taskState, entry.snapshot.topic, entry.snapshot.statement,
        entry.snapshot.evidenceReference, entry.snapshot.evidenceQuote, entry.snapshot.sessionId,
        entry.snapshot.sessionVersion, entry.snapshot.messageId, entry.snapshot.taskId, entry.snapshot.claimId]]),
  ]);
}

function matchesProposalRevoke(proposal: ProjectUpdateProposal, target: ProposalRevokeConfirmation): boolean {
  return proposal.projectId === target.projectId && proposal.id === target.proposalId
    && proposal.status === 'accepted' && proposal.acceptedFactId === target.acceptedFactId
    && proposalRevokeSnapshot(proposal) === target.snapshotKey;
}
function projectDetailsSnapshot(project: ProjectRecord): ProjectDetailsSnapshot {
  return { name: project.name, summary: project.summary, importantNotes: project.importantNotes };
}
interface Props {
  activeSession: ActiveSession | null;
  t: Record<TranslationKey, string>;
  lang: Lang;
  close: () => void;
  readActiveSession: (conversationId: string) => Promise<ProjectSessionInput>;
  openSession: (content: string, filename: string) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
  initialProjectId?: string;
  onSelectedProjectChange?: (projectId: string) => void;
  onSessionSaved?: (projectId: string) => void;
  openMcpSetupGuide?: boolean;
  onMcpSetupGuideHandled?: () => void;
  onCloseAvailabilityChange?: (available: boolean) => void;
}

export default function ProjectLibrary({ activeSession, t, lang, close, readActiveSession, openSession, notify,
  initialProjectId, onSelectedProjectChange, onSessionSaved, openMcpSetupGuide, onMcpSetupGuideHandled,
  onCloseAvailabilityChange }: Props) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<ProjectRecord[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsReadFailed, setProjectsReadFailed] = useState(false);
  const [createdProjectRefreshRetryId, setCreatedProjectRefreshRetryId] = useState('');
  const projectsReadSequence = useRef(0);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [projectSelectionAnnouncement, setProjectSelectionAnnouncement] = useState('');
  const [initialSetupProjectId, setInitialSetupProjectId] = useState('');
  const sharedSetupSection = useRef<HTMLDivElement>(null);
  const initialMcpSetupRequestHandled = useRef(false);
  const selectedProjectIdRef = useRef(selectedProjectId);
  const selectionScopeRef = useRef<ProjectSelectionScope>({ projectId: '', generation: 0 });
  const [selectionGeneration, setSelectionGeneration] = useState(0);
  const sharedStatusRequestRef = useRef(0);
  const taskClaimsRequestRef = useRef(0);
  const taskClaimsFullHistoryRef = useRef(new Set<string>());
  const [coordinationReload, setCoordinationReload] = useState(0);
  const [projectReload, setProjectReload] = useState(0);
  const [query, setQuery] = useState('');
  const [sessionPageSelection, setSessionPageSelection] = useState<SessionPageSelection>({ projectId: '', query: '', page: 0 });
  const [sessionPageResult, setSessionPageResult] = useState<SessionPageResult | null>(null);
  const [sessionReadErrorKey, setSessionReadErrorKey] = useState('');
  const [sessionReadVersion, setSessionReadVersion] = useState(0);
  const [projectSearch, setProjectSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newImportantNotes, setNewImportantNotes] = useState('');
  const [projectName, setProjectName] = useState('');
  const [summary, setSummary] = useState('');
  const [importantNotes, setImportantNotes] = useState('');
  const projectDetailsBaseline = useRef<ProjectDetailsSnapshot | null>(null);
  const projectDetailsBaselineProjectId = useRef('');
  const projectDetailsDrafts = useRef(new Map<string, ProjectDetailsDraft>());
  const projectDetailsNameInput = useRef<HTMLInputElement>(null);
  const projectDetailsSaveButton = useRef<HTMLButtonElement>(null);
  const focusProjectDetailsSaveAfterRebase = useRef(false);
  const [projectDetailsConflict, setProjectDetailsConflict] = useState(false);
  const projectCreateNameInput = useRef<HTMLInputElement>(null);
  const projectSearchInput = useRef<HTMLInputElement>(null);
  const sessionSearchInput = useRef<HTMLInputElement>(null);
  const taskClaimsSearchInput = useRef<HTMLInputElement>(null);
  const taskClaimsHeadingRef = useRef<HTMLHeadingElement>(null);
  const projectCreateDetails = useRef<HTMLDetailsElement>(null);
  const pendingArchiveFocusProjectId = useRef<string | null>(null);
  const archivedRestoreButtons = useRef(new Map<string, HTMLButtonElement>());
  const [historySessionId, setHistorySessionId] = useState('');
  const [historyResult, setHistoryResult] = useState<{ key: string; revisions: ProjectRevisionSummary[] } | null>(null);
  const [historyReadVersion, setHistoryReadVersion] = useState(0);
  const [historyReadErrorKey, setHistoryReadErrorKey] = useState('');
  const [revisionRestoreConfirmation, setRevisionRestoreConfirmation] = useState<RevisionRestoreConfirmation | null>(null);
  const [unavailableRevisionKeys, setUnavailableRevisionKeys] = useState<string[]>([]);
  const revisionRestoreQuestionId = useId();
  const revisionRestoreCancel = useRef<HTMLButtonElement>(null);
  const revisionRestoreHistory = useRef<HTMLDivElement>(null);
  const revisionRestoreTrigger = useRef<HTMLButtonElement | null>(null);
  const restoreRevisionTriggerFocus = useRef(false);
  const revisionRestoreInFlight = useRef(false);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState('');
  const [confirmDeleteArchivedProjectId, setConfirmDeleteArchivedProjectId] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setErrorState] = useState('');
  const setError = useCallback((message: string) => {
    if (message) recordSupportEvent('project_library.operation_error');
    setErrorState(message);
  }, []);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupRestoreError, setBackupRestoreError] = useState('');
  const [backupPreflight, setBackupPreflight] = useState<BackupPreflightState | null>(null);
  const [backupCompletion, setBackupCompletion] = useState<BackupCompletionSummary | null>(null);
  // shortcut: this result lasts only while the library is mounted; lift it if it must survive closing the panel.
  const [backupCompletionVisible, setBackupCompletionVisible] = useState(false);
  const [backupMemoryPreviewPage, setBackupMemoryPreviewPage] = useState(0);
  const [backupRestoreProgress, setBackupRestoreProgress] = useState<ProjectBackupRestoreProgress | null>(null);
  const backupRestoreController = useRef<AbortController | null>(null);
  const [restorePause, setRestorePause] = useState<'pausing' | 'paused' | 'wait-cancelled' | null>(null);
  const [backupExportProgress, setBackupExportProgress] = useState<(ProjectBackupExportProgress & { projectName: string }) | null>(null);
  const backupExportController = useRef<AbortController | null>(null);
  const backupExportCancelRequested = useRef(false);
  const projectLibraryMounted = useRef(true);
  const [inactiveRestoreCheckpoints, setInactiveRestoreCheckpoints] = useState<InactiveProjectRestoreCheckpoint[] | null>(null);
  const [restoreCheckpointConfirmation, setRestoreCheckpointConfirmation] = useState<InactiveProjectRestoreCheckpoint | null>(null);
  const [restoreCheckpointError, setRestoreCheckpointError] = useState('');
  const [restoreCheckpointReadLoading, setRestoreCheckpointReadLoading] = useState(true);
  const [restoreCheckpointReadRetry, setRestoreCheckpointReadRetry] = useState(0);
  const [restoreCheckpointBusy, setRestoreCheckpointBusy] = useState(false);
  const restoreCheckpointConfirmButton = useRef<HTMLButtonElement>(null);
  const restoreCheckpointDiscardTrigger = useRef<HTMLButtonElement | null>(null);
  const requestedRestoreCheckpoint = useRef<InactiveProjectRestoreCheckpoint | null>(null);
  const restoreCheckpointFocusAfterClose = useRef<'trigger' | 'backup' | null>(null);
  const [diagnosticReport, setDiagnosticReport] = useState<ProjectDiagnosticReport | null>(null);
  const diagnosticHeading = useRef<HTMLHeadingElement>(null);
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  const diagnosticsInFlight = useRef(false);
  const [persistenceRequestStatus, setPersistenceRequestStatus] = useState<PersistenceRequestStatus>('idle');
  const persistenceRequestInFlight = useRef(false);
  const persistenceRequestSequence = useRef(0);
  const persistenceRequestMounted = useRef(true);
  const [supportIssueSummary, setSupportIssueSummary] = useState('');
  const [supportReproductionSteps, setSupportReproductionSteps] = useState('');
  const [supportReportDownloadFailed, setSupportReportDownloadFailed] = useState(false);
  const [supportReportCopyState, setSupportReportCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const supportReportPreview = useRef<HTMLDetailsElement>(null);
  const supportReportOutput = useRef<HTMLPreElement>(null);
  const [runtimeEvents, setRuntimeEvents] = useState(getSupportEventSnapshot);
  const supportReport = useMemo(() => diagnosticReport && createSupportReport({
    diagnostics: { ...diagnosticReport, runtimeEvents },
    issueSummary: supportIssueSummary,
    reproductionSteps: supportReproductionSteps,
    threadpackVersion: APP_VERSION,
    userAgent: navigator.userAgent,
    secureContext: window.isSecureContext,
    generatedAt: new Date().toISOString(),
  }), [diagnosticReport, runtimeEvents, supportIssueSummary, supportReproductionSteps]);
  const supportReportJson = supportReport ? JSON.stringify(supportReport, null, 2) : '';
  useEffect(() => setSupportReportCopyState('idle'), [supportReportJson]);
  const [sharedStatusRead, setSharedStatusRead] = useState<ScopedRead<SharedProjectBackupStatus> | null>(null);
  const [proposalSnapshot, setProposalSnapshot] = useState<(ProjectSelectionScope & { proposals: ProjectUpdateProposal[] }) | null>(null);
  const [proposalReadFailureScope, setProposalReadFailureScope] = useState('');
  const [proposalHistorySearch, setProposalHistorySearch] = useState<{ scope: string; query: string } | null>(null);
  const [proposalHistoryStatus, setProposalHistoryStatus] = useState<{ scope: string; status: ProjectUpdateProposal['status'] | 'all' } | null>(null);
  const [proposalHistoryPageSelection, setProposalHistoryPageSelection] = useState<{ scope: string; page: number } | null>(null);
  const [proposalRevokeConfirmation, setProposalRevokeConfirmation] = useState<ProposalRevokeConfirmation | null>(null);
  const proposalRevokeQuestionId = useId();
  const proposalRevokeCancel = useRef<HTMLButtonElement>(null);
  const proposalRevokeTrigger = useRef<{ projectId: string; proposalId: string; element: HTMLButtonElement } | null>(null);
  const proposalReviewFocus = useRef<ProposalReviewFocus | null>(null);
  const proposalReopenFocus = useRef<ProposalReopenFocus | null>(null);
  const proposalHistoryRows = useRef(new Map<string, HTMLElement>());
  const proposalPendingRows = useRef(new Map<string, HTMLElement>());
  const proposalHistorySearchInput = useRef<HTMLInputElement>(null);
  const restoreProposalRevokeFocus = useRef(false);
  const proposalRevokeInFlight = useRef(false);
  const [taskClaimsRead, setTaskClaimsRead] = useState<ScopedTaskClaimsRead | null>(null);
  const [taskClaimsMarkdownFallback, setTaskClaimsMarkdownFallback] = useState<{
    scope: string; read: ScopedTaskClaimsRead; contents: string;
  } | null>(null);
  const taskClaimsMarkdownFallbackOutput = useRef<HTMLTextAreaElement>(null);
  const taskClaimsMarkdownCopySequence = useRef(0);
  const [taskClaimsActiveOnlyProjectIds, setTaskClaimsActiveOnlyProjectIds] = useState<Set<string>>(() => new Set());
  const [taskClaimsFullHistoryProjectIds, setTaskClaimsFullHistoryProjectIds] = useState<Set<string>>(() => new Set());
  const [taskClaimLeaseSeconds, setTaskClaimLeaseSeconds] = useState<ProjectTaskClaimLeaseSeconds>(300);
  const [taskClaimsSearch, setTaskClaimsSearch] = useState<{ projectId: string; query: string } | null>(null);
  const [taskClaimsStateFilter, setTaskClaimsStateFilter] = useState<{ projectId: string; state: ProjectTaskClaim['state'] | 'all' } | null>(null);
  const [taskClaimsTaskFilter, setTaskClaimsTaskFilterState] = useState<{ projectId: string; generation: number; taskId: string } | null>(null);
  const taskClaimsTaskFilterRef = useRef(taskClaimsTaskFilter);
  function updateTaskClaimsTaskFilter(next: typeof taskClaimsTaskFilter) {
    taskClaimsTaskFilterRef.current = next;
    setTaskClaimsTaskFilterState(next);
  }
  const [taskMemoryFactIndex, setTaskMemoryFactIndex] = useState<{
    projectId: string; generation: number; reloadKey: number; taskIds: string[] | null;
    proposalFactLinks: ProposalFactLink[] | null;
  } | null>(null);
  const [taskClaimsPageSelection, setTaskClaimsPageSelection] = useState<{ scope: string; page: number } | null>(null);
  const [taskMemoryFocusRequest, setTaskMemoryFocusRequest] = useState<MemoryFactFocusRequest | null>(null);
  const taskMemoryFocusSequence = useRef(0);
  const [rejectedProposalMemoryNavigation, setRejectedProposalMemoryNavigation] = useState<RejectedProposalMemoryNavigation | null>(null);
  const [taskWorkbenchRequest, setTaskWorkbenchRequest] = useState<{ projectId: string; requestId: number } | null>(null);
  const taskWorkbenchSequence = useRef(0);
  const [claimReleaseConfirmation, setClaimReleaseConfirmation] = useState<ProjectTaskClaim | null>(null);
  const claimReleaseConfirmButton = useRef<HTMLButtonElement>(null);
  const claimReleaseOrigin = useRef<HTMLButtonElement | null>(null);
  const claimReleaseFallback = useRef<HTMLElement | null>(null);
  const [editingProposalId, setEditingProposalId] = useState('');
  const [editingProposalTopic, setEditingProposalTopic] = useState('');
  const [editingProposalStatement, setEditingProposalStatement] = useState('');
  const [editingProposalCategory, setEditingProposalCategory] = useState<ProjectUpdateProposal['category']>('decision');
  const [editingProposalTaskState, setEditingProposalTaskState] = useState<ProjectUpdateProposal['taskState']>('unclear');
  const [editingProposalEvidence, setEditingProposalEvidence] = useState('');
  const [editingProposalQuote, setEditingProposalQuote] = useState('');
  const [proposalRejection, setProposalRejection] = useState<{ projectId: string; proposalId: string; note: string } | null>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const backupImportButton = useRef<HTMLButtonElement>(null);
  const backupImportHeading = useRef<HTMLHeadingElement>(null);
  const backupPreflightController = useRef<AbortController | null>(null);
  const selectedProject = projects.find(project => project.id === selectedProjectId) ?? null;
  const taskClaimSyncing = busy === 'task-claim-create' || busy === 'task-claim-renew' || busy === 'task-claim-release';
  const projectDetailsBaselineForSelected = selectedProject && projectDetailsBaselineProjectId.current === selectedProject.id
    ? projectDetailsBaseline.current : null;
  const projectDetailsChanged = !!projectDetailsBaselineForSelected
    && (projectDetailsBaselineForSelected.name !== projectName
      || projectDetailsBaselineForSelected.summary !== summary
      || projectDetailsBaselineForSelected.importantNotes !== importantNotes);
  const projectDetailsDraftForSelected = selectedProject ? projectDetailsDrafts.current.get(selectedProject.id) : undefined;
  const projectDetailsConflictFieldLabels = {
    name: t.projectName, summary: t.projectStatus, importantNotes: t.projectImportantNotes,
  };
  const projectDetailsConflictFields = projectDetailsConflict && selectedProject && projectDetailsDraftForSelected?.conflict
    ? rebaseProjectDetails({ baseline: projectDetailsDraftForSelected.baseline, draft: projectDetailsDraftForSelected.values,
      latest: projectDetailsSnapshot(selectedProject) }).conflictFields
    : [];

  useEffect(() => {
    if (projectDetailsConflict || !focusProjectDetailsSaveAfterRebase.current) return;
    focusProjectDetailsSaveAfterRebase.current = false;
    const saveButton = projectDetailsSaveButton.current;
    if (saveButton && !saveButton.disabled) saveButton.focus();
    else projectDetailsNameInput.current?.focus();
  }, [projectDetailsConflict, projectDetailsChanged]);
  const sharedStatusRecord = sharedStatusRead?.projectId === selectedProjectId
    && sharedStatusRead.generation === selectionGeneration ? sharedStatusRead : null;
  const sharedStatus = sharedStatusRecord?.phase === 'ready' ? sharedStatusRecord.data : undefined;
  const taskClaimsFullHistory = !!selectedProjectId && taskClaimsFullHistoryProjectIds.has(selectedProjectId);
  const taskClaimsRecord = taskClaimsRead?.projectId === selectedProjectId
    && taskClaimsRead.generation === selectionGeneration
    && taskClaimsRead.includeFullHistory === taskClaimsFullHistory ? taskClaimsRead : null;
  const taskClaims = taskClaimsRecord?.phase === 'ready' ? taskClaimsRecord.data ?? [] : [];
  const taskClaimsActiveOnly = !!selectedProjectId && taskClaimsActiveOnlyProjectIds.has(selectedProjectId);
  const taskClaimsQuery = taskClaimsSearch?.projectId === selectedProjectId ? taskClaimsSearch.query : '';
  const taskClaimsState = taskClaimsStateFilter?.projectId === selectedProjectId ? taskClaimsStateFilter.state : 'all';
  const taskClaimsTaskId = taskClaimsTaskFilter?.projectId === selectedProjectId
    && taskClaimsTaskFilter.generation === selectionGeneration ? taskClaimsTaskFilter.taskId : '';
  const currentTaskMemoryFactIds = taskMemoryFactIndex?.projectId === selectedProjectId
    && taskMemoryFactIndex.generation === selectionGeneration && taskMemoryFactIndex.reloadKey === projectReload
    ? taskMemoryFactIndex.taskIds : null;
  const currentProposalFactLinks = taskMemoryFactIndex?.projectId === selectedProjectId
    && taskMemoryFactIndex.generation === selectionGeneration && taskMemoryFactIndex.reloadKey === projectReload
    ? taskMemoryFactIndex.proposalFactLinks : null;
  const visibleTaskClaims = searchProjectTaskClaims(
    filterProjectTaskClaims(getVisibleProjectTaskClaims(taskClaimsTaskId
      ? filterProjectTaskClaimsByTask(taskClaims, taskClaimsTaskId) : taskClaims, taskClaimsActiveOnly, Date.now()), taskClaimsState), taskClaimsQuery, lang);
  const taskClaimsFilteredView = !!taskClaimsTaskId || taskClaimsActiveOnly || taskClaimsState !== 'all' || !!taskClaimsQuery.trim();
  const taskClaimsPageScope = JSON.stringify([selectedProjectId, taskClaimsFullHistory, taskClaimsActiveOnly, taskClaimsState, taskClaimsQuery, taskClaimsTaskId]);
  const taskClaimsMarkdownScope = JSON.stringify([selectionGeneration, taskClaimsPageScope]);
  const taskClaimsMarkdownScopeRef = useRef(taskClaimsMarkdownScope);
  taskClaimsMarkdownScopeRef.current = taskClaimsMarkdownScope;
  useLayoutEffect(() => {
    if (!taskClaimsMarkdownFallback) return;
    if (taskClaimsMarkdownFallback.scope !== taskClaimsMarkdownScope || taskClaimsMarkdownFallback.read !== taskClaimsRecord) {
      setTaskClaimsMarkdownFallback(null);
      return;
    }
    const output = taskClaimsMarkdownFallbackOutput.current;
    output?.focus();
    output?.select();
  }, [taskClaimsMarkdownFallback, taskClaimsMarkdownScope, taskClaimsRecord]);
  const requestedTaskClaimsPage = taskClaimsPageSelection?.scope === taskClaimsPageScope ? taskClaimsPageSelection.page : 0;
  const taskClaimsPage = paginateProjectTaskClaims(visibleTaskClaims, requestedTaskClaimsPage);
  const handleTaskMemoryFocusHandled = useCallback((requestId: number) => {
    setTaskMemoryFocusRequest(current => current?.projectId === selectedProjectId && current.requestId === requestId ? null : current);
  }, [selectedProjectId]);
  const handleTaskMemoryFactIdsChange = useCallback((projectId: string, generation: number, reloadKey: number,
    index: { taskIds: string[]; proposalFactLinks: ProposalFactLink[] } | null) => {
    if (selectionScopeRef.current.projectId !== projectId || selectionScopeRef.current.generation !== generation
      || projectReload !== reloadKey) return;
    setTaskMemoryFactIndex({ projectId, generation, reloadKey, taskIds: index?.taskIds ?? null,
      proposalFactLinks: index?.proposalFactLinks ?? null });
  }, [projectReload]);
  const openTaskWorkbench = useCallback(() => {
    if (!selectedProjectId) return;
    setTaskWorkbenchRequest({ projectId: selectedProjectId, requestId: ++taskWorkbenchSequence.current });
  }, [selectedProjectId]);
  const handleTaskWorkbenchHandled = useCallback((requestId: number) => {
    setTaskWorkbenchRequest(current => current?.projectId === selectedProjectId && current.requestId === requestId ? null : current);
  }, [selectedProjectId]);
  const taskClaimsLoading = !!selectedProjectId && (!taskClaimsRecord || taskClaimsRecord.phase === 'loading');
  const canReleaseTaskClaims = !!sharedStatus?.connected && ['current', 'out-of-date'].includes(sharedStatus.state);

  function focusProposalMemoryFact(proposal: ProjectUpdateProposal) {
    const scope = selectionScopeRef.current;
    if (!selectedProject || selectedProject.id !== selectedProjectId || proposal.projectId !== selectedProject.id
      || scope.projectId !== selectedProject.id || scope.generation !== selectionGeneration
      || (proposal.status !== 'accepted' && proposal.status !== 'revoked') || !proposal.acceptedFactId
      || !currentProposalFactLinks?.some(link => link.proposalId === proposal.id && link.factId === proposal.acceptedFactId
        && link.targetKey === proposalFactTargetKey(proposal))) return;
    setTaskMemoryFocusRequest({ kind: 'proposal', projectId: selectedProject.id, generation: selectionGeneration,
      reloadKey: projectReload, proposalId: proposal.id, factId: proposal.acceptedFactId,
      requestId: ++taskMemoryFocusSequence.current });
  }

  function focusRejectedMemoryForProposal(target: RejectedProposalMemoryNavigation) {
    if (busy || selectedProjectIdRef.current !== target.projectId || !currentSelection(target)
      || !scopedProposals.some(proposal => proposal.projectId === target.projectId
        && proposal.id === target.proposalId && proposal.status === 'pending')) return;
    setTaskMemoryFocusRequest({ kind: 'rejected-topic', projectId: target.projectId, generation: target.generation,
      reloadKey: projectReload, category: target.category, normalizedTopic: target.normalizedTopic,
      requestId: ++taskMemoryFocusSequence.current });
    setRejectedProposalMemoryNavigation(null);
    setError('');
  }

  useEffect(() => {
    if (!selectedProjectId) return;
    const now = Date.now();
    const nextExpiry = getNextProjectTaskClaimExpiry(taskClaims, now);
    if (nextExpiry === null) return;
    const scope = { projectId: selectedProjectId, generation: selectionGeneration };
    const delay = Math.min(Math.max(1, nextExpiry - now + 1), 2_147_483_647);
    const timer = window.setTimeout(() => { void refreshTaskClaims(scope).catch(() => {}); }, delay);
    return () => window.clearTimeout(timer);
  }, [selectedProjectId, selectionGeneration, taskClaims]);

  const scopedProposals = proposalSnapshot?.projectId === selectedProjectId && proposalSnapshot.generation === selectionGeneration
    && proposalReadFailureScope !== JSON.stringify([selectedProjectId, selectionGeneration])
    ? proposalSnapshot.proposals : EMPTY_PROJECT_UPDATE_PROPOSALS;
  const proposalFactTargets = useMemo<ProposalFactTarget[]>(() => scopedProposals
    .filter(proposal => (proposal.status === 'accepted' || proposal.status === 'revoked') && !!proposal.acceptedFactId)
    .map(({ id, projectId, sessionId, sessionVersion, messageId, evidenceQuote, acceptedFactId, status }) => ({
      id, projectId, sessionId, sessionVersion, messageId, evidenceQuote, acceptedFactId, status,
      targetKey: proposalFactTargetKey({ id, projectId, sessionId, sessionVersion, messageId, evidenceQuote, acceptedFactId }),
    })), [scopedProposals]);
  const proposalReadFailed = proposalReadFailureScope === JSON.stringify([selectedProjectId, selectionGeneration]);
  const proposalHistoryScope = JSON.stringify([selectedProjectId, selectionGeneration]);
  const proposalHistoryQuery = proposalHistorySearch?.scope === proposalHistoryScope ? proposalHistorySearch.query : '';
  const proposalHistoryStatusFilter = proposalHistoryStatus?.scope === proposalHistoryScope ? proposalHistoryStatus.status : 'all';
  const proposalHistoryPageScope = JSON.stringify([proposalHistoryScope, lang, proposalHistoryQuery, proposalHistoryStatusFilter]);
  const proposalHistoryRowsAll = useMemo(() => scopedProposals.filter(proposal => proposal.status !== 'pending' && proposal.status !== 'reviewing'), [scopedProposals]);
  const proposalHistoryActionLabels = {
    submitted: t.projectUpdateSubmitted, 'review-started': t.projectUpdateReviewStarted, edited: t.projectUpdateEdited,
    accepted: t.projectUpdateAccept, rejected: t.projectUpdateReject, revoked: t.projectUpdateRevocation,
    'review-reopened': t.projectUpdateReopened,
  };
  const proposalHistoryStatusLabels = {
    accepted: t.projectUpdateHistoryFilterAccepted, rejected: t.projectUpdateHistoryFilterRejected,
    revoked: t.projectUpdateHistoryFilterRevoked, pending: t.projectUpdatePending, reviewing: t.projectUpdateReviewStarted,
  };
  const proposalHistoryMatches = useMemo(() => searchProjectUpdateHistory(filterProjectUpdateHistory(scopedProposals, proposalHistoryStatusFilter), proposalHistoryQuery, lang, {
    actions: proposalHistoryActionLabels, actorUser: t.projectUpdateActorUser, actorClient: t.projectUpdateActorClient,
    statuses: proposalHistoryStatusLabels,
  }), [scopedProposals, proposalHistoryQuery, lang, t.projectUpdateActorUser, t.projectUpdateActorClient,
    t.projectUpdateHistoryFilterAccepted, t.projectUpdateHistoryFilterRejected, t.projectUpdateHistoryFilterRevoked,
    proposalHistoryStatusFilter,
    t.projectUpdateSubmitted, t.projectUpdateReviewStarted, t.projectUpdateEdited, t.projectUpdateAccept,
    t.projectUpdateReject, t.projectUpdateRevocation, t.projectUpdateReopened]);
  const requestedProposalHistoryPage = proposalHistoryPageSelection?.scope === proposalHistoryPageScope
    ? proposalHistoryPageSelection.page : 0;
  const proposalHistoryPage = paginateProjectUpdateHistory(proposalHistoryMatches, requestedProposalHistoryPage);
  const proposalRevokeTarget = proposalRevokeConfirmation?.projectId === selectedProjectId
    ? scopedProposals.find(proposal => matchesProposalRevoke(proposal, proposalRevokeConfirmation)) : undefined;
  const proposalRevokeVisible = !!proposalRevokeTarget;
  const firstProjectSetup = !projectsLoading && !projectsReadFailed && projects.length === 0 && archivedProjects.length === 0;
  const projectNameQuery = projectSearch.trim().normalize('NFKC').toLocaleLowerCase(lang);
  const normalizeProjectSearchValue = (value: string) => value.trim().normalize('NFKC').toLocaleLowerCase(lang);
  const projectIdsByName = useMemo(() => {
    const ids = new Map<string, string[]>();
    for (const project of [...projects, ...archivedProjects]) {
      const name = normalizeProjectSearchValue(project.name);
      const sameNameIds = ids.get(name);
      if (sameNameIds) sameNameIds.push(project.id);
      else ids.set(name, [project.id]);
    }
    return ids;
  }, [projects, archivedProjects, lang]);
  const projectIdSuffix = (project: ProjectRecord) => {
    const ids = projectIdsByName.get(normalizeProjectSearchValue(project.name)) ?? [];
    if (ids.length < 2) return '';
    let length = Math.min(8, project.id.length);
    while (length < project.id.length && ids.some(id => id !== project.id && id.slice(0, length) === project.id.slice(0, length))) length++;
    return `${t.projectLibraryIdLabel}: ${project.id.slice(0, length)}`;
  };
  const visibleProjects = projectNameQuery
    ? projects.filter(project => normalizeProjectSearchValue(project.name).includes(projectNameQuery)
      || normalizeProjectSearchValue(project.id).includes(projectNameQuery)
      || normalizeProjectSearchValue(project.summary).includes(projectNameQuery)
      || normalizeProjectSearchValue(project.importantNotes).includes(projectNameQuery))
    : projects;
  const visibleArchivedProjects = projectNameQuery
    ? archivedProjects.filter(project => normalizeProjectSearchValue(project.name).includes(projectNameQuery)
      || normalizeProjectSearchValue(project.id).includes(projectNameQuery)
      || normalizeProjectSearchValue(project.summary).includes(projectNameQuery)
      || normalizeProjectSearchValue(project.importantNotes).includes(projectNameQuery))
    : archivedProjects;
  const pinnedSelectedProject = projectNameQuery && selectedProject
    && !visibleProjects.some(project => project.id === selectedProject.id) ? selectedProject : null;
  const projectGridClass = projectsLoading || projects.length > 0
    ? 'project-library-grid'
    : archivedProjects.length > 0 ? 'project-library-grid archived-only' : 'project-library-grid first-project-empty';
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }), [lang]);
  const numberFormatter = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  // Scope the requested page and its result separately: a scope change must not
  // render old rows or claim the next page has loaded before its read completes.
  const sessionPage = sessionPageSelection.projectId === selectedProjectId && sessionPageSelection.query === query
    ? sessionPageSelection.page : 0;
  const sessionScopeKey = JSON.stringify([selectedProjectId, query, sessionPage]);
  const sessionReadKey = JSON.stringify([sessionScopeKey, projectReload, sessionReadVersion]);
  const sessionsReady = sessionPageResult?.key === sessionReadKey;
  const sessions = sessionsReady ? sessionPageResult.sessions : [];
  const sessionTotal = sessionsReady ? sessionPageResult.total : 0;
  const sessionsFailed = sessionReadErrorKey === sessionReadKey;
  const sessionsLoading = !!selectedProjectId && !sessionsReady && !sessionsFailed;
  const sessionPageCount = Math.max(1, Math.ceil(sessionTotal / PROJECT_SESSION_PAGE_SIZE));
  const sessionNavigationVisible = sessionPage > 0 || sessionPageResult?.projectId === selectedProjectId
    && sessionPageResult.query === query && sessionPageResult.total > PROJECT_SESSION_PAGE_SIZE;
  const historyVisible = sessionsReady && sessions.some(session => session.id === historySessionId);
  const historyReadKey = JSON.stringify([sessionReadKey, historySessionId, historyReadVersion]);
  const historyReady = historyResult?.key === historyReadKey;
  const historyFailed = historyReadErrorKey === historyReadKey;
  const historyLoading = historyVisible && !historyReady && !historyFailed;
  const history = historyResult?.key === historyReadKey ? historyResult.revisions : [];
  const storagePersistenceCapabilityStatus = storagePersistenceCapability();
  const storagePersistenceSupported = storagePersistenceCapabilityStatus === 'supported';

  useLayoutEffect(() => { selectedProjectIdRef.current = selectedProjectId; }, [selectedProjectId]);

  useEffect(() => {
    if (!proposalRevokeConfirmation || proposalRevokeTarget) return;
    setProposalRevokeConfirmation(null);
    proposalRevokeTrigger.current = null;
    restoreProposalRevokeFocus.current = false;
  }, [proposalRevokeConfirmation, proposalRevokeTarget]);

  useEffect(() => {
    setTaskClaimsPageSelection(current => current?.scope === taskClaimsPageScope
      ? current : { scope: taskClaimsPageScope, page: 0 });
  }, [taskClaimsPageScope]);

  useEffect(() => {
    if (taskClaimsRecord?.phase !== 'ready' || taskClaimsPageSelection?.scope !== taskClaimsPageScope
      || taskClaimsPageSelection.page === taskClaimsPage.page) return;
    setTaskClaimsPageSelection({ scope: taskClaimsPageScope, page: taskClaimsPage.page });
  }, [taskClaimsPage.page, taskClaimsPageScope, taskClaimsPageSelection, taskClaimsRecord?.phase]);

  useEffect(() => {
    if (!taskClaimsTaskId || taskClaimsTaskFilter?.generation !== selectionGeneration) return;
    taskClaimsHeadingRef.current?.scrollIntoView({ block: 'nearest' });
    taskClaimsHeadingRef.current?.focus({ preventScroll: true });
  }, [selectedProjectId, selectionGeneration, taskClaimsRecord?.phase, taskClaimsTaskFilter, taskClaimsTaskId]);

  useEffect(() => {
    setProposalHistoryPageSelection(current => current?.scope === proposalHistoryPageScope
      && current.page === proposalHistoryPage.page ? current : { scope: proposalHistoryPageScope, page: proposalHistoryPage.page });
  }, [proposalHistoryPage.page, proposalHistoryPageScope]);

  useLayoutEffect(() => {
    if (busy) return;
    if (proposalRevokeVisible) proposalRevokeCancel.current?.focus();
    else if (restoreProposalRevokeFocus.current) {
      const trigger = proposalRevokeTrigger.current;
      if (trigger?.projectId === selectedProjectId) {
        const target = trigger.element.isConnected ? trigger.element : proposalHistoryRows.current.get(proposalHistoryRowKey(trigger.projectId, trigger.proposalId));
        target?.focus();
      }
      proposalRevokeTrigger.current = null;
    }
    restoreProposalRevokeFocus.current = false;
  }, [busy, proposalRevokeConfirmation, proposalRevokeVisible, selectedProjectId]);

  useLayoutEffect(() => {
    const pending = proposalReviewFocus.current;
    if (!pending) return;
    if (pending.projectId !== selectedProjectId || pending.generation !== selectionGeneration || !currentSelection(pending)) {
      proposalReviewFocus.current = null;
      return;
    }
    if (busy || proposalReadFailed || proposalSnapshot?.projectId !== pending.projectId || proposalSnapshot.generation !== pending.generation) return;
    const reviewed = proposalSnapshot.proposals.find(proposal => proposal.projectId === pending.projectId && proposal.id === pending.proposalId);
    if (reviewed?.status !== pending.decision
      || !reviewed.auditHistory.some(entry => entry.action === pending.decision && entry.status === pending.decision)) {
      proposalReviewFocus.current = null;
      return;
    }
    const reviewedIndex = proposalHistoryMatches.findIndex(proposal => proposal.projectId === pending.projectId && proposal.id === pending.proposalId);
    if (reviewedIndex < 0 && (proposalHistoryQuery || proposalHistoryStatusFilter !== 'all')) {
      setProposalHistorySearch({ scope: proposalHistoryScope, query: '' });
      setProposalHistoryStatus({ scope: proposalHistoryScope, status: 'all' });
      setProposalHistoryPageSelection({ scope: JSON.stringify([proposalHistoryScope, lang, '', 'all']), page: 0 });
      return;
    }
    if (reviewedIndex < 0) { proposalReviewFocus.current = null; return; }
    const requestedPage = Math.floor(reviewedIndex / PROJECT_UPDATE_HISTORY_PAGE_SIZE);
    if (proposalHistoryPage.page !== requestedPage) {
      setProposalHistoryPageSelection({ scope: proposalHistoryPageScope, page: requestedPage });
      return;
    }
    const row = proposalHistoryRows.current.get(proposalHistoryRowKey(pending.projectId, pending.proposalId));
    if (!row?.isConnected) return;
    proposalReviewFocus.current = null;
    row.focus();
  }, [busy, lang, proposalHistoryMatches, proposalHistoryPage.page, proposalHistoryPageScope, proposalHistoryQuery,
    proposalHistoryScope, proposalHistoryStatusFilter, proposalReadFailed, proposalSnapshot, selectedProjectId, selectionGeneration]);

  useLayoutEffect(() => {
    const pending = proposalReopenFocus.current;
    if (!pending) return;
    if (pending.projectId !== selectedProjectId || pending.generation !== selectionGeneration || !currentSelection(pending)) {
      proposalReopenFocus.current = null;
      return;
    }
    if (busy || proposalReadFailed || proposalSnapshot?.projectId !== pending.projectId
      || proposalSnapshot.generation !== pending.generation) return;
    const reopened = proposalSnapshot.proposals.find(proposal => proposal.projectId === pending.projectId
      && proposal.id === pending.proposalId);
    if (reopened?.status !== 'pending') {
      proposalReopenFocus.current = null;
      return;
    }
    const row = proposalPendingRows.current.get(proposalHistoryRowKey(pending.projectId, pending.proposalId));
    if (!row?.isConnected) return;
    proposalReopenFocus.current = null;
    row.focus();
  }, [busy, proposalReadFailed, proposalSnapshot, selectedProjectId, selectionGeneration]);

  useEffect(() => () => backupPreflightController.current?.abort(), []);
  useEffect(() => {
    projectLibraryMounted.current = true;
    return () => {
      projectLibraryMounted.current = false;
      backupExportController.current?.abort();
      backupExportController.current = null;
    };
  }, []);
  useEffect(() => () => onCloseAvailabilityChange?.(true), [onCloseAvailabilityChange]);
  useEffect(() => subscribeToSupportEvents(() => setRuntimeEvents(getSupportEventSnapshot())), []);
  useEffect(() => {
    persistenceRequestMounted.current = true;
    return () => {
      persistenceRequestMounted.current = false;
      ++persistenceRequestSequence.current;
    };
  }, []);

  function startBackupPreflight(file: File) {
    backupPreflightController.current?.abort();
    const controller = new AbortController();
    backupPreflightController.current = controller;
    setBackupMemoryPreviewPage(0);
    setBackupPreflight({ phase: 'scanning', bytesRead: 0 });
    let lastProgressPercent = -1;
    void preflightProjectBackup(file, async progress => {
      if (backupPreflightController.current !== controller) return;
      const percent = progress.totalBytes > 0 ? Math.floor(progress.bytesRead / progress.totalBytes * 100) : 0;
      if (percent === lastProgressPercent) return;
      lastProgressPercent = percent;
      setBackupPreflight({ phase: 'scanning', bytesRead: progress.bytesRead });
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }, controller.signal)
      .then(result => {
        if (backupPreflightController.current === controller) setBackupPreflight({ phase: 'ready', result });
      })
      .catch(value => {
        if (backupPreflightController.current === controller && (value as Error).name !== 'AbortError') {
          recordSupportEvent('project_library.operation_error');
          const error = value instanceof Error ? value : null;
          const errorCode = error && 'code' in error && error.code === PROJECT_BACKUP_UNSUPPORTED_VERSION_CODE
            ? PROJECT_BACKUP_UNSUPPORTED_VERSION_CODE : undefined;
          setBackupPreflight({ phase: 'failed', error: error?.message ?? t.projectBackupPreflightFailed,
            ...(errorCode ? { errorCode } : {}) });
        }
      })
      .finally(() => {
        if (backupPreflightController.current === controller) backupPreflightController.current = null;
      });
  }

  function selectBackupFile(file: File | null) {
    if (!file) return;
    setRestorePause(null);
    setBackupCompletionVisible(false);
    setBackupFile(file);
    setBackupRestoreError('');
    setBackupRestoreProgress(null);
    setBackupMemoryPreviewPage(0);
    setError('');
    startBackupPreflight(file);
  }

  function clearBackupSelection() {
    setRestorePause(null);
    requestedRestoreCheckpoint.current = null;
    backupPreflightController.current?.abort();
    backupPreflightController.current = null;
    setBackupFile(null);
    setBackupPreflight(null);
    setBackupRestoreError('');
    setBackupRestoreProgress(null);
    setBackupMemoryPreviewPage(0);
    setError('');
  }

  function openBackupPicker(resumeCheckpoint?: InactiveProjectRestoreCheckpoint) {
    requestedRestoreCheckpoint.current = resumeCheckpoint ?? null;
    backupInput.current?.click();
  }
  function supportsLocalFilePicker(pickerName: 'showSaveFilePicker' | 'showOpenFilePicker') {
    const pickerWindow = window as Window & { showSaveFilePicker?: unknown; showOpenFilePicker?: unknown };
    const handleConstructor = (globalThis as typeof globalThis & {
      FileSystemFileHandle?: { prototype?: Record<string, unknown> };
    }).FileSystemFileHandle;
    const handlePrototype = handleConstructor?.prototype;
    return window.isSecureContext && typeof pickerWindow[pickerName] === 'function'
      && typeof handlePrototype?.getFile === 'function'
      && typeof handlePrototype.createWritable === 'function'
      && typeof handlePrototype.queryPermission === 'function'
      && typeof handlePrototype.requestPermission === 'function';
  }
  const sharedFileAvailable = supportsLocalFilePicker('showSaveFilePicker');
  const inboxFileAvailable = supportsLocalFilePicker('showOpenFilePicker');

  function currentSelection(scope: ProjectSelectionScope): boolean {
    return selectionScopeRef.current.projectId === scope.projectId
      && selectionScopeRef.current.generation === scope.generation;
  }

  function showProposals(scope: ProjectSelectionScope, proposals: ProjectUpdateProposal[]) {
    if (currentSelection(scope)) {
      setProposalSnapshot({ ...scope, proposals });
    }
  }

  async function retryProposalRead() {
    if (busy || !selectedProjectId || !proposalReadFailed) return;
    const scope = { ...selectionScopeRef.current };
    setBusy('proposal-read');
    setError('');
    try {
      const proposals = await listProjectUpdateProposals(scope.projectId);
      if (!currentSelection(scope)) return;
      showProposals(scope, proposals);
      setProposalReadFailureScope('');
    } catch {
      if (currentSelection(scope)) setProposalReadFailureScope(JSON.stringify([scope.projectId, scope.generation]));
    } finally { setBusy(''); }
  }

  function updateSelectedProject(projectId: string) {
    if (selectionScopeRef.current.projectId !== projectId) {
      setTaskMemoryFocusRequest(null);
      setRejectedProposalMemoryNavigation(null);
      const scope = { projectId, generation: selectionScopeRef.current.generation + 1 };
      // Invalidate reads before the next effect, including a quick A → B → A.
      selectionScopeRef.current = scope;
      selectedProjectIdRef.current = projectId;
      sharedStatusRequestRef.current++;
      taskClaimsRequestRef.current++;
      setSelectionGeneration(scope.generation);
      setError('');
      setConfirmDeleteProjectId('');
      projectDetailsBaseline.current = null;
      projectDetailsBaselineProjectId.current = '';
      setProjectDetailsConflict(false);
      setTaskClaimsSearch(null);
      updateTaskClaimsTaskFilter(null);
      setProposalRejection(null);
    }
    setSelectedProjectId(projectId);
    onSelectedProjectChange?.(projectId);
    setClaimReleaseConfirmation(null);
    claimReleaseOrigin.current = null;
    claimReleaseFallback.current = null;
  }

  function updateTaskClaimsHistoryMode(projectId: string, includeFullHistory: boolean) {
    if (taskClaimsFullHistoryRef.current.has(projectId) === includeFullHistory) return;
    const next = new Set(taskClaimsFullHistoryRef.current);
    if (includeFullHistory) next.add(projectId); else next.delete(projectId);
    taskClaimsFullHistoryRef.current = next;
    setTaskClaimsFullHistoryProjectIds(next);
    if (selectionScopeRef.current.projectId === projectId) {
      taskClaimsRequestRef.current++;
      setTaskClaimsRead({ ...selectionScopeRef.current, includeFullHistory, phase: 'loading' });
    }
  }

  function openTaskClaimHistory(projectId: string, taskId: string) {
    const scope = selectionScopeRef.current;
    if (!taskId || selectedProjectIdRef.current !== projectId || scope.projectId !== projectId) return;
    updateTaskClaimsTaskFilter({ projectId, generation: scope.generation, taskId });
    setTaskClaimsSearch({ projectId, query: '' });
    setTaskClaimsStateFilter({ projectId, state: 'all' });
    setTaskClaimsActiveOnlyProjectIds(current => {
      if (!current.has(projectId)) return current;
      const next = new Set(current);
      next.delete(projectId);
      return next;
    });
    setTaskClaimsPageSelection(null);
    updateTaskClaimsHistoryMode(projectId, true);
  }

  function clearTaskClaimTaskFilter(projectId: string) {
    if (selectedProjectIdRef.current !== projectId) return;
    const current = taskClaimsTaskFilterRef.current;
    updateTaskClaimsTaskFilter(current?.projectId === projectId ? null : current);
    setTaskClaimsPageSelection(null);
  }

  function clearTaskClaimsFilters(projectId: string) {
    setTaskClaimsSearch({ projectId, query: '' });
    setTaskClaimsStateFilter({ projectId, state: 'all' });
    const current = taskClaimsTaskFilterRef.current;
    updateTaskClaimsTaskFilter(current?.projectId === projectId ? null : current);
    setTaskClaimsActiveOnlyProjectIds(current => {
      const next = new Set(current);
      next.delete(projectId);
      return next;
    });
    requestAnimationFrame(() => {
      if (selectedProjectIdRef.current === projectId) taskClaimsSearchInput.current?.focus();
    });
  }

  function showSharedStatus(scope: ProjectSelectionScope, status: SharedProjectBackupStatus) {
    if (!currentSelection(scope)) return;
    sharedStatusRequestRef.current++;
    setSharedStatusRead({ ...scope, phase: 'ready', data: status });
  }

  async function refreshTaskClaims(scope: ProjectSelectionScope): Promise<ProjectTaskClaim[]> {
    const includeFullHistory = taskClaimsFullHistoryRef.current.has(scope.projectId);
    const request = ++taskClaimsRequestRef.current;
    try {
      const claims = await listProjectTaskClaims(scope.projectId, { includeFullHistory });
      if (currentSelection(scope) && taskClaimsRequestRef.current === request
        && taskClaimsFullHistoryRef.current.has(scope.projectId) === includeFullHistory) {
        setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'ready', data: claims });
      }
      return claims;
    } catch (value) {
      if (currentSelection(scope) && taskClaimsRequestRef.current === request
        && taskClaimsFullHistoryRef.current.has(scope.projectId) === includeFullHistory) {
        setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'failed' });
      }
      throw value;
    }
  }

  useEffect(() => {
    if (!selectedProjectId) return;
    const scope = { projectId: selectedProjectId, generation: selectionGeneration };
    let active = true;
    const refreshWhenVisible = () => {
      if (!active || document.visibilityState !== 'visible' || !currentSelection(scope)) return;
      void refreshTaskClaims(scope).catch(() => {});
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [selectedProjectId, selectionGeneration]);

  function retryCoordinationRead() {
    if (busy || !selectedProjectId) return;
    setError('');
    const scope = selectionScopeRef.current;
    const includeFullHistory = taskClaimsFullHistoryRef.current.has(scope.projectId);
    sharedStatusRequestRef.current++;
    taskClaimsRequestRef.current++;
    setSharedStatusRead({ ...scope, phase: 'loading' });
    setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'loading' });
    setCoordinationReload(value => value + 1);
  }

  async function refreshProjects(preferredId = selectedProjectId) {
    const previousScope = selectionScopeRef.current;
    const [next, archived] = await Promise.all([listProjects(), listArchivedProjects()]);
    if (!currentSelection(previousScope)) return;
    setProjects(next);
    setArchivedProjects(archived);
    reconcileProjectDetailsDrafts(next, archived);
    const nextId = next.some(project => project.id === preferredId) ? preferredId : next[0]?.id ?? '';
    updateSelectedProject(nextId);
    setProjectReload(value => value + 1);
    const scope = selectionScopeRef.current;
    if (nextId) showSharedStatus(scope, await syncSharedProjectBackup(nextId));
  }

  async function refreshProjectMetadata(projectId: string): Promise<SharedProjectBackupStatus | undefined> {
    const scope = selectionScopeRef.current;
    const [next, archived] = await Promise.all([listProjects(), listArchivedProjects()]);
    if (!currentSelection(scope) || scope.projectId !== projectId) return undefined;
    setProjects(next);
    setArchivedProjects(archived);
    reconcileProjectDetailsDrafts(next, archived);
    setProjectReload(value => value + 1);
    const status = await syncSharedProjectBackup(projectId);
    showSharedStatus(scope, status);
    return status;
  }

  async function loadProjectLists(clearError = false) {
    const request = ++projectsReadSequence.current;
    setProjectsLoading(true);
    setProjectsReadFailed(false);
    if (clearError) setError('');
    try {
      const [activeProjects, archived] = await Promise.all([listProjects(), listArchivedProjects()]);
      if (request !== projectsReadSequence.current) return;
      setProjects(activeProjects);
      setArchivedProjects(archived);
      reconcileProjectDetailsDrafts(activeProjects, archived);
      // A refreshed project snapshot invalidates every destructive confirmation,
      // even when the same ID appears again after another tab changed its lifecycle.
      setConfirmDeleteProjectId('');
      setConfirmDeleteArchivedProjectId('');
      const current = selectionScopeRef.current.projectId || initialProjectId || '';
      updateSelectedProject(activeProjects.some(project => project.id === current) ? current : activeProjects[0]?.id ?? '');
    } catch {
      if (request === projectsReadSequence.current) setProjectsReadFailed(true);
    } finally {
      if (request === projectsReadSequence.current) setProjectsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    let wasHidden = document.visibilityState === 'hidden';
    const refreshWhenVisible = () => {
      if (!active) return;
      if (document.visibilityState !== 'visible') { wasHidden = true; return; }
      if (!wasHidden) return;
      wasHidden = false;
      void loadProjectLists();
      setRestoreCheckpointReadRetry(value => value + 1);
    };
    void loadProjectLists();
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      projectsReadSequence.current++;
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    if (!openMcpSetupGuide || initialMcpSetupRequestHandled.current || projectsLoading || projectsReadFailed
      || !projects.some(project => project.id === selectedProjectId)) return;
    initialMcpSetupRequestHandled.current = true;
    setInitialSetupProjectId(selectedProjectId);
    onMcpSetupGuideHandled?.();
  }, [openMcpSetupGuide, projectsLoading, projectsReadFailed, projects, selectedProjectId, onMcpSetupGuideHandled]);

  function applyInactiveRestoreCheckpointRead(checkpoints: InactiveProjectRestoreCheckpoint[]) {
    setInactiveRestoreCheckpoints(checkpoints);
    setRestoreCheckpointConfirmation(current => current && checkpoints.some(checkpoint =>
      checkpoint.projectId === current.projectId
      && checkpoint.sourceChainHash === current.sourceChainHash
      && checkpoint.updatedAt === current.updatedAt
      && checkpoint.recordCount === current.recordCount
      && checkpoint.resumeUntil === current.resumeUntil
      && checkpoint.checkpointChainHash === current.checkpointChainHash
      && checkpoint.restoreLeaseUntil === current.restoreLeaseUntil)
      ? current : null);
  }

  useEffect(() => {
    let active = true;
    setInactiveRestoreCheckpoints(null);
    setRestoreCheckpointReadLoading(true);
    void listInactiveProjectRestoreCheckpoints().then(checkpoints => {
      if (active) {
        applyInactiveRestoreCheckpointRead(checkpoints);
        setRestoreCheckpointError('');
      }
    }).catch(() => {
      if (active) setRestoreCheckpointError(t.projectRestoreCheckpointLoadFailed);
    }).finally(() => { if (active) setRestoreCheckpointReadLoading(false); });
    return () => { active = false; };
  }, [projectReload, restoreCheckpointReadRetry, t.projectRestoreCheckpointLoadFailed]);

  useEffect(() => {
    if (restoreCheckpointReadLoading || restoreCheckpointBusy || !!restoreCheckpointError) return;
    const nextExpiry = inactiveRestoreCheckpoints?.reduce((nearest, checkpoint) =>
      Math.min(nearest, checkpoint.resumeUntil), Number.POSITIVE_INFINITY) ?? Number.POSITIVE_INFINITY;
    const delay = Math.min(Math.max(0, nextExpiry - Date.now()), 30_000);
    const timer = window.setTimeout(() => {
      setRestoreCheckpointReadRetry(value => value + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [inactiveRestoreCheckpoints, restoreCheckpointReadLoading, restoreCheckpointBusy, restoreCheckpointError]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible' && !restoreCheckpointReadLoading && !restoreCheckpointBusy) {
        setRestoreCheckpointReadRetry(value => value + 1);
      }
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [restoreCheckpointReadLoading, restoreCheckpointBusy]);

  function retryInactiveRestoreCheckpointRead() {
    if (restoreCheckpointReadLoading) return;
    setRestoreCheckpointReadLoading(true);
    setRestoreCheckpointReadRetry(value => value + 1);
  }

  function cancelRestoreCheckpointDiscard() {
    restoreCheckpointFocusAfterClose.current = 'trigger';
    setRestoreCheckpointConfirmation(null);
  }

  async function discardRestoreCheckpoint(checkpoint: InactiveProjectRestoreCheckpoint) {
    if (restoreCheckpointBusy || restoreCheckpointConfirmation?.projectId !== checkpoint.projectId) return;
    setRestoreCheckpointBusy(true);
    setRestoreCheckpointError('');
    try {
      const discarded = await discardInactiveProjectRestoreCheckpoint(checkpoint);
      if (!discarded) {
        restoreCheckpointFocusAfterClose.current = 'trigger';
        setRestoreCheckpointConfirmation(null);
        setRestoreCheckpointError(t.projectRestoreCheckpointChanged);
        try {
          applyInactiveRestoreCheckpointRead(await listInactiveProjectRestoreCheckpoints());
        } catch {
          setInactiveRestoreCheckpoints(null);
          setRestoreCheckpointError(t.projectRestoreCheckpointLoadFailed);
        }
      } else {
        setInactiveRestoreCheckpoints(current => current?.filter(item => item.projectId !== checkpoint.projectId) ?? []);
        if (backupPreflight?.phase === 'ready' && backupPreflight.result.sourceChainHash === checkpoint.sourceChainHash) {
          setRestorePause(null);
          requestedRestoreCheckpoint.current = null;
        }
        restoreCheckpointFocusAfterClose.current = 'backup';
        setRestoreCheckpointConfirmation(null);
      }
    } catch {
      setRestoreCheckpointError(t.projectRestoreCheckpointDiscardFailed);
      restoreCheckpointFocusAfterClose.current = 'trigger';
      setRestoreCheckpointConfirmation(null);
    } finally {
      setRestoreCheckpointBusy(false);
    }
  }

  useEffect(() => {
    if (!selectedProjectId) return;
    const scope = { projectId: selectedProjectId, generation: selectionGeneration };
    const request = ++sharedStatusRequestRef.current;
    let active = true;
    const stillCurrent = () => active && currentSelection(scope) && sharedStatusRequestRef.current === request;
    setSharedStatusRead({ ...scope, phase: 'loading' });
    void getSharedProjectBackupStatus(scope.projectId).then(async current => {
      if (!stillCurrent()) return;
      let latest = current.connected && current.state === 'out-of-date'
        ? await syncSharedProjectBackup(scope.projectId) : current;
      if (!stillCurrent()) return;
      const recovered = await recoverStaleProjectUpdateReviews(scope.projectId);
      if (!stillCurrent()) return;
      if (recovered) {
        if (current.connected) latest = await syncSharedProjectBackup(scope.projectId);
        if (!stillCurrent()) return;
        const [nextProjects, nextProposals] = await Promise.all([
          listProjects(), listProjectUpdateProposals(scope.projectId),
        ]);
        if (!stillCurrent()) return;
        setProjects(nextProjects); showProposals(scope, nextProposals);
      }
      if (stillCurrent()) setSharedStatusRead({ ...scope, phase: 'ready', data: latest });
    }).catch(() => { if (stillCurrent()) setSharedStatusRead({ ...scope, phase: 'failed' }); });
    return () => { active = false; };
  }, [selectedProjectId, selectionGeneration, coordinationReload]);

  useEffect(() => {
    if (!selectedProjectId) { setProposalSnapshot(null); return; }
    const scope = { projectId: selectedProjectId, generation: selectionGeneration };
    const includeFullHistory = taskClaimsFullHistoryProjectIds.has(scope.projectId);
    let active = true;
    setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'loading' });
    const load = async () => {
      const request = ++taskClaimsRequestRef.current;
      const stillCurrent = () => active && currentSelection(scope) && taskClaimsRequestRef.current === request
        && taskClaimsFullHistoryRef.current.has(scope.projectId) === includeFullHistory;
      let claimsLoaded = false;
      try {
        // An unread connection is unknown, so it must never authorize an import.
        const result = sharedStatus?.inboxConnected
          ? await importSharedProjectUpdates(scope.projectId)
          : { imported: 0, pending: 0, changed: false };
        if (!stillCurrent()) return;
        const next = await listProjectUpdateProposals(scope.projectId);
        if (!stillCurrent()) return;
        const nextTaskClaims = await listProjectTaskClaims(scope.projectId, { includeFullHistory });
        if (!stillCurrent()) return;
        showProposals(scope, next);
        setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'ready', data: nextTaskClaims });
        claimsLoaded = true;
        if (result.changed) {
          let status: SharedProjectBackupStatus;
          try { status = await syncSharedProjectBackup(scope.projectId); }
          catch (value) {
            if (stillCurrent()) setSharedStatusRead({ ...scope, phase: 'failed' });
            throw value;
          }
          if (!stillCurrent()) return;
          showSharedStatus(scope, status);
          const nextProjects = await listProjects();
          if (stillCurrent()) setProjects(nextProjects);
        }
      } catch (value) {
        if (!stillCurrent()) return;
        if (!claimsLoaded) setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'failed' });
        setError(value instanceof Error ? value.message : t.projectStorageError);
      }
    };
    void load();
    const timer = sharedStatus?.inboxConnected ? window.setInterval(() => { void load(); }, 2000) : undefined;
    return () => { active = false; if (timer !== undefined) window.clearInterval(timer); };
  }, [selectedProjectId, selectionGeneration, sharedStatus?.inboxConnected, projectReload, coordinationReload,
    taskClaimsFullHistoryProjectIds, t.projectStorageError]);

  useEffect(() => {
    if (!selectedProjectId) return;
    const scope = { projectId: selectedProjectId, generation: selectionGeneration };
    const nextExpiry = taskClaims
      .filter((claim): claim is ProjectTaskClaim & { expiresAt: number } =>
        claim.projectId === selectedProjectId && ['active', 'task-ineligible'].includes(claim.state) && typeof claim.expiresAt === 'number')
      .reduce((soonest, claim) => Math.min(soonest, claim.expiresAt), Number.POSITIVE_INFINITY);
    if (!Number.isFinite(nextExpiry)) return;

    let active = true;
    const delay = Math.max(0, nextExpiry - Date.now() + 1);
    const timer = window.setTimeout(() => {
      const includeFullHistory = taskClaimsFullHistoryRef.current.has(scope.projectId);
      const request = ++taskClaimsRequestRef.current;
      void listProjectTaskClaims(scope.projectId, { includeFullHistory }).then(next => {
        if (active && currentSelection(scope) && taskClaimsRequestRef.current === request
          && taskClaimsFullHistoryRef.current.has(scope.projectId) === includeFullHistory) {
          setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'ready', data: next });
        }
      }).catch(value => {
        if (active && currentSelection(scope) && taskClaimsRequestRef.current === request
          && taskClaimsFullHistoryRef.current.has(scope.projectId) === includeFullHistory) {
          setTaskClaimsRead({ ...scope, includeFullHistory, phase: 'failed' });
          setError(value instanceof Error ? value.message : t.projectStorageError);
        }
      });
    }, Math.min(delay, 2_147_483_647));
    return () => { active = false; window.clearTimeout(timer); };
  }, [selectedProjectId, selectionGeneration, taskClaimsFullHistory, taskClaims, t.projectStorageError]);

  function applyProjectDetails(project: ProjectRecord) {
    setProjectName(project.name);
    setSummary(project.summary);
    setImportantNotes(project.importantNotes);
    const snapshot = projectDetailsSnapshot(project);
    projectDetailsBaseline.current = snapshot;
    projectDetailsBaselineProjectId.current = project.id;
    projectDetailsDrafts.current.set(project.id, { values: snapshot, baseline: snapshot, conflict: false });
    setProjectDetailsConflict(false);
  }

  function editProjectDetails(field: keyof ProjectDetailsSnapshot, value: string) {
    const projectId = selectedProject?.id;
    const baseline = projectDetailsBaseline.current;
    if (!projectId || projectDetailsBaselineProjectId.current !== projectId || !baseline) return;
    const existing = projectDetailsDrafts.current.get(projectId);
    const values = existing?.values ?? { name: projectName, summary, importantNotes };
    projectDetailsDrafts.current.set(projectId, {
      values: { ...values, [field]: value }, baseline: existing?.baseline ?? baseline,
      conflict: existing?.conflict ?? projectDetailsConflict,
    });
    if (field === 'name') setProjectName(value);
    else if (field === 'summary') setSummary(value);
    else setImportantNotes(value);
  }

  function restoreProjectDetailsDraft(project: ProjectRecord) {
    const draft = projectDetailsDrafts.current.get(project.id);
    if (!draft) { applyProjectDetails(project); return; }
    setProjectName(draft.values.name);
    setSummary(draft.values.summary);
    setImportantNotes(draft.values.importantNotes);
    projectDetailsBaseline.current = draft.baseline;
    projectDetailsBaselineProjectId.current = project.id;
    setProjectDetailsConflict(draft.conflict);
  }

  function reconcileProjectDetailsDrafts(activeProjects: ProjectRecord[], archived: ProjectRecord[]) {
    const projectsById = new Map([...activeProjects, ...archived].map(project => [project.id, project]));
    const currentProjectId = selectedProjectIdRef.current;
    for (const projectId of projectDetailsDrafts.current.keys()) {
      const project = projectsById.get(projectId);
      if (!project) {
        projectDetailsDrafts.current.delete(projectId);
        continue;
      }
      const draft = projectDetailsDrafts.current.get(projectId)!;
      const fresh = projectDetailsSnapshot(project);
      const dirty = draft.values.name !== draft.baseline.name
        || draft.values.summary !== draft.baseline.summary
        || draft.values.importantNotes !== draft.baseline.importantNotes;
      const changedElsewhere = fresh.name !== draft.baseline.name
        || fresh.summary !== draft.baseline.summary
        || fresh.importantNotes !== draft.baseline.importantNotes;

      if (dirty) {
        const rebased = rebaseProjectDetails({ baseline: draft.baseline, draft: draft.values, latest: fresh });
        const conflict = rebased.conflictFields.length > 0;
        const values = conflict ? draft.values : rebased.values;
        const baseline = conflict ? draft.baseline : fresh;
        projectDetailsDrafts.current.set(projectId, { values, baseline, conflict });
        if (currentProjectId === projectId && projectDetailsBaselineProjectId.current === projectId) {
          setProjectDetailsConflict(conflict);
          if (!conflict) {
            setProjectName(values.name);
            setSummary(values.summary);
            setImportantNotes(values.importantNotes);
            projectDetailsBaseline.current = fresh;
            if (changedElsewhere) notify(t.projectDetailsRebased);
          }
        }
      } else {
        projectDetailsDrafts.current.set(projectId, { values: fresh, baseline: fresh, conflict: false });
        if (currentProjectId === projectId && projectDetailsBaselineProjectId.current === projectId) {
          setProjectName(fresh.name);
          setSummary(fresh.summary);
          setImportantNotes(fresh.importantNotes);
          projectDetailsBaseline.current = fresh;
          setProjectDetailsConflict(false);
        }
      }
    }
  }

  useEffect(() => {
    if (!selectedProject) {
      setProjectName(''); setSummary(''); setImportantNotes('');
      projectDetailsBaseline.current = null;
      projectDetailsBaselineProjectId.current = '';
      setProjectDetailsConflict(false);
      return;
    }
    restoreProjectDetailsDraft(selectedProject);
    setConfirmDeleteProjectId('');
    setHistorySessionId('');
    setEditingProposalId('');
  }, [selectedProjectId]);

  useEffect(() => {
    setSessionPageSelection(current => current.projectId === selectedProjectId && current.query === query
      ? current : { projectId: selectedProjectId, query, page: 0 });
  }, [selectedProjectId, query]);

  useEffect(() => {
    if (!selectedProjectId) { setSessionPageResult(null); setSessionReadErrorKey(''); return; }
    let active = true;
    const timer = setTimeout(() => {
      void listProjectSessions(selectedProjectId, query, sessionPage).then(result => {
        if (!active) return;
        const lastPage = Math.max(0, Math.ceil(result.total / PROJECT_SESSION_PAGE_SIZE) - 1);
        if (sessionPage > lastPage) {
          setSessionPageSelection({ projectId: selectedProjectId, query, page: lastPage });
          return;
        }
        setSessionPageResult({ key: sessionReadKey, projectId: selectedProjectId, query, ...result });
        setSessionReadErrorKey('');
      }).catch(() => {
        if (active) {
          recordSupportEvent('project_library.operation_error');
          setSessionReadErrorKey(sessionReadKey);
        }
      });
    }, query ? 180 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [selectedProjectId, query, sessionPage, sessionReadKey]);

  useEffect(() => {
    setHistorySessionId('');
    setRevisionRestoreConfirmation(null);
    revisionRestoreTrigger.current = null;
    restoreRevisionTriggerFocus.current = false;
  }, [sessionScopeKey]);

  useEffect(() => {
    if (!historyVisible) { setHistoryResult(null); setHistoryReadErrorKey(''); return; }
    let active = true;
    void listProjectRevisions(selectedProjectId, historySessionId).then(value => { if (active) setHistoryResult({ key: historyReadKey, revisions: value }); })
      .catch(() => {
        if (active) {
          recordSupportEvent('project_library.operation_error');
          setHistoryReadErrorKey(historyReadKey);
        }
      });
    return () => { active = false; };
  }, [selectedProjectId, historySessionId, historyVisible, historyReadKey]);

  useEffect(() => {
    if (sessionsReady && historySessionId && !historyVisible) setHistorySessionId('');
  }, [sessionsReady, historySessionId, historyVisible]);

  useEffect(() => {
    setRevisionRestoreConfirmation(null);
    revisionRestoreTrigger.current = null;
    restoreRevisionTriggerFocus.current = false;
  }, [selectedProjectId, historySessionId]);

  useLayoutEffect(() => {
    if (busy) return;
    if (revisionRestoreConfirmation?.projectId === selectedProjectId
      && revisionRestoreConfirmation.sessionId === historySessionId && revisionRestoreConfirmation.scopeKey === sessionScopeKey) {
      revisionRestoreCancel.current?.focus();
    } else if (restoreRevisionTriggerFocus.current && revisionRestoreTrigger.current?.isConnected) {
      if (revisionRestoreTrigger.current.disabled) revisionRestoreHistory.current?.focus();
      else revisionRestoreTrigger.current.focus();
    }
    restoreRevisionTriggerFocus.current = false;
  }, [busy, revisionRestoreConfirmation, selectedProjectId, historySessionId, sessionScopeKey]);

  useLayoutEffect(() => {
    if (!busy && claimReleaseConfirmation && claimReleaseOrigin.current) claimReleaseConfirmButton.current?.focus();
  }, [busy, claimReleaseConfirmation]);

  useLayoutEffect(() => {
    if (restoreCheckpointConfirmation) {
      if (!restoreCheckpointBusy) restoreCheckpointConfirmButton.current?.focus();
      return;
    }
    const focusAfterClose = restoreCheckpointFocusAfterClose.current;
    if (!focusAfterClose || restoreCheckpointBusy) return;
    restoreCheckpointFocusAfterClose.current = null;
    const trigger = restoreCheckpointDiscardTrigger.current;
    restoreCheckpointDiscardTrigger.current = null;
    if (focusAfterClose === 'trigger' && trigger?.isConnected && !trigger.disabled) {
      trigger.focus();
    } else if (backupImportButton.current && !backupImportButton.current.disabled) {
      backupImportButton.current.focus();
    } else {
      backupImportHeading.current?.focus();
    }
  }, [restoreCheckpointBusy, restoreCheckpointConfirmation, inactiveRestoreCheckpoints]);

  useLayoutEffect(() => {
    const projectId = pendingArchiveFocusProjectId.current;
    if (busy || !projectId) return;
    pendingArchiveFocusProjectId.current = null;
    const restoreButton = archivedRestoreButtons.current.get(projectId);
    if (restoreButton?.isConnected && !restoreButton.disabled) restoreButton.focus();
    else projectCreateNameInput.current?.focus();
  }, [busy, archivedProjects, projectSearch]);

  async function run(action: string, operation: () => Promise<void>, onError?: (value: unknown) => void): Promise<void> {
    if (busy) return;
    setRejectedProposalMemoryNavigation(null);
    setBusy(action); setError('');
    try { await operation(); }
    catch (value) {
      setError(value instanceof Error && value.message === REJECTED_TOPIC_RECONSIDERATION_REQUIRED
        ? t.memoryRejectedTopicReconsiderationRequired : value instanceof Error ? value.message : t.projectStorageError);
      onError?.(value);
    }
    finally { setBusy(''); }
  }

  function beginTaskClaimRelease(claim: ProjectTaskClaim, trigger?: HTMLButtonElement) {
    if (busy || !canReleaseTaskClaims || claim.projectId !== selectedProjectId || !claim.eventId
      || !isReleasableTaskClaim(claim)) return;
    claimReleaseOrigin.current = trigger ?? null;
    claimReleaseFallback.current = (trigger?.closest('.memory-fact') as HTMLElement | null) ?? null;
    setClaimReleaseConfirmation(claim);
  }

  function restoreTaskClaimReleaseFocus(preferFallback = false) {
    const origin = claimReleaseOrigin.current;
    const fallback = claimReleaseFallback.current;
    claimReleaseOrigin.current = null;
    claimReleaseFallback.current = null;
    if (origin || fallback) requestAnimationFrame(() => {
      if (!preferFallback && origin?.isConnected) origin.focus();
      else if (fallback?.isConnected) fallback.focus();
    });
  }

  function cancelTaskClaimRelease() {
    setClaimReleaseConfirmation(null);
    restoreTaskClaimReleaseFocus();
  }

  function coordinateTaskClaim(taskId: string, claim?: ProjectTaskClaim) {
    const projectId = selectedProjectId;
    if (busy || !projectId || !canReleaseTaskClaims || claim
      && (claim.projectId !== projectId || claim.taskId !== taskId || claim.client !== 'local-user' || !claim.eventId)) return;
    const scope = { ...selectionScopeRef.current };
    if (!currentSelection(scope) || scope.projectId !== projectId) return;
    void run(claim ? 'task-claim-renew' : 'task-claim-create', async () => {
      try {
        if (claim) await renewProjectTaskClaim(projectId, claim.claimId, claim.eventId, taskClaimLeaseSeconds);
        else await claimProjectTask(projectId, taskId, taskClaimLeaseSeconds);
      } catch (value) {
        await refreshTaskClaims(scope).catch(() => []);
        throw value;
      }
      if (!currentSelection(scope)) return;
      await refreshTaskClaims(scope);
      const status = await refreshProjectMetadata(projectId);
      if (!currentSelection(scope)) return;
      if (!status?.connected || status.state !== 'current') {
        setError(t.projectTaskClaimSyncFailed);
        return;
      }
      notify(claim ? t.projectTaskClaimActionRenewed : t.projectTaskClaimActionClaimed);
    });
  }

  function changeTaskClaimLeaseSeconds(value: number) {
    if (isProjectTaskClaimLeaseSeconds(value)) setTaskClaimLeaseSeconds(value);
  }

  function confirmTaskClaimRelease() {
    const target = claimReleaseConfirmation;
    if (!target || busy || !canReleaseTaskClaims || target.projectId !== selectedProjectId || !target.eventId) return;
    const currentClaim = taskClaims.find(claim => claim.projectId === target.projectId
      && claim.claimId === target.claimId && claim.eventId === target.eventId);
    if (!isReleasableTaskClaim(currentClaim)) {
      setClaimReleaseConfirmation(null);
      restoreTaskClaimReleaseFocus();
      return;
    }
    const scope = { ...selectionScopeRef.current };
    if (!currentSelection(scope) || scope.projectId !== target.projectId) return;
    void run('task-claim-release', async () => {
      try {
        await releaseProjectTaskClaim(target.projectId, target.claimId, target.eventId);
      } catch (value) {
        const refreshedClaims = await refreshTaskClaims(scope).catch(() => null);
        if (currentSelection(scope)) {
          const current = refreshedClaims?.find(claim => claim.projectId === target.projectId
            && claim.claimId === target.claimId && claim.eventId === target.eventId);
          if (refreshedClaims && !isReleasableTaskClaim(current)) {
            setClaimReleaseConfirmation(null);
            restoreTaskClaimReleaseFocus();
          }
        }
        throw value;
      }
      if (!currentSelection(scope)) return;
      setClaimReleaseConfirmation(null);
      try { await refreshTaskClaims(scope); }
      catch { /* Keep the scoped task-list retry available and still refresh shared backup status. */ }
      finally { if (currentSelection(scope)) restoreTaskClaimReleaseFocus(true); }
      const status = await refreshProjectMetadata(scope.projectId);
      if (!currentSelection(scope)) return;
      if (!status?.connected || status.state !== 'current') {
        setError(t.projectTaskClaimReleaseSyncFailed);
        return;
      }
      notify(t.projectTaskClaimReleaseDone);
    });
  }

  function changeSessionQuery(nextQuery: string) {
    if (busy) return;
    setQuery(nextQuery);
    // Re-entering a previous filter must read it anew rather than reuse a result
    // whose scope happens to match while another request is still pending.
    setSessionReadVersion(value => value + 1);
  }

  function changeSessionPage(page: number) {
    if (busy || page < 0) return;
    if (page < sessionPage) {
      if (page !== sessionPage - 1) return;
    } else if (!sessionsReady || page >= sessionPageCount) return;
    setSessionPageSelection({ projectId: selectedProjectId, query, page });
    setSessionReadVersion(value => value + 1);
  }

  function retryCreatedProjectRefresh() {
    const projectId = createdProjectRefreshRetryId;
    if (!projectId || busy) return;
    setBusy('create-refresh');
    void refreshProjects(selectionScopeRef.current.projectId || projectId).then(() => {
      setCreatedProjectRefreshRetryId('');
    }).catch(() => {
      // Keep the saved project visible and leave the retry available.
    }).finally(() => setBusy(''));
  }

  function selectProject(projectId: string) {
    if (busy || projectId === selectedProjectId) return;
    const project = projects.find(item => item.id === projectId);
    if (project) setProjectSelectionAnnouncement(project.name);
    updateSelectedProject(projectId);
    setSessionReadVersion(value => value + 1);
  }

  function create(withCurrentSession = false) {
    if (projectsLoading || projectsReadFailed || (withCurrentSession && !activeSession)) return;
    void run('create', async () => {
      const wasFirstProject = firstProjectSetup;
      const initialDetails = projects.length === 0 || newSummary || newImportantNotes
        ? { summary: newSummary, importantNotes: newImportantNotes }
        : undefined;
      const sessionSnapshot = withCurrentSession && activeSession
        ? await readActiveSession(activeSession.conversationId) : undefined;
      const project = await createProject(newName, initialDetails);
      setCreatedProjectRefreshRetryId('');
      setProjects(current => [project, ...current.filter(item => item.id !== project.id)]);
      setArchivedProjects(current => current.filter(item => item.id !== project.id));
      updateSelectedProject(project.id);
      setProjectReload(value => value + 1);
      setNewName('');
      setNewSummary('');
      setNewImportantNotes('');
      if (projectCreateDetails.current) projectCreateDetails.current.open = false;
      if (wasFirstProject) setInitialSetupProjectId(project.id);
      if (sessionSnapshot) {
        try {
          await saveProjectSession(project.id, sessionSnapshot);
          onSessionSaved?.(project.id);
        } catch {
          try {
            await refreshProjects(project.id);
            setCreatedProjectRefreshRetryId('');
          } catch {
            setCreatedProjectRefreshRetryId(project.id);
          }
          notify(t.projectCreated);
          setError(t.projectCreatedSessionSaveFailed);
          return;
        }
      }
      try {
        await refreshProjects(project.id);
        setCreatedProjectRefreshRetryId('');
      } catch {
        setCreatedProjectRefreshRetryId(project.id);
        notify(sessionSnapshot ? t.projectCreatedWithSession : t.projectCreated);
        return;
      }
      notify(sessionSnapshot ? t.projectCreatedWithSession : t.projectCreated);
    });
  }

  function saveDetails() {
    if (!selectedProject) return;
    const expectedDetails = projectDetailsBaseline.current;
    if (!expectedDetails || projectDetailsBaselineProjectId.current !== selectedProject.id
      || !projectDetailsChanged || projectDetailsConflict) return;
    void run('details', async () => {
      try {
        const project = await updateProject(selectedProject.id, { name: projectName, summary, importantNotes }, expectedDetails ?? undefined);
        applyProjectDetails(project);
        await refreshProjectMetadata(project.id);
        notify(t.projectDetailsSaved);
      } catch (value) {
        if (!(value instanceof Error) || value.message !== PROJECT_DETAILS_CONFLICT_ERROR) throw value;
        setProjectDetailsConflict(true);
        const draft = projectDetailsDrafts.current.get(selectedProject.id);
        if (draft) projectDetailsDrafts.current.set(selectedProject.id, { ...draft, conflict: true });
        await loadProjectLists(true);
      }
    });
  }

  function loadLatestProjectDetails() {
    if (!selectedProject) return;
    applyProjectDetails(selectedProject);
    setError('');
  }

  function keepProjectDetailsDraft() {
    const project = selectedProject;
    if (!project || projectDetailsBaselineProjectId.current !== project.id) return;
    const draft = projectDetailsDrafts.current.get(project.id);
    if (!draft?.conflict) return;
    const latest = projectDetailsSnapshot(project);
    const rebased = rebaseProjectDetails({ baseline: draft.baseline, draft: draft.values, latest });
    projectDetailsBaseline.current = latest;
    projectDetailsDrafts.current.set(project.id, { values: rebased.values, baseline: latest, conflict: false });
    setProjectName(rebased.values.name);
    setSummary(rebased.values.summary);
    setImportantNotes(rebased.values.importantNotes);
    focusProjectDetailsSaveAfterRebase.current = true;
    setProjectDetailsConflict(false);
  }

  function connectSharedFile() {
    if (!selectedProject) return;
    const scope = { ...selectionScopeRef.current };
    if (scope.projectId !== selectedProject.id || !sharedStatus) return;
    const picker = (window as Window & {
      showSaveFilePicker?: (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
    }).showSaveFilePicker;
    if (!supportsLocalFilePicker('showSaveFilePicker') || !picker) {
      setError(t.projectSharedUnsupported);
      return;
    }
    const projectId = selectedProject.id;
    const suggestedName = `threadpack-shared-${projectId.slice(0, 8)}.jsonl`;
    void run('shared-connect', async () => {
      let handle: FileSystemFileHandle;
      try {
        handle = await picker.call(window, { suggestedName, types: [{ description: 'ThreadPack project state', accept: { 'application/x-ndjson': ['.jsonl'] } }] });
      } catch (value) {
        if (isAbortError(value)) return;
        throw value;
      }
      if ((await handle.getFile()).size > 0) {
        if (currentSelection(scope)) setError(t.projectSharedExistingFile);
        return;
      }
      const status = await connectSharedProjectBackup(projectId, handle as SharedProjectFileHandle);
      if (!currentSelection(scope)) return;
      showSharedStatus(scope, status);
      if (status.state !== 'current') setError(t.projectSharedFailed);
      else {
        notify(t.projectSharedCurrent);
        try { await refreshTaskClaims(scope); }
        catch { /* The task-claim panel exposes its existing retry action. */ }
      }
    });
  }

  function reconnectSharedFile() {
    if (!selectedProject || !sharedStatus) return;
    const scope = { ...selectionScopeRef.current };
    void run('shared-reconnect', async () => {
      const status = await reconnectSharedProjectBackup(scope.projectId);
      if (!currentSelection(scope)) return;
      showSharedStatus(scope, status);
      if (status.state !== 'current') setError(status.state === 'permission-required' ? t.projectSharedPermission : t.projectSharedFailed);
      else {
        notify(t.projectSharedCurrent);
        try { await refreshTaskClaims(scope); }
        catch { /* The task-claim panel exposes its existing retry action. */ }
      }
    });
  }

  function disconnectSharedFile() {
    if (!selectedProject || !sharedStatus) return;
    const scope = { ...selectionScopeRef.current };
    void run('shared-disconnect', async () => {
      await disconnectSharedProjectBackup(scope.projectId);
      showSharedStatus(scope, { connected: false, state: 'disconnected' });
      notify(t.projectSharedDisconnected);
    });
  }

  function openSharedSetup(projectId: string) {
    const scope = { ...selectionScopeRef.current };
    if (scope.projectId !== projectId || !currentSelection(scope)) return;
    const section = sharedSetupSection.current;
    if (!section?.isConnected) return;
    section.scrollIntoView({ behavior: 'smooth', block: 'center' });
    section.focus({ preventScroll: true });
  }

  function connectUpdateInbox() {
    if (!selectedProject || !sharedStatus?.connected) return;
    const scope = { ...selectionScopeRef.current };
    const picker = (window as Window & {
      showOpenFilePicker?: (options: { multiple?: boolean; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>;
    }).showOpenFilePicker;
    if (!supportsLocalFilePicker('showOpenFilePicker') || !picker) { setError(t.projectSharedUnsupported); return; }
    void run('inbox-connect', async () => {
      let handles: FileSystemFileHandle[];
      try {
        handles = await picker.call(window, { multiple: false, types: [{ description: 'ThreadPack update inbox', accept: { 'application/x-ndjson': ['.jsonl'] } }] });
      } catch (value) {
        if (isAbortError(value)) return;
        throw value;
      }
      const [handle] = handles;
      if (!handle) return;
      const result = await connectSharedProjectInbox(scope.projectId, handle as SharedProjectFileHandle);
      if (!currentSelection(scope)) return;
      showSharedStatus(scope, { ...sharedStatus!, inboxConnected: true, inboxFilename: handle.name, pendingUpdates: result.pending });
      showProposals(scope, await listProjectUpdateProposals(scope.projectId));
      await refreshTaskClaims(scope);
      await refreshProjectMetadata(scope.projectId);
    });
  }

  function reviewProposal(proposal: ProjectUpdateProposal, decision: 'accepted' | 'rejected', reviewNote?: string) {
    if (!selectedProject || busy || proposal.projectId !== selectedProjectId
      || selectedProjectIdRef.current !== proposal.projectId || proposal.status !== 'pending') return;
    const scope = { ...selectionScopeRef.current };
    proposalReviewFocus.current = null;
    void run('proposal-review', async () => {
      const factStatus = await reviewProjectUpdateProposal(scope.projectId, proposal.id, decision, reviewNote);
      if (!currentSelection(scope)) return;
      setProposalRejection(null);
      try {
        const nextProposals = await listProjectUpdateProposals(scope.projectId);
        if (!currentSelection(scope)) return;
        showProposals(scope, nextProposals);
        const reviewed = nextProposals.find(candidate => candidate.id === proposal.id && candidate.projectId === scope.projectId);
        proposalReviewFocus.current = reviewed?.status === decision
          && reviewed.auditHistory.some(entry => entry.action === decision && entry.status === decision)
          ? { ...scope, proposalId: proposal.id, decision } : null;
      } catch {
        if (!currentSelection(scope)) return;
        proposalReviewFocus.current = { ...scope, proposalId: proposal.id, decision };
        setProposalReadFailureScope(JSON.stringify([scope.projectId, scope.generation]));
      }
      try { await refreshTaskClaims(scope); }
      catch { /* Keep the scoped task-list retry available after the proposal review succeeds. */ }
      await refreshProjectMetadata(scope.projectId);
      notify(decision === 'accepted'
        ? factStatus === 'confirmed' ? t.projectUpdateAccepted : t.projectUpdateAcceptedConflict
        : t.projectUpdateRejected);
    }, value => {
      if (decision !== 'accepted' || !(value instanceof Error)
        || value.message !== REJECTED_TOPIC_RECONSIDERATION_REQUIRED || !currentSelection(scope)) return;
      setRejectedProposalMemoryNavigation({ ...scope, proposalId: proposal.id,
        category: proposal.category, normalizedTopic: normalizeMemoryTopic(proposal.topic) });
    });
  }

  function cancelProposalRevokeForHistoryNavigation() {
    if (!proposalRevokeConfirmation) return;
    proposalRevokeTrigger.current = null;
    restoreProposalRevokeFocus.current = false;
    setProposalRevokeConfirmation(null);
  }

  function changeProposalHistorySearch(query: string) {
    cancelProposalRevokeForHistoryNavigation();
    setProposalHistorySearch({ scope: proposalHistoryScope, query });
    setProposalHistoryPageSelection({ scope: JSON.stringify([proposalHistoryScope, lang, query, proposalHistoryStatusFilter]), page: 0 });
  }

  function changeProposalHistoryStatus(status: ProjectUpdateProposal['status'] | 'all') {
    cancelProposalRevokeForHistoryNavigation();
    setProposalHistoryStatus({ scope: proposalHistoryScope, status });
    setProposalHistoryPageSelection({ scope: JSON.stringify([proposalHistoryScope, lang, proposalHistoryQuery, status]), page: 0 });
  }

  function changeProposalHistoryPage(page: number) {
    cancelProposalRevokeForHistoryNavigation();
    setProposalHistoryPageSelection({ scope: proposalHistoryPageScope, page });
  }

  function reopenRejectedProposal(proposal: ProjectUpdateProposal) {
    if (!selectedProject || busy || proposal.projectId !== selectedProjectId
      || selectedProjectIdRef.current !== proposal.projectId || proposal.status !== 'rejected') return;
    const scope = { ...selectionScopeRef.current };
    void run('proposal-reopen', async () => {
      await reopenRejectedProjectUpdateProposal(scope.projectId, proposal.id);
      if (!currentSelection(scope)) return;
      const nextProposals = await listProjectUpdateProposals(scope.projectId);
      if (!currentSelection(scope)) return;
      if (nextProposals.some(candidate => candidate.projectId === scope.projectId
        && candidate.id === proposal.id && candidate.status === 'pending')) {
        proposalReopenFocus.current = { ...scope, proposalId: proposal.id };
      }
      showProposals(scope, nextProposals);
      await refreshProjectMetadata(scope.projectId);
      if (currentSelection(scope)) notify(t.projectUpdateReopened);
    });
  }

  function beginProposalEdit(proposal: ProjectUpdateProposal) {
    if (!selectedProject || busy || proposal.projectId !== selectedProjectId
      || selectedProjectIdRef.current !== proposal.projectId || proposal.status !== 'pending') return;
    setEditingProposalId(proposal.id);
    setEditingProposalTopic(proposal.topic);
    setEditingProposalStatement(proposal.statement);
    setEditingProposalCategory(proposal.category);
    setEditingProposalTaskState(proposal.taskState ?? 'unclear');
    setEditingProposalEvidence(proposal.evidenceReference);
    setEditingProposalQuote(proposal.evidenceQuote);
  }

  function saveProposalEdit(proposal: ProjectUpdateProposal) {
    if (!selectedProject || busy || proposal.projectId !== selectedProjectId
      || selectedProjectIdRef.current !== proposal.projectId || proposal.status !== 'pending'
      || editingProposalId !== proposal.id) return;
    const scope = { ...selectionScopeRef.current };
    void run('proposal-edit', async () => {
      await editProjectUpdateProposal(selectedProject.id, proposal.id, {
        category: editingProposalCategory, topic: editingProposalTopic, statement: editingProposalStatement,
        ...(editingProposalCategory === 'task' ? { taskState: editingProposalTaskState } : {}),
        evidenceReference: editingProposalEvidence, evidenceQuote: editingProposalQuote,
      });
      setEditingProposalId('');
      showProposals(scope, await listProjectUpdateProposals(scope.projectId));
    });
  }

  function beginProposalRevoke(proposal: ProjectUpdateProposal, trigger: HTMLButtonElement) {
    if (!selectedProject || busy || proposalRevokeInFlight.current || proposal.projectId !== selectedProjectId
      || selectedProjectIdRef.current !== proposal.projectId || proposal.status !== 'accepted' || !proposal.acceptedFactId) return;
    const current = scopedProposals.find(candidate => candidate.id === proposal.id);
    if (!current || proposalRevokeSnapshot(current) !== proposalRevokeSnapshot(proposal)) return;
    proposalRevokeTrigger.current = { projectId: proposal.projectId, proposalId: proposal.id, element: trigger };
    setError('');
    setProposalRevokeConfirmation({ projectId: proposal.projectId, proposalId: proposal.id,
      acceptedFactId: proposal.acceptedFactId, snapshotKey: proposalRevokeSnapshot(proposal) });
  }

  function closeProposalRevoke() {
    if (busy || proposalRevokeInFlight.current) return;
    restoreProposalRevokeFocus.current = true;
    setProposalRevokeConfirmation(null);
  }

  function revokeProposal() {
    const target = proposalRevokeConfirmation;
    if (!target || busy || proposalRevokeInFlight.current || target.projectId !== selectedProjectId
      || selectedProjectIdRef.current !== target.projectId || !proposalRevokeTarget) return;
    const scope = { ...selectionScopeRef.current };
    // Guard before React can render busy buttons, including repeated activation
    // during the read-only check of the user's reviewed snapshot.
    proposalRevokeInFlight.current = true;
    void run('proposal-revoke', async () => {
      const latest = await listProjectUpdateProposals(target.projectId);
      if (!currentSelection(scope)) return;
      const current = latest.find(proposal => proposal.id === target.proposalId && proposal.projectId === target.projectId);
      if (!current || !matchesProposalRevoke(current, target)) {
        showProposals(scope, latest);
        proposalRevokeTrigger.current = null;
        restoreProposalRevokeFocus.current = false;
        setProposalRevokeConfirmation(null);
        setError(t.projectUpdateRevokeChanged);
        return;
      }
      await revokeAcceptedProjectUpdate(target.projectId, target.proposalId);
      setProposalRevokeConfirmation(null);
      restoreProposalRevokeFocus.current = true;
      const [nextProposals] = await Promise.all([
        listProjectUpdateProposals(target.projectId), refreshTaskClaims(scope),
      ]);
      if (!currentSelection(scope)) return;
      showProposals(scope, nextProposals);
      await refreshProjectMetadata(target.projectId);
      notify(t.projectUpdateRevoked);
    }).finally(() => { proposalRevokeInFlight.current = false; });
  }

  function checkUpdateInbox() {
    if (!selectedProject || !sharedStatus?.inboxConnected) return;
    const scope = { ...selectionScopeRef.current };
    void run('inbox-check', async () => {
      const result = await importSharedProjectUpdates(scope.projectId);
      if (!currentSelection(scope)) return;
      showProposals(scope, await listProjectUpdateProposals(scope.projectId));
      await refreshTaskClaims(scope);
      await refreshProjectMetadata(scope.projectId);
      if (!result.imported) notify(t.projectUpdateNoNewUpdates);
    });
  }

  function reconnectUpdateInbox() {
    if (!selectedProject || !sharedStatus?.inboxConnected) return;
    const scope = { ...selectionScopeRef.current };
    void run('inbox-reconnect', async () => {
      await reconnectSharedProjectInbox(scope.projectId);
      if (!currentSelection(scope)) return;
      showSharedStatus(scope, await getSharedProjectBackupStatus(scope.projectId));
      showProposals(scope, await listProjectUpdateProposals(scope.projectId));
      await refreshTaskClaims(scope);
      await refreshProjectMetadata(scope.projectId);
    });
  }

  function saveSession() {
    if (!activeSession || !selectedProject) return;
    void run('save-session', async () => {
      const snapshot = await readActiveSession(activeSession.conversationId);
      const result = await saveProjectSession(selectedProject.id, snapshot);
      onSessionSaved?.(selectedProject.id);
      await refreshProjects(selectedProject.id);
      notify(result.duplicate ? t.projectDuplicate : t.projectSessionSaved);
    });
  }

  function openSavedSession(sessionId: string, version?: number) {
    if (!selectedProject) return;
    void run('open-session', async () => {
      const saved = await getProjectSession(selectedProject.id, sessionId, version);
      close();
      openSession(saved.content, 'threadpack-session.jsonl');
    });
  }

  function beginRevisionRestore(sessionId: string, version: number, trigger: HTMLButtonElement) {
    if (!selectedProject || busy || revisionRestoreInFlight.current || historySessionId !== sessionId) return;
    if (unavailableRevisionKeys.includes(revisionRestoreKey(selectedProject.id, sessionId, version))) return;
    const session = sessions.find(candidate => candidate.id === sessionId);
    if (!session || !history.some(revision => revision.version === version && !revision.current)) return;
    revisionRestoreTrigger.current = trigger;
    setError('');
    setRevisionRestoreConfirmation({ projectId: selectedProject.id, sessionId, version, scopeKey: sessionScopeKey,
      sessionTitle: session.title || session.sourceName });
  }

  function closeRevisionRestore() {
    if (busy || revisionRestoreInFlight.current) return;
    restoreRevisionTriggerFocus.current = true;
    setRevisionRestoreConfirmation(null);
  }

  function restoreRevision() {
    const target = revisionRestoreConfirmation;
    if (!target || busy || revisionRestoreInFlight.current || target.projectId !== selectedProjectId
      || target.sessionId !== historySessionId || target.scopeKey !== sessionScopeKey || !historyVisible) return;
    // React may not disable the button until the next render. Keep synchronous
    // repeated activation from starting a second restoration in that interval.
    revisionRestoreInFlight.current = true;
    void run('restore-revision', async () => {
      try {
        const result = await restoreProjectRevision(target.projectId, target.sessionId, target.version);
        await refreshProjects(target.projectId);
        restoreRevisionTriggerFocus.current = true;
        setRevisionRestoreConfirmation(null);
        notify(result.duplicate ? t.projectRestoreRevisionDuplicateHint : t.projectRevisionRestored);
      } catch (value) {
        if (value instanceof Error && (value.message === 'This history entry is unavailable or changed.'
          || value.message === 'This project history entry failed its integrity check.')) {
          const key = revisionRestoreKey(target.projectId, target.sessionId, target.version);
          setUnavailableRevisionKeys(current => current.includes(key) ? current : [...current, key]);
          setRevisionRestoreConfirmation(null);
          restoreRevisionTriggerFocus.current = true;
        } else if (value instanceof Error && value.message === 'This saved conversation is unavailable.') {
          setRevisionRestoreConfirmation(null);
          setSessionReadVersion(current => current + 1);
          restoreRevisionTriggerFocus.current = true;
        }
        throw value;
      }
    }).finally(() => { revisionRestoreInFlight.current = false; });
  }

  function removeSelectedProject() {
    if (!selectedProject) return;
    if (confirmDeleteProjectId !== selectedProject.id) { setConfirmDeleteProjectId(selectedProject.id); return; }
    void run('delete-project', async () => {
      await deleteProject(selectedProject.id);
      setConfirmDeleteProjectId('');
      await refreshProjects('');
      notify(t.projectDeleted);
    });
  }

  function archiveSelectedProject() {
    if (!selectedProject) return;
    const projectId = selectedProject.id;
    void run('archive-project', async () => {
      await archiveProject(projectId);
      pendingArchiveFocusProjectId.current = projectId;
      await refreshProjects('');
      notify(t.projectArchived);
    });
  }

  function restoreArchiveItem(projectId: string) {
    void run('restore-archived-project', async () => {
      let project: ProjectRecord;
      try { project = await restoreArchivedProject(projectId); }
      catch (value) {
        if (!(value instanceof Error) || value.message !== 'This archived project is unavailable.') throw value;
        setConfirmDeleteArchivedProjectId(current => current === projectId ? '' : current);
        await loadProjectLists();
        return;
      }
      setConfirmDeleteArchivedProjectId(current => current === projectId ? '' : current);
      await refreshProjects(project.id);
      notify(t.projectArchiveRestored);
    });
  }

  function removeArchivedProject(projectId: string) {
    if (!archivedProjects.some(project => project.id === projectId)) return;
    if (confirmDeleteArchivedProjectId !== projectId) { setConfirmDeleteArchivedProjectId(projectId); return; }
    void run('delete-archived-project', async () => {
      if (!await deleteArchivedProject(projectId)) {
        setConfirmDeleteArchivedProjectId('');
        await loadProjectLists();
        return;
      }
      setConfirmDeleteArchivedProjectId('');
      setArchivedProjects(current => current.filter(project => project.id !== projectId));
      notify(t.projectDeleted);
    });
  }

  function downloadBackup(projectId = selectedProject?.id) {
    if (!projectId || busy || backupExportController.current) return;
    const controller = new AbortController();
    backupExportController.current = controller;
    backupExportCancelRequested.current = false;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const projectName = [...projects, ...archivedProjects].find(project => project.id === projectId)?.name ?? '';
    setBackupExportProgress({ attempt: 1, recordsWritten: 0, bytesWritten: 0, projectName });
    void run('backup', async () => {
      let lastProgressUpdate = 0;
      let url: string | undefined;
      let anchor: HTMLAnchorElement | undefined;
      try {
        const blob = await exportProjectBackup(projectId, async progress => {
          if (!projectLibraryMounted.current || backupExportController.current !== controller) return;
          const now = performance.now();
          if (progress.recordsWritten && now - lastProgressUpdate < 100) return;
          lastProgressUpdate = now;
          setBackupExportProgress({ ...progress, projectName });
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }, controller.signal);
        if (controller.signal.aborted || backupExportController.current !== controller) return;
        url = URL.createObjectURL(blob);
        anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `threadpack-project-${projectId.slice(0, 8)}-${backupFilenameProjectName(projectName)}.jsonl`;
        document.body.append(anchor); anchor.click();
        notify(t.projectBackupExported);
      } catch (value) {
        if (!controller.signal.aborted) throw value;
        if (backupExportCancelRequested.current && projectLibraryMounted.current && backupExportController.current === controller) {
          notify(t.projectBackupExportCancelled);
        }
      } finally {
        anchor?.remove();
        if (url) setTimeout(() => URL.revokeObjectURL(url!), 1500);
        if (backupExportController.current === controller) {
          backupExportController.current = null;
          if (projectLibraryMounted.current) setBackupExportProgress(null);
          if (backupExportCancelRequested.current && projectLibraryMounted.current) requestAnimationFrame(() => {
            if (trigger?.isConnected) trigger.focus();
            else backupImportHeading.current?.focus();
          });
        }
      }
    });
  }

  function downloadTaskClaimHistory() {
    if (taskClaimSyncing || !selectedProject || taskClaimsRecord?.phase !== 'ready') return;
    const contents = buildTaskClaimExport({
      project: { id: selectedProject.id, name: selectedProject.name }, claims: visibleTaskClaims,
      scope: taskClaimsFullHistory ? 'full' : 'recent', filteredView: taskClaimsFilteredView,
      taskFilter: taskClaimsTaskId || undefined, exportedAt: Date.now(),
    });
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = taskClaimHistoryFilename(selectedProject.id, 'json', taskClaimsTaskId || undefined);
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function downloadTaskClaimHistoryMarkdown() {
    if (taskClaimSyncing || !selectedProject || taskClaimsRecord?.phase !== 'ready') return;
    const contents = buildTaskClaimMarkdown({
      project: { id: selectedProject.id, name: selectedProject.name }, claims: visibleTaskClaims,
      scope: taskClaimsFullHistory ? 'full' : 'recent', filteredView: taskClaimsFilteredView,
      taskFilter: taskClaimsTaskId || undefined, exportedAt: Date.now(),
    });
    const url = URL.createObjectURL(new Blob([contents], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = taskClaimHistoryFilename(selectedProject.id, 'md', taskClaimsTaskId || undefined);
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function copyTaskClaimHistoryMarkdown() {
    if (taskClaimSyncing || !selectedProject || taskClaimsRecord?.phase !== 'ready') return;
    const scope = { projectId: selectedProject.id, generation: selectionGeneration };
    const read = taskClaimsRecord;
    const readGeneration = taskClaimsRequestRef.current;
    const copyScope = taskClaimsMarkdownScope;
    const copySequence = ++taskClaimsMarkdownCopySequence.current;
    setTaskClaimsMarkdownFallback(null);
    const taskId = taskClaimsTaskId;
    const includeFullHistory = taskClaimsFullHistory;
    const filteredView = taskClaimsFilteredView;
    const isCurrent = () => projectLibraryMounted.current && currentSelection(scope)
      && taskClaimsMarkdownCopySequence.current === copySequence
      && taskClaimsRequestRef.current === readGeneration
      && taskClaimsMarkdownScopeRef.current === copyScope
      && taskClaimsFullHistoryRef.current.has(scope.projectId) === includeFullHistory
      && (taskClaimsTaskFilterRef.current?.projectId === scope.projectId
        && taskClaimsTaskFilterRef.current.generation === scope.generation ? taskClaimsTaskFilterRef.current.taskId : '') === taskId;
    const contents = buildTaskClaimMarkdown({
      project: { id: selectedProject.id, name: selectedProject.name }, claims: visibleTaskClaims,
      scope: includeFullHistory ? 'full' : 'recent', filteredView,
      taskFilter: taskId || undefined, exportedAt: Date.now(),
    });
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(contents);
      if (isCurrent()) notify(t.projectTaskClaimsMarkdownCopied);
    } catch {
      if (isCurrent()) setTaskClaimsMarkdownFallback({ scope: copyScope, read, contents });
    }
  }

  function restoreBackup() {
    if (!backupFile || backupPreflight?.phase !== 'ready' || busy || restoreCheckpointBusy || backupRestoreController.current) return;
    const controller = new AbortController();
    backupRestoreController.current = controller;
    onCloseAvailabilityChange?.(false);
    setRestorePause(null);
    setBackupRestoreError('');
    let lastProgressPercent = -1;
    let lastCheckpointRecordCount = -1;
    let lastWaitingForOtherRestore: boolean | undefined;
    let waitingForOtherRestore = false;
    void run('backup-import', async () => {
      setBackupRestoreProgress({ recordsProcessed: 0, totalRecords: backupPreflight.result.totalRecords,
        checkpointRecordCount: 0,
        checkpointTotalRecords: backupPreflight.result.totalRecords - 1 - backupPreflight.result.recordCounts.migration
          - (backupPreflight.result.version === backupPreflight.result.targetVersion ? 1 : 0) });
      let restored;
      try {
        restored = await restoreProjectBackup(backupFile, progress => {
          if (progress.waitingForOtherRestore) waitingForOtherRestore = true;
          const percent = progress.totalRecords > 0 ? Math.floor(progress.recordsProcessed / progress.totalRecords * 100) : 0;
          if (percent === lastProgressPercent && progress.checkpointRecordCount === lastCheckpointRecordCount
            && progress.waitingForOtherRestore === lastWaitingForOtherRestore) return;
          lastProgressPercent = percent;
          lastCheckpointRecordCount = progress.checkpointRecordCount;
          lastWaitingForOtherRestore = progress.waitingForOtherRestore;
          setBackupRestoreProgress(progress);
        }, backupPreflight.result.sourceChainHash, controller.signal);
      } catch (value) {
        setRestoreCheckpointReadRetry(current => current + 1);
        if (controller.signal.aborted && value === controller.signal.reason) {
          if (waitingForOtherRestore) {
            setBackupRestoreProgress(null);
            setRestorePause('wait-cancelled');
          } else setRestorePause('paused');
          return;
        }
        setBackupRestoreProgress(null);
        setRestorePause(null);
        setBackupRestoreError(value instanceof Error ? value.message : t.projectStorageError);
        throw new Error(restoreErrorIsQuotaExceeded(value) ? t.projectBackupQuotaExceededRecoveryHint : t.projectBackupRestoreFailed);
      } finally {
        backupRestoreController.current = null;
      }
      setBackupCompletion({
        outcome: restored.alreadyImported ? 'already-imported' : restored.resumed ? 'resumed' : 'restored',
        projectId: restored.project.id,
        projectName: restored.project.name,
        sourceVersion: backupPreflight.result.version,
        targetVersion: backupPreflight.result.targetVersion,
        totalRecords: backupPreflight.result.totalRecords,
        recordCounts: { ...backupPreflight.result.recordCounts },
        manifestVerified: backupPreflight.result.manifestVerified,
        completedAt: new Date().toISOString(),
      });
      setBackupCompletionVisible(true);
      setBackupFile(null);
      setBackupPreflight(null);
      setBackupRestoreProgress(null);
      setBackupMemoryPreviewPage(0);
      await refreshProjects(restored.project.id);
      notify(restored.alreadyImported ? t.projectBackupAlreadyImported
        : restored.resumed ? t.projectBackupRestoreResumed : t.projectBackupRestored);
    }).finally(() => onCloseAvailabilityChange?.(true));
  }

  async function runDiagnostics() {
    if (diagnosticsInFlight.current || persistenceRequestInFlight.current) return;
    diagnosticsInFlight.current = true;
    setDiagnosticsBusy(true);
    setPersistenceRequestStatus('idle');
    setDiagnosticReport(null);
    setError('');
    try {
      const projectCountsResult = await getProjectLibraryCounts().then(
        value => ({ status: 'fulfilled' as const, value }),
        reason => ({ status: 'rejected' as const, reason }),
      );
      const projectStorageAvailable = projectCountsResult.status === 'fulfilled';
      let cryptoAvailable = false;
      try {
        if (window.crypto?.subtle) {
          await window.crypto.subtle.digest('SHA-256', new Uint8Array());
          cryptoAvailable = true;
        }
      } catch { cryptoAvailable = false; }

      const browserStorage = await readBrowserStorageDiagnostics(() => navigator.storage);

      setDiagnosticReport({
        format: 'threadpack.support-diagnostics.v2',
        generatedAt: new Date().toISOString(),
        language: lang,
        activeProjectCount: projectCountsResult.status === 'fulfilled' ? projectCountsResult.value.active : null,
        archivedProjectCount: projectCountsResult.status === 'fulfilled' ? projectCountsResult.value.archived : null,
        checks: {
          indexedDb: projectStorageAvailable ? 'available' : 'unavailable',
          webCrypto: cryptoAvailable ? 'available' : 'unavailable',
          secureContext: window.isSecureContext ? 'available' : 'unavailable',
          sharedFileAccess: sharedFileAvailable ? 'available' : 'unsupported',
          inboxFileAccess: inboxFileAvailable ? 'available' : 'unsupported',
          storageEstimate: browserStorage.status,
        },
        originStorageEstimate: {
          usageBytes: browserStorage.usageBytes,
          quotaBytes: browserStorage.quotaBytes,
          persistent: browserStorage.persistent,
        },
        runtimeEvents: getSupportEventSnapshot(),
        includesUserContent: false,
      });
    } catch {
      setError(t.projectDiagnosticFailed);
    } finally {
      diagnosticsInFlight.current = false;
      setDiagnosticsBusy(false);
    }
  }

  function storagePersistenceCapability(): StoragePersistenceCapability {
    try {
      const storage = navigator.storage;
      return typeof storage?.persisted === 'function' && typeof storage.persist === 'function' ? 'supported' : 'unsupported';
    } catch { return 'unavailable'; }
  }

  async function requestStoragePersistence() {
    if (persistenceRequestInFlight.current || diagnosticsInFlight.current || !diagnosticReport) return;
    persistenceRequestInFlight.current = true;
    const sequence = ++persistenceRequestSequence.current;
    const isCurrent = () => persistenceRequestMounted.current && sequence === persistenceRequestSequence.current;
    const updatePersistent = (persistent: boolean | null) => {
      if (isCurrent()) setDiagnosticReport(current => current ? {
        ...current, originStorageEstimate: { ...current.originStorageEstimate, persistent },
      } : current);
    };
    const finish = (status: PersistenceRequestStatus) => {
      if (isCurrent()) setPersistenceRequestStatus(status);
    };
    let latestPersistent: boolean | null = null;
    setPersistenceRequestStatus('requesting');
    try {
      const storage = navigator.storage;
      if (typeof storage?.persisted !== 'function' || typeof storage.persist !== 'function') {
        updatePersistent(null);
        finish('unsupported');
        return;
      }
      const readPersistent = async () => {
        try {
          const value: unknown = await storage.persisted();
          if (typeof value !== 'boolean') throw new Error('Storage persistence status is unavailable.');
          latestPersistent = value;
          return value;
        } catch (cause) {
          latestPersistent = null;
          throw cause;
        }
      };
      const alreadyPersistent = await readPersistent();
      updatePersistent(alreadyPersistent);
      if (!isCurrent()) return;
      if (alreadyPersistent) {
        finish('granted');
        return;
      }
      // This request is only reached from the explicit button. The decision is
      // origin-wide; it must not follow or mutate the currently selected project.
      const requested: unknown = await storage.persist();
      if (!isCurrent()) return;
      const verifiedPersistent = await readPersistent();
      updatePersistent(verifiedPersistent);
      finish(typeof requested !== 'boolean' ? 'error'
        : verifiedPersistent ? 'granted' : requested ? 'error' : 'denied');
    } catch {
      updatePersistent(latestPersistent);
      finish('error');
    } finally {
      persistenceRequestInFlight.current = false;
    }
  }

  function downloadDiagnosticReport() {
    if (!supportReport) return;
    setSupportReportDownloadFailed(false);
    let objectUrl: string | undefined;
    let anchor: HTMLAnchorElement | undefined;
    try {
      const blob = new Blob([supportReportJson], { type: 'application/json' });
      objectUrl = URL.createObjectURL(blob);
      anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `threadpack-support-report-${supportReport.generatedAt.replace(/[:.]/g, '-')}.json`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl!), 1500);
    } catch {
      anchor?.remove();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setSupportReportDownloadFailed(true);
    }
  }

  function selectSupportReportForManualCopy(): boolean {
    try {
      supportReportPreview.current?.setAttribute('open', '');
      const output = supportReportOutput.current;
      const selection = window.getSelection();
      if (!output || !selection) return false;
      output.focus();
      const range = document.createRange();
      range.selectNodeContents(output);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    } catch { return false; }
  }

  async function copyDiagnosticReport() {
    if (!supportReportJson) return;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(supportReportJson);
      setSupportReportCopyState('copied');
    } catch {
      selectSupportReportForManualCopy();
      setSupportReportCopyState('manual');
    }
  }

  function downloadMigrationReceipt() {
    if (!backupCompletion) return;
    if (error === t.projectBackupReceiptDownloadFailed) setError('');
    const receipt = {
      format: 'threadpack.migration-receipt.v1',
      outcome: backupCompletion.outcome,
      projectId: backupCompletion.projectId,
      projectName: backupCompletion.projectName,
      sourceVersion: backupCompletion.sourceVersion,
      targetVersion: backupCompletion.targetVersion,
      completedAt: backupCompletion.completedAt,
      totalRecords: backupCompletion.totalRecords,
      recordCounts: backupCompletion.recordCounts,
      recordValidation: backupCompletion.outcome === 'already-imported'
        ? 'verified-during-original-import' : 'verified-during-this-restore',
      manifestStatus: backupCompletion.manifestVerified ? 'verified' : 'not-present-legacy',
      trustDisposition: 'untrusted-import',
      signed: false,
      authenticatesBackupSource: false,
      verifiesRealWorldClaims: false,
    } as const;
    let objectUrl: string | undefined;
    let anchor: HTMLAnchorElement | undefined;
    try {
      const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
      objectUrl = URL.createObjectURL(blob);
      anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `threadpack-migration-receipt-${receipt.completedAt.replace(/[:.]/g, '-')}.json`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl!), 1500);
    } catch {
      anchor?.remove();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setError(t.projectBackupReceiptDownloadFailed);
    }
  }

  function diagnosticStatusText(status: DiagnosticStatus) {
    return status === 'available' ? t.projectDiagnosticAvailable : status === 'unsupported' ? t.projectDiagnosticUnsupported : t.projectDiagnosticUnavailable;
  }

  function persistenceRequestFeedback(status: PersistenceRequestStatus): string | null {
    if (status === 'requesting') return t.projectPersistenceRequesting;
    if (status === 'granted') return t.projectPersistenceGranted;
    if (status === 'denied') return t.projectPersistenceDenied;
    if (status === 'unsupported') return t.projectPersistenceUnsupported;
    if (status === 'error') return t.projectPersistenceFailed;
    return null;
  }

  function formatBytes(value: number | null) {
    return value === null ? t.projectDiagnosticUnknown : `${new Intl.NumberFormat(lang).format(value)} ${t.projectBackupRestoreBytes}`;
  }

  function formatBackupPreflightSummary(result: Pick<ProjectBackupPreflightResult, 'recordCounts' | 'version' | 'totalRecords'>) {
    const counts = result.recordCounts;
    const values = {
      version: result.version,
      records: result.totalRecords,
      sessions: counts.session,
      revisions: counts.revision,
      facts: counts.memory,
      updates: counts.update,
      claims: counts.claim,
      trust: counts.trust_state + counts.trust_event,
      migrations: counts.migration,
    };
    return t.projectBackupPreflightSummary.replace(/\{(\w+)\}/g, (_match, key: string) =>
      new Intl.NumberFormat(lang).format(values[key as keyof typeof values]));
  }

  function formatBackupPreflightVersionPath(result: Pick<ProjectBackupPreflightResult, 'version' | 'targetVersion'>) {
    return t.projectBackupPreflightVersionPath
      .replace('{source}', new Intl.NumberFormat(lang).format(result.version))
      .replace('{target}', new Intl.NumberFormat(lang).format(result.targetVersion));
  }

  function formatBackupMigrationPreview(result: ProjectBackupPreflightResult) {
    return t.projectBackupMigrationPreview
      .replace('{aiConfirmed}', new Intl.NumberFormat(lang).format(result.declaredAiConfirmedMemoryCount));
  }

  function formatBackupMemoryPreviewEntry(result: ProjectBackupPreflightResult, index: number) {
    const entry = readProjectBackupMemoryPreviewEntry(result.memoryPreview, index);
    const categoryKeys: Record<MemoryCategory, TranslationKey> = {
      goal: 'goal', decision: 'decisions', preference: 'memoryPreference', constraint: 'constraints', task: 'nextSteps',
      risk: 'memoryRisk', 'open-question': 'memoryOpenQuestion',
    };
    const statusKeys: Record<MemoryStatus, TranslationKey> = {
      confirmed: 'projectBackupMemoryStatusConfirmed', proposed: 'projectBackupMemoryStatusProposed', 'needs-review': 'projectBackupMemoryStatusNeedsReview',
      rejected: 'projectBackupMemoryStatusRejected', superseded: 'projectBackupMemoryStatusSuperseded', expired: 'projectBackupMemoryStatusExpired', revoked: 'projectBackupMemoryStatusRevoked',
    };
    const originLabel = (origin: MemoryOrigin) => origin === 'ai' ? t.memoryOriginAI : t.memoryOriginUser;
    const trustLabel = entry.trustDisposition === 'confirmation-unverified' ? t.projectBackupMemoryPreviewConfirmationUnverified
      : entry.trustDisposition === 'lifecycle-unverified' ? t.projectBackupMemoryPreviewLifecycleUnverified
        : t.projectBackupMemoryPreviewNoTrustTransition;
    return t.projectBackupMemoryPreviewEntry
      .replace('{entry}', new Intl.NumberFormat(lang).format(entry.ordinal))
      .replace('{category}', t[categoryKeys[entry.category]])
      .replace('{origin}', originLabel(entry.origin))
      .replace('{sourceStatus}', t[statusKeys[entry.sourceStatus]])
      .replace('{projectedStatus}', t[statusKeys[entry.projectedStatus]])
      .replace('{trust}', trustLabel);
  }

  const formatDate = (value: number) => dateFormatter.format(new Date(value));

  return <div className="project-library">
    <div className="dialog-eyebrow"><Archive size={17} />{t.projects}</div>
    <div className="project-library-heading"><div><h2 ref={backupImportHeading} tabIndex={-1}>{t.projectsTitle}</h2><p className="dialog-subtitle">{t.projectsHint}</p></div><div className="project-library-heading-actions">
      {backupCompletion && !backupCompletionVisible && <button className="button secondary small" aria-controls="project-backup-completion" aria-expanded={backupCompletionVisible} onClick={() => setBackupCompletionVisible(true)}>{t.projectBackupCompletionShow}</button>}
      <button ref={backupImportButton} className="button secondary small" disabled={!!busy || !!backupFile} onClick={() => openBackupPicker()}><Upload size={14} />{t.projectBackupImport}</button>
    </div></div>
    {backupExportProgress && <section className="project-backup-progress" aria-busy="true">
      <p role="status">{t.projectBackupExporting.replace('{project}', backupExportProgress.projectName)}{' '}
        {t.projectBackupExportProgress.replace('{records}', numberFormatter.format(backupExportProgress.recordsWritten))
          .replace('{bytes}', numberFormatter.format(backupExportProgress.bytesWritten))
          .replace('{attempt}', numberFormatter.format(backupExportProgress.attempt))}</p>
      <progress aria-label={t.projectBackupExport} />
      <button type="button" className="button secondary small" onClick={() => {
        backupExportCancelRequested.current = true;
        backupExportController.current?.abort();
      }}>{t.cancel}</button>
    </section>}
    {backupCompletion && <section id="project-backup-completion" className="project-backup-completion" aria-labelledby="project-backup-completion-heading" hidden={!backupCompletionVisible}>
      <div><h3 id="project-backup-completion-heading">{t.projectBackupCompletionTitle}</h3><p role="status">{backupCompletion.outcome === 'already-imported' ? t.projectBackupCompletionAlreadyImported
        : backupCompletion.outcome === 'resumed' ? t.projectBackupCompletionResumed : t.projectBackupCompletionRestored}</p></div>
      <dl>
        <div><dt>{t.projectBackupRestoreProject}</dt><dd>{backupCompletion.projectName}</dd></div>
        <div><dt>{t.projectBackupCompletionVersion}</dt><dd>{t.projectBackupCompletionVersionPath
          .replace('{source}', new Intl.NumberFormat(lang).format(backupCompletion.sourceVersion))
          .replace('{target}', new Intl.NumberFormat(lang).format(backupCompletion.targetVersion))}</dd></div>
      </dl>
      <p>{formatBackupPreflightSummary({ version: backupCompletion.sourceVersion, totalRecords: backupCompletion.totalRecords, recordCounts: backupCompletion.recordCounts })}</p>
      <p>{backupCompletion.manifestVerified ? t.projectBackupCompletionManifestVerified : t.projectBackupCompletionLegacyValidated}</p>
      <p>{t.projectBackupCompletionTrust}</p>
      <p>{t.projectBackupReceiptTrustNotice}</p>
      <button className="button secondary small" onClick={downloadMigrationReceipt}><ArrowDownToLine size={14} />{t.projectBackupReceiptDownload}</button>
      <button className="button secondary small" onClick={() => setBackupCompletionVisible(false)}>{t.projectBackupCompletionDismiss}</button>
    </section>}
    <input ref={backupInput} className="file-input" type="file" accept=".jsonl,application/x-ndjson,application/json" aria-label={t.projectBackupImport} onChange={event => { selectBackupFile(event.target.files?.[0] ?? null); event.target.value = ''; }} />
    {error && <div className="project-error" role="alert"><p>{error}</p>
      {error === t.projectBackupQuotaExceededRecoveryHint && <button type="button" className="button secondary small" disabled={diagnosticsBusy}
        onClick={() => { void runDiagnostics(); diagnosticHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          diagnosticHeading.current?.focus({ preventScroll: true }); }}>{diagnosticsBusy ? t.projectDiagnosticRunning : t.projectBackupOpenStorageDiagnostics}</button>}
      {rejectedProposalMemoryNavigation && error === t.memoryRejectedTopicReconsiderationRequired
        && rejectedProposalMemoryNavigation.projectId === selectedProjectId
        && rejectedProposalMemoryNavigation.generation === selectionGeneration
        && currentSelection(rejectedProposalMemoryNavigation)
        && scopedProposals.some(proposal => proposal.projectId === rejectedProposalMemoryNavigation.projectId
          && proposal.id === rejectedProposalMemoryNavigation.proposalId && proposal.status === 'pending')
        && <button type="button" className="button secondary small" disabled={!!busy}
          onClick={() => focusRejectedMemoryForProposal(rejectedProposalMemoryNavigation)}>{t.memoryTimelineViewFact}</button>}
      {backupRestoreError && <details><summary>{t.projectBackupRestoreTechnicalDetails}</summary><p>{backupRestoreError}</p></details>}</div>}
    {createdProjectRefreshRetryId && <div className="project-error project-create-refresh-error" role="alert">
      <p>{t.projectCreatedRefreshFailed.replace('{name}', projects.find(project => project.id === createdProjectRefreshRetryId)?.name ?? createdProjectRefreshRetryId)}</p>
      <button type="button" className="button secondary small" data-testid="project-create-refresh-retry"
        disabled={!!busy} onClick={retryCreatedProjectRefresh}>{t.projectSessionRetry}</button>
    </div>}
    {inactiveRestoreCheckpoints !== null && inactiveRestoreCheckpoints.length > 0 && <section className="project-backup-restore" aria-label={t.projectRestoreCheckpointTitle} aria-busy={restoreCheckpointBusy}>
      <div><h3>{t.projectRestoreCheckpointTitle}</h3><p>{t.projectRestoreCheckpointDescription}</p></div>
      <ul>{inactiveRestoreCheckpoints.map(checkpoint => <li key={checkpoint.projectId}>
        <strong>{checkpoint.projectName}</strong>
        <p>{t.projectRestoreCheckpointProgress.replace('{count}', numberFormatter.format(Math.max(0, checkpoint.recordCount - 1)))}</p>
        <p>{t.projectRestoreCheckpointUntil.replace('{date}', dateFormatter.format(new Date(checkpoint.resumeUntil)))}</p>
        <button className="button secondary small" type="button" disabled={!!busy || !!backupFile || restoreCheckpointBusy
          || restoreCheckpointConfirmation?.projectId === checkpoint.projectId}
          onClick={() => openBackupPicker(checkpoint)}>{t.projectRestoreCheckpointResume}</button>
        {restoreCheckpointConfirmation?.projectId === checkpoint.projectId
          ? <div role="group" aria-label={t.projectRestoreCheckpointConfirmTitle}>
            <p>{t.projectRestoreCheckpointConfirmDescription}</p>
            <button ref={restoreCheckpointConfirmButton} className="button danger small" type="button" disabled={restoreCheckpointBusy || busy === 'backup-import'}
              onClick={() => void discardRestoreCheckpoint(checkpoint)}>
              {restoreCheckpointBusy ? t.projectRestoreCheckpointDiscarding : t.projectRestoreCheckpointConfirm}
            </button>
            <button className="button secondary small" type="button" disabled={restoreCheckpointBusy}
              onClick={cancelRestoreCheckpointDiscard}>{t.cancel}</button>
          </div>
          : <button className="button secondary small" type="button" disabled={restoreCheckpointBusy || busy === 'backup-import'}
            onClick={event => {
              restoreCheckpointDiscardTrigger.current = event.currentTarget;
              setRestoreCheckpointConfirmation(checkpoint);
            }}>{t.projectRestoreCheckpointDiscard}</button>}
      </li>)}</ul>
      {restoreCheckpointError && <><p className="project-error" role="alert">{restoreCheckpointError}</p>
        {restoreCheckpointError === t.projectRestoreCheckpointLoadFailed && <button type="button" className="button secondary small"
          disabled={restoreCheckpointReadLoading} onClick={retryInactiveRestoreCheckpointRead}>{t.projectSessionRetry}</button>}</>}
    </section>}
    {inactiveRestoreCheckpoints === null && restoreCheckpointError && <div className="project-error" role="alert"><p>{restoreCheckpointError}</p>
      {restoreCheckpointError === t.projectRestoreCheckpointLoadFailed && <button type="button" className="button secondary small"
        disabled={restoreCheckpointReadLoading} onClick={retryInactiveRestoreCheckpointRead}>{t.projectSessionRetry}</button>}</div>}
    {backupFile && <section className="project-backup-restore" aria-label={t.projectBackupRestoreTitle} aria-busy={backupPreflight?.phase === 'scanning' || busy === 'backup-import'}>
      <div><h3>{t.projectBackupRestoreTitle}</h3><p>{t.projectBackupRestoreInstructions}</p></div>
      <dl>
        <div><dt>{t.projectBackupRestoreFile}</dt><dd>{backupFile.name}</dd></div>
        {backupPreflight?.phase === 'ready' && <div><dt>{t.projectBackupRestoreProject}</dt><dd>{backupPreflight.result.projectName}</dd></div>}
        <div><dt>{t.projectBackupRestoreSize}</dt><dd>{new Intl.NumberFormat(lang).format(backupFile.size)} {t.projectBackupRestoreBytes}</dd></div>
      </dl>
      <p className="project-backup-restore-migration">{t.projectBackupMigrationGuide}</p>
      <p>{t.projectBackupRestoreTrustNotice}</p>
      {backupPreflight?.phase === 'scanning' && <div className="project-backup-progress" role="status">
        <span>{t.projectBackupPreflightScanning}</span>
        <progress aria-label={t.projectBackupPreflightScanning} max={backupFile.size || 1} value={Math.min(backupPreflight.bytesRead, backupFile.size)} />
        <small>{t.projectBackupPreflightProgress
          .replace('{processed}', new Intl.NumberFormat(lang).format(backupPreflight.bytesRead))
          .replace('{total}', new Intl.NumberFormat(lang).format(backupFile.size))}</small>
      </div>}
      {backupPreflight?.phase === 'ready' && <div className="project-backup-preflight" aria-label={t.projectBackupPreflightReady}>
        <strong role="status" aria-label={t.projectBackupPreflightReady}>{t.projectBackupPreflightReady}</strong>
        <p>{formatBackupPreflightVersionPath(backupPreflight.result)}</p>
        <p>{formatBackupPreflightSummary(backupPreflight.result)}</p>
        <p>{formatBackupMigrationPreview(backupPreflight.result)}</p>
        <small>{backupPreflight.result.manifestVerified ? t.projectBackupPreflightManifest : t.projectBackupPreflightLegacy}</small>
        {backupPreflight.result.memoryPreview.entryCount > 0 && (() => {
          const preview = backupPreflight.result.memoryPreview;
          const pageCount = Math.ceil(preview.entryCount / BACKUP_MEMORY_PREVIEW_PAGE_SIZE);
          const page = Math.min(backupMemoryPreviewPage, pageCount - 1);
          const first = page * BACKUP_MEMORY_PREVIEW_PAGE_SIZE;
          const end = Math.min(first + BACKUP_MEMORY_PREVIEW_PAGE_SIZE, preview.entryCount);
          return <details className="project-backup-memory-preview">
            <summary>{t.projectBackupMemoryPreviewSummary.replace('{count}', new Intl.NumberFormat(lang).format(preview.entryCount))}</summary>
            <p>{t.projectBackupMemoryPreviewExplanation.replace('{time}', dateFormatter.format(new Date(preview.evaluatedAt)))}</p>
            <ol start={first + 1}>{Array.from({ length: end - first }, (_, offset) => first + offset).map(index =>
              <li key={index}>{formatBackupMemoryPreviewEntry(backupPreflight.result, index)}</li>)}</ol>
            {pageCount > 1 && <div className="project-backup-memory-preview-pages">
              <button className="button secondary small" disabled={page === 0} onClick={() => setBackupMemoryPreviewPage(page - 1)}>{t.projectBackupMemoryPreviewPrevious}</button>
              <span>{t.projectBackupMemoryPreviewPage.replace('{page}', new Intl.NumberFormat(lang).format(page + 1)).replace('{pages}', new Intl.NumberFormat(lang).format(pageCount))}</span>
              <button className="button secondary small" disabled={page + 1 >= pageCount} onClick={() => setBackupMemoryPreviewPage(page + 1)}>{t.projectBackupMemoryPreviewNext}</button>
            </div>}
          </details>;
        })()}
      </div>}
      {backupPreflight?.phase === 'failed' && <div className="project-backup-preflight-error" role="alert">
        <p>{backupPreflight.errorCode === PROJECT_BACKUP_UNSUPPORTED_VERSION_CODE
          ? t.projectBackupPreflightUnsupportedVersion : t.projectBackupPreflightFailed}</p>
        <details><summary>{t.projectBackupRestoreTechnicalDetails}</summary><p>{backupPreflight.error}</p></details>
      </div>}
      {requestedRestoreCheckpoint.current && <p className="memory-unverified-note" role="status">
        {t.projectRestoreCheckpointSelected.replace('{name}', requestedRestoreCheckpoint.current.projectName)}
      </p>}
      {requestedRestoreCheckpoint.current && backupPreflight?.phase === 'ready'
        && backupPreflight.result.sourceChainHash !== requestedRestoreCheckpoint.current.sourceChainHash
        && <p className="project-error" role="alert">{t.projectRestoreCheckpointMismatch}</p>}
      {busy === 'backup-import' && backupRestoreProgress && <div className="project-backup-progress" role="status">
        {backupRestoreProgress.waitingForOtherRestore ? <span>{t.projectBackupRestoreWaitingForOtherTab}</span>
          : backupRestoreProgress.recordsProcessed >= backupRestoreProgress.totalRecords
            ? <span>{t.projectBackupRestoreFinalizing}</span>
            : <span>{t.projectBackupRestoreProgress
              .replace('{processed}', new Intl.NumberFormat(lang).format(backupRestoreProgress.recordsProcessed))
              .replace('{total}', new Intl.NumberFormat(lang).format(backupRestoreProgress.totalRecords))}</span>}
        <progress aria-label={t.projectBackupRestoring} max={backupRestoreProgress.totalRecords}
          value={backupRestoreProgress.waitingForOtherRestore ? 0
            : backupRestoreProgress.recordsProcessed >= backupRestoreProgress.totalRecords
              ? Math.max(0, backupRestoreProgress.totalRecords - 1) : backupRestoreProgress.recordsProcessed} />
      </div>}
      {restorePause && <p role="status">{restorePause === 'pausing' ? t.projectBackupPausing
        : restorePause === 'wait-cancelled' ? t.projectBackupRestoreWaitCancelled
          : t.projectBackupPaused.replace('{processed}', numberFormatter.format(backupRestoreProgress?.checkpointRecordCount ?? 0))
            .replace('{total}', numberFormatter.format(backupRestoreProgress?.checkpointTotalRecords ?? 0))}</p>}
      <div className="project-backup-restore-actions">
        {busy === 'backup-import' && backupRestoreProgress && backupRestoreProgress.recordsProcessed > 0
          && (backupRestoreProgress.waitingForOtherRestore
            || backupRestoreProgress.recordsProcessed < backupRestoreProgress.totalRecords) && <button type="button"
            className="button secondary small" disabled={!!restorePause} onClick={() => {
              setRestorePause('pausing');
              backupRestoreController.current?.abort();
            }}>{backupRestoreProgress.waitingForOtherRestore ? t.projectBackupRestoreStopWaiting : t.projectBackupPause}</button>}
        {backupPreflight?.phase === 'failed' && <button className="button secondary small" disabled={!!busy} onClick={() => startBackupPreflight(backupFile)}>{t.projectBackupPreflightRetry}</button>}
        <button className="button primary small" data-testid={backupRestoreError ? 'project-backup-restore-retry' : 'project-backup-restore-confirm'}
          disabled={!!busy || restoreCheckpointBusy || backupPreflight?.phase !== 'ready' || !!requestedRestoreCheckpoint.current
            && backupPreflight.result.sourceChainHash !== requestedRestoreCheckpoint.current.sourceChainHash}
          onClick={restoreBackup}><Upload size={14} />{busy === 'backup-import' ? t.projectBackupRestoring
            : restorePause === 'paused' || restorePause === 'wait-cancelled' ? t.projectBackupResume
              : backupRestoreError ? t.projectBackupRestoreRetry : t.projectBackupRestoreConfirm}</button>
        <button className="button secondary small" disabled={!!busy} onClick={clearBackupSelection}>{t.cancel}</button>
      </div>
    </section>}
    <section className="project-diagnostics" aria-label={t.projectDiagnosticTitle} aria-busy={diagnosticsBusy || persistenceRequestStatus === 'requesting'}>
      <div className="project-diagnostics-heading"><div><h3 ref={diagnosticHeading} tabIndex={-1}><Stethoscope size={15} />{t.projectDiagnosticTitle}</h3><p>{t.projectDiagnosticIntro}</p></div>
        <button className="button secondary small" disabled={diagnosticsBusy || persistenceRequestInFlight.current || !!busy} onClick={() => void runDiagnostics()}>{diagnosticsBusy ? t.projectDiagnosticRunning : t.projectDiagnosticRun}</button>
      </div>
      {diagnosticReport && <div className="project-diagnostics-result" aria-live="polite">
        <p>{t.projectDiagnosticProjectCounts.replace('{active}', String(diagnosticReport.activeProjectCount ?? '—')).replace('{archived}', String(diagnosticReport.archivedProjectCount ?? '—'))}</p>
        <ul>
          {([
            ['indexedDb', t.projectDiagnosticIndexedDb, t.projectDiagnosticIndexedDbGuidance],
            ['webCrypto', t.projectDiagnosticCrypto, t.projectDiagnosticCryptoGuidance],
            ['secureContext', t.projectDiagnosticSecureContext, t.projectDiagnosticSecureContextGuidance],
            ['sharedFileAccess', t.projectDiagnosticSharedFiles, t.projectDiagnosticSharedFilesGuidance],
            ['inboxFileAccess', t.projectDiagnosticInboxFiles, t.projectDiagnosticInboxFilesGuidance],
            ['storageEstimate', t.projectDiagnosticBrowserStorage, t.projectDiagnosticStorageEstimateGuidance],
          ] as const).map(([id, label, guidance]) => <li key={id}>
            <span>{label}{diagnosticReport.checks[id] !== 'available' && <small style={{ display: 'block', fontWeight: 400, lineHeight: 1.4 }}>{guidance}</small>}</span>
            <strong data-status={diagnosticReport.checks[id]}>{diagnosticStatusText(diagnosticReport.checks[id])}</strong>
          </li>)}
        </ul>
        <p>{t.projectDiagnosticStorageValues.replace('{usage}', formatBytes(diagnosticReport.originStorageEstimate.usageBytes)).replace('{quota}', formatBytes(diagnosticReport.originStorageEstimate.quotaBytes))}</p>
        {storageEstimateNearQuota(diagnosticReport.originStorageEstimate.usageBytes, diagnosticReport.originStorageEstimate.quotaBytes)
          && <p className="project-backup-warning" role="status">{t.projectDiagnosticStorageHighWarning}</p>}
        <p>{t.projectDiagnosticPersistence.replace('{status}', diagnosticReport.originStorageEstimate.persistent === null
          ? t.projectDiagnosticUnknown : diagnosticStatusText(diagnosticReport.originStorageEstimate.persistent ? 'available' : 'unavailable'))}</p>
        {diagnosticReport.originStorageEstimate.persistent !== true && storagePersistenceSupported && <button className="button secondary small project-persistence-request" type="button"
          disabled={persistenceRequestStatus === 'requesting' || diagnosticsBusy || persistenceRequestInFlight.current}
          onClick={() => void requestStoragePersistence()}>
          {persistenceRequestStatus === 'requesting' ? t.projectPersistenceRequesting : t.projectPersistenceRequest}
        </button>}
        {diagnosticReport.originStorageEstimate.persistent !== true && storagePersistenceCapabilityStatus === 'unsupported' && persistenceRequestStatus !== 'unsupported' && <p role="status">{t.projectPersistenceUnsupported}</p>}
        {diagnosticReport.originStorageEstimate.persistent !== true && storagePersistenceCapabilityStatus === 'unavailable' && <p role="status">
          {t.projectDiagnosticPersistence.replace('{status}', t.projectDiagnosticUnavailable)}
        </p>}
        {persistenceRequestFeedback(persistenceRequestStatus) && <p className="project-persistence-feedback" role={persistenceRequestStatus === 'error' ? 'alert' : 'status'}>
          {persistenceRequestFeedback(persistenceRequestStatus)}
        </p>}
        <p className="project-persistence-scope">{t.projectPersistenceScope} {t.projectPersistenceBackupHint}</p>
        <button className="button secondary small project-persistence-request" type="button"
          disabled={!selectedProject || !!busy} onClick={() => downloadBackup()}>
          <ArrowDownToLine size={14} />{t.projectPersistenceBackupAction}
        </button>
        <p>{t.projectDiagnosticGeneratedAt.replace('{time}', dateFormatter.format(new Date(diagnosticReport.generatedAt)))}</p>
        <p>{t.projectDiagnosticPrivacy}</p>
        <section className="project-support-events" aria-labelledby="project-support-events-heading">
          <h4 id="project-support-events-heading">{t.projectSupportRuntimeEvents}</h4>
          <p>{t.projectSupportRuntimeEventsHint}</p>
          {runtimeEvents.length > 0
            ? <><ol>{runtimeEvents.map((event, index) => <li key={`${event.occurredAt}-${event.code}-${index}`}>
              <time dateTime={event.occurredAt}>{new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(event.occurredAt))}</time>
              <span>{t[supportEventLabelKeys[event.code]]}</span>
              <code aria-label={`${t.projectSupportEventCode}: ${event.code}`}>{event.code}</code>
            </li>)}</ol><button className="button secondary small" type="button" onClick={clearSupportEvents}>{t.projectSupportClearEvents}</button></>
            : <p role="status">{t.projectSupportNoRuntimeEvents}</p>}
        </section>
        <p>{t.projectSupportReportHint}</p>
        <label className="project-support-field"><span>{t.projectSupportIssueSummary}</span><textarea maxLength={2000} rows={2} value={supportIssueSummary} onChange={event => setSupportIssueSummary(event.target.value)} /></label>
        <label className="project-support-field"><span>{t.projectSupportReproductionSteps}</span><textarea maxLength={5000} rows={4} value={supportReproductionSteps} onChange={event => setSupportReproductionSteps(event.target.value)} /></label>
        <p>{t.projectSupportReportPrivacy}</p>
        {supportReportJson && <details ref={supportReportPreview} className="project-support-report-preview">
          <summary>{t.projectSupportReportPreview}</summary>
          <pre ref={supportReportOutput} tabIndex={0} aria-label={t.projectSupportReportPreview}
            style={{ maxHeight: '24rem', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{supportReportJson}</pre>
        </details>}
        {supportReportCopyState === 'copied' && <p role="status">{t.projectSupportReportCopied}</p>}
        {supportReportCopyState === 'manual' && <p role="alert">{t.projectSupportReportCopyFailed}</p>}
        {supportReportDownloadFailed && <p className="project-error" role="alert">{t.projectSupportReportDownloadFailed}</p>}
        <button className="button secondary small" disabled={!supportReportJson} onClick={() => void copyDiagnosticReport()}><Clipboard size={14} />{t.projectSupportReportCopy}</button>
        <button className="button secondary small" data-testid={supportReportDownloadFailed ? 'project-support-report-retry' : 'project-support-report-download'}
          disabled={!supportIssueSummary.trim() || !supportReproductionSteps.trim()} onClick={downloadDiagnosticReport}><ArrowDownToLine size={14} />
          {supportReportDownloadFailed ? t.projectSessionRetry : t.projectDiagnosticDownload}</button>
      </div>}
    </section>
    {projectsReadFailed && <section className="project-library-read-error" role="alert">
      <p>{globalThis.indexedDB ? t.projectLibraryLoadFailed : t.projectStorageError}</p>
      <button type="button" className="button secondary small" disabled={projectsLoading}
        onClick={() => void loadProjectLists(true)}><RefreshCw size={13} />{t.projectSessionRetry}</button>
    </section>}
    {firstProjectSetup ? <section className="project-first-setup" aria-labelledby="project-first-setup-title">
      <h3 id="project-first-setup-title">{t.projectSetupTitle}</h3>
      <p>{t.projectSetupHint}</p>
      <div className="project-fields project-first-setup-fields">
        <label><span>{t.projectName}</span><input ref={projectCreateNameInput} autoFocus={firstProjectSetup} value={newName} maxLength={100} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && newName.trim()) create(); }} /></label>
        <label><span>{t.projectStatus}</span><textarea value={newSummary} maxLength={10_000} rows={2} onChange={event => setNewSummary(event.target.value)} /></label>
        <label><span>{t.projectImportantNotes}</span><textarea value={newImportantNotes} maxLength={20_000} rows={3} onChange={event => setNewImportantNotes(event.target.value)} /></label>
      </div>
      <div className="project-first-setup-actions">
        <button className="button primary small" disabled={!!busy || !newName.trim()} onClick={() => create()}><FolderPlus size={14} />{t.projectCreate}</button>
        {activeSession && <button className="button secondary small" disabled={!!busy || !newName.trim()}
          onClick={() => create(true)}><Archive size={14} />{t.projectCreateWithCurrentConversation}</button>}
      </div>
    </section> : !projectsLoading && !projectsReadFailed && <>
      <div className="project-create-row"><label><span>{t.projectName}</span><input ref={projectCreateNameInput} value={newName} maxLength={100} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && newName.trim()) create(); }} /></label><button className="button primary small" disabled={!!busy || !newName.trim()} onClick={() => create()}><FolderPlus size={14} />{t.projectCreate}</button>
        {activeSession && <button className="button secondary small" disabled={!!busy || !newName.trim()}
          onClick={() => create(true)}><Archive size={14} />{t.projectCreateWithCurrentConversation}</button>}</div>
      <details ref={projectCreateDetails} className="project-create-details">
        <summary>{t.projectCreateOptionalDetails}</summary>
        <div className="project-fields">
          <label><span>{t.projectStatus}</span><textarea value={newSummary} maxLength={10_000} rows={2} onChange={event => setNewSummary(event.target.value)} /></label>
          <label><span>{t.projectImportantNotes}</span><textarea value={newImportantNotes} maxLength={20_000} rows={3} onChange={event => setNewImportantNotes(event.target.value)} /></label>
        </div>
      </details>
    </>}
    {!projectsLoading && !projectsReadFailed && (projects.length > 0 || archivedProjects.length > 0) && <label className="project-search">
      <Search size={14} aria-hidden="true" />
      <input ref={projectSearchInput} type="search" maxLength={200} value={projectSearch} aria-label={t.projectLibrarySearch}
        placeholder={t.projectLibrarySearch} onChange={event => setProjectSearch(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape' && projectSearch) { event.preventDefault(); event.stopPropagation(); setProjectSearch(''); } }} />
    </label>}
    {!!projectNameQuery && <p role="status" aria-live="polite" aria-atomic="true" style={{ position: 'absolute', width: 1, height: 1,
      padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0 }}>
      {t.projectLibrarySearchCount
        .replace('{active}', numberFormatter.format(visibleProjects.length))
        .replace('{archived}', numberFormatter.format(visibleArchivedProjects.length))}
    </p>}
    <div className={projectGridClass}>
      <section className="project-list" aria-label={t.projects} aria-busy={projectsLoading}>
        <p role="status" aria-live="polite" aria-atomic="true" style={{ position: 'absolute', width: 1, height: 1,
          padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0 }}>
          {projectSelectionAnnouncement && t.projectSelectionAnnouncement.replace('{name}', projectSelectionAnnouncement)}
        </p>
        {projectsLoading && <p className="project-empty" role="status" aria-live="polite">{t.projectLoading}</p>}
        {[...(pinnedSelectedProject ? [pinnedSelectedProject] : []), ...visibleProjects].map(project => {
          const pinned = project.id === pinnedSelectedProject?.id;
          const idLabel = projectIdSuffix(project);
          return <button key={project.id} data-project-id={project.id} className={`project-list-item ${selectedProjectId === project.id ? 'active' : ''}${pinned ? ' search-pinned' : ''}`} aria-pressed={selectedProjectId === project.id} disabled={!!busy} onClick={() => selectProject(project.id)}>
            {pinned && <small className="project-list-pinned-label">{t.projectLibrarySelectedOutsideSearch}</small>}
            <strong>{project.name}</strong><small>{formatDate(project.updatedAt)}{idLabel && ` · ${idLabel}`}</small>{project.summary.trim() && <small className="project-list-status">{t.projectStatus}: {project.summary}</small>}
          </button>;
        })}
        {!!visibleArchivedProjects.length && <section className="project-archived-list" aria-label={t.projectArchivedList}>
          <div className="project-archived-heading"><h3>{t.projectArchivedList}</h3><small>{t.projectArchiveNote}</small></div>
          {visibleArchivedProjects.map(project => {
            const idLabel = projectIdSuffix(project);
            return <article className="project-archived-item" key={project.id} data-project-id={project.id}>
              <div><strong>{project.name}</strong><small>{t.projectArchivedOn} {formatDate(project.archivedAt!)}</small>{idLabel && <small>{idLabel}</small>}{project.summary.trim() && <small className="project-list-status">{t.projectStatus}: {project.summary}</small>}</div>
              <button ref={element => {
                if (element) archivedRestoreButtons.current.set(project.id, element);
                else archivedRestoreButtons.current.delete(project.id);
              }} className="text-button" disabled={!!busy} onClick={() => restoreArchiveItem(project.id)}>{t.projectArchiveRestore}</button>
              <button className="text-button" disabled={!!busy} onClick={() => downloadBackup(project.id)}><ArrowDownToLine size={13} />{t.projectBackupExport}</button>
              <button className="text-button" disabled={!!busy} onClick={() => removeArchivedProject(project.id)}><Trash2 size={13} />{t.projectDelete}</button>
              {confirmDeleteArchivedProjectId === project.id && <div className="project-confirm">
                <span>{t.projectDeleteConfirm}<small>{t.memoryTrustAnchorRetainedOnDelete}</small></span>
                <button className="button secondary small" disabled={!!busy} onClick={() => downloadBackup(project.id)}>{t.projectBackupExport}</button>
                <button className="button danger small" disabled={!!busy} onClick={() => removeArchivedProject(project.id)}>{t.projectDelete}</button>
                <button className="button secondary small" disabled={!!busy} onClick={() => setConfirmDeleteArchivedProjectId('')}>{t.cancel}</button>
              </div>}
            </article>;
          })}
        </section>}
        {!!projectNameQuery && !pinnedSelectedProject && visibleProjects.length === 0 && visibleArchivedProjects.length === 0
          && <><p className="project-empty" role="status">{t.projectLibraryNoMatches}</p>
            <button type="button" className="text-button" onClick={() => { setProjectSearch(''); requestAnimationFrame(() => projectSearchInput.current?.focus()); }}>{t.clearFilters}</button></>}
      </section>
      {selectedProject && <section className="project-detail">
        <div className="project-detail-heading"><div><h3>{selectedProject.name}</h3><small>{t.projectUpdated} · {formatDate(selectedProject.updatedAt)}</small></div><button className="icon-button muted" aria-label={t.projectBackupExport} title={t.projectBackupExport} disabled={!!busy} onClick={() => downloadBackup()}><ArrowDownToLine size={16} /></button><button className="icon-button muted" aria-label={t.projectArchive} title={t.projectArchive} disabled={!!busy} onClick={archiveSelectedProject}><Archive size={16} /></button><button className="icon-button muted" aria-label={t.projectDelete} title={t.projectDelete} disabled={!!busy} onClick={removeSelectedProject}><Trash2 size={16} /></button></div>
        <div ref={sharedSetupSection} className="project-shared-state" tabIndex={-1} aria-label={t.projectSharedConnect}
          aria-busy={!sharedStatusRecord || sharedStatusRecord.phase === 'loading'}>
          <div><strong><Link2 size={13} />{t.projectSharedConnect}</strong>{sharedStatus
            ? <><small>{sharedStatus.connected
              ? sharedStatus.state === 'current' ? t.projectSharedCurrent : sharedStatus.state === 'out-of-date' ? t.projectSharedOutOfDate : sharedStatus.state === 'permission-required' ? t.projectSharedPermission : t.projectSharedFailed
              : sharedFileAvailable ? t.projectSharedHint : t.projectSharedUnsupported}</small>{sharedStatus.filename && <small>{sharedStatus.filename}</small>}</>
            : <small role={sharedStatusRecord?.phase === 'failed' ? 'alert' : 'status'} data-testid={sharedStatusRecord?.phase === 'failed' ? 'project-shared-status-failed' : 'project-shared-status-loading'}>
              {sharedStatusRecord?.phase === 'failed' ? t.projectSharedStatusLoadFailed : t.projectSharedStatusLoading}
            </small>}</div>
          {sharedStatus
            ? sharedStatus.connected
              ? <><button className="button secondary small" disabled={!!busy || sharedStatus.state === 'current'} onClick={reconnectSharedFile}><RefreshCw size={13} />{t.projectSharedReconnect}</button><button className="icon-button muted" aria-label={t.projectSharedDisconnect} title={t.projectSharedDisconnect} disabled={!!busy} onClick={disconnectSharedFile}><Unlink size={14} /></button></>
              : <button className="button secondary small" disabled={!!busy || !sharedFileAvailable} onClick={connectSharedFile}><Link2 size={13} />{t.projectSharedConnect}</button>
            : sharedStatusRecord?.phase === 'failed' && <button className="button secondary small" data-testid="project-shared-status-retry" disabled={!!busy} onClick={retryCoordinationRead}><RefreshCw size={13} />{t.projectSessionRetry}</button>}
        </div>
        <div className="project-shared-state project-update-inbox" aria-label={t.projectUpdateInbox}>
          <div><strong><Inbox size={13} />{t.projectUpdateInbox}</strong>{sharedStatus && <small>{sharedStatus.inboxConnected
            ? `${sharedStatus.inboxFilename ?? ''} · ${sharedStatus.inboxPermissionRequired ? t.projectUpdateInboxPermission : `${scopedProposals.filter(proposal => proposal.status === 'pending').length} ${t.projectUpdatePending}`}`
            : t.projectUpdateInboxHint}</small>}</div>
          {sharedStatus?.inboxConnected && <button className="button secondary small" disabled={!!busy} onClick={sharedStatus.inboxPermissionRequired ? reconnectUpdateInbox : checkUpdateInbox}>
            <RefreshCw size={13} />{sharedStatus.inboxPermissionRequired ? t.projectUpdateInboxReconnect : t.projectUpdateCheck}
          </button>}
          {sharedStatus && <button className="button secondary small" disabled={!!busy || !sharedStatus.connected || !sharedFileAvailable || !inboxFileAvailable} onClick={connectUpdateInbox}><Inbox size={13} />{t.projectUpdateConnect}</button>}
        </div>
        <McpSetupGuide key={`mcp-setup-${selectedProject.id}`} projectId={selectedProject.id} t={t} lang={lang}
          autoOpen={initialSetupProjectId === selectedProject.id}
          onAutoOpenHandled={() => setInitialSetupProjectId(current => current === selectedProject.id ? '' : current)} />
        {taskClaimsLoading && <section className={`project-update-list${taskClaimsTaskId ? ' project-task-claim-focus' : ''}`} aria-label={t.projectTaskCoordination} aria-busy="true">
          <h4 ref={taskClaimsHeadingRef} tabIndex={-1}>{t.projectTaskCoordination}</h4><button className="button secondary small" type="button" onClick={openTaskWorkbench}>{t.projectTaskWorkbenchOpen}</button>
          {taskClaimsTaskId && <div role="status"><p>{t.projectTaskClaimsTaskScope.replace('{taskId}', taskClaimsTaskId)}</p>
            <button type="button" className="text-button" onClick={() => clearTaskClaimTaskFilter(selectedProject.id)}>{t.projectTaskClaimsClearTaskFilter}</button>
          </div>}
          <p role="status" data-testid="project-task-claims-loading">{t.projectTaskClaimsLoading}</p>
        </section>}
        {taskClaimsRecord?.phase === 'failed' && <section className={`project-update-list${taskClaimsTaskId ? ' project-task-claim-focus' : ''}`} aria-label={t.projectTaskCoordination}>
          <h4 ref={taskClaimsHeadingRef} tabIndex={-1}>{t.projectTaskCoordination}</h4><button className="button secondary small" type="button" onClick={openTaskWorkbench}>{t.projectTaskWorkbenchOpen}</button>
          {taskClaimsTaskId && <div role="status"><p>{t.projectTaskClaimsTaskScope.replace('{taskId}', taskClaimsTaskId)}</p>
            <button type="button" className="text-button" onClick={() => clearTaskClaimTaskFilter(selectedProject.id)}>{t.projectTaskClaimsClearTaskFilter}</button>
          </div>}
          <p role="alert" data-testid="project-task-claims-failed">{t.projectTaskClaimsLoadFailed}</p>
          <button className="button secondary small" data-testid="project-task-claims-retry" disabled={!!busy} onClick={retryCoordinationRead}><RefreshCw size={13} />{t.projectSessionRetry}</button>
        </section>}
        {taskClaimsRecord?.phase === 'ready' && <section className={`project-update-list${taskClaimsTaskId ? ' project-task-claim-focus' : ''}`} aria-label={t.projectTaskCoordination} aria-busy={taskClaimSyncing}>
          <h4 ref={taskClaimsHeadingRef} tabIndex={-1}>{t.projectTaskCoordination}</h4>
          <button className="button secondary small" type="button" onClick={openTaskWorkbench}>{t.projectTaskWorkbenchOpen}</button>
          <p>{t.projectTaskClaimBoundary}</p>
          {taskClaimSyncing && <p role="status" data-testid="project-task-claims-updating">{t.projectTaskClaimsUpdating}</p>}
          <button className="button secondary small" type="button" disabled={!!busy}
            onClick={retryCoordinationRead}><RefreshCw size={13} />{t.projectTaskClaimsRefresh}</button>
          <button className="button secondary small" type="button" disabled={taskClaimSyncing} onClick={downloadTaskClaimHistory}>
            <ArrowDownToLine size={13} />{t.projectTaskClaimsDownload}
          </button>
          <button className="button secondary small" type="button" disabled={taskClaimSyncing} onClick={downloadTaskClaimHistoryMarkdown}>
            <ArrowDownToLine size={13} />{t.projectTaskClaimsDownloadMarkdown}
          </button>
          <button className="button secondary small" type="button" disabled={taskClaimSyncing} onClick={() => void copyTaskClaimHistoryMarkdown()}>
            <Clipboard size={13} />{t.projectTaskClaimsCopyMarkdown}
          </button>
          {!taskClaimSyncing && taskClaimsMarkdownFallback?.scope === taskClaimsMarkdownScope && taskClaimsMarkdownFallback.read === taskClaimsRecord
            && <><p role="alert">{t.mcpSetupManualCopyHint}</p>
              <textarea ref={taskClaimsMarkdownFallbackOutput} className="memory-context-output"
                aria-label={t.projectTaskClaimsCopyMarkdown} readOnly value={taskClaimsMarkdownFallback.contents} />
            </>}
          <div role="group" aria-label={t.projectTaskClaimsView}>
            <button className="button secondary small" type="button" aria-pressed={!taskClaimsFullHistory}
              onClick={() => updateTaskClaimsHistoryMode(selectedProject.id, false)}>{t.projectTaskClaimsRecentHistory}</button>
            <button className="button secondary small" type="button" aria-pressed={taskClaimsFullHistory}
              onClick={() => updateTaskClaimsHistoryMode(selectedProject.id, true)}>{t.projectTaskClaimsFullHistory}</button>
            <button className="button secondary small" type="button" aria-pressed={taskClaimsActiveOnly}
              onClick={() => setTaskClaimsActiveOnlyProjectIds(current => {
                const next = new Set(current);
                if (taskClaimsActiveOnly) next.delete(selectedProject.id); else next.add(selectedProject.id);
                return next;
              })}>{t.projectTaskClaimsActiveOnly}</button>
          </div>
          {taskClaimsTaskId && <div>
            <p role="status">{t.projectTaskClaimsTaskScope.replace('{taskId}', taskClaimsTaskId)}</p>
            <button type="button" className="text-button" onClick={() => clearTaskClaimTaskFilter(selectedProject.id)}>
              {t.projectTaskClaimsClearTaskFilter}
            </button>
          </div>}
          <label className="project-search"><span>{t.projectTaskClaimsSearch}</span>
            <input ref={taskClaimsSearchInput} type="search" maxLength={1000} value={taskClaimsQuery} aria-describedby="project-task-claims-search-scope"
              onChange={event => setTaskClaimsSearch({ projectId: selectedProject.id, query: event.target.value })}
              onKeyDown={event => { if (event.key === 'Escape' && taskClaimsQuery) {
                event.preventDefault(); event.stopPropagation(); setTaskClaimsSearch({ projectId: selectedProject.id, query: '' });
              } }} />
          </label>
          <label className="project-search"><span>{t.projectTaskClaimsStatusFilter}</span>
            <select aria-label={t.projectTaskClaimsStatusFilter} value={taskClaimsState}
              onChange={event => setTaskClaimsStateFilter({ projectId: selectedProject.id,
                state: event.target.value as ProjectTaskClaim['state'] | 'all' })}>
              <option value="all">{t.projectTaskClaimsAllStatuses}</option>
              {(['active', 'released', 'expired', 'superseded', 'task-ineligible'] as const).map(state =>
                <option key={state} value={state}>{t[taskClaimStateLabelKeys[state]]}</option>)}
            </select>
          </label>
          <small id="project-task-claims-search-scope">{taskClaimsFullHistory
            ? t.projectTaskClaimsFullHistorySearchScope : t.projectTaskClaimsSearchScope}</small>
          {!!taskClaims.some(claim => ['active', 'task-ineligible'].includes(claim.state) && (claim.expiresAt ?? 0) > Date.now())
            && !canReleaseTaskClaims && <p role="status">{t.projectTaskClaimReleaseNeedsBackup}</p>}
          {(taskClaimsTaskId || taskClaimsQuery.trim() || taskClaimsState !== 'all') && visibleTaskClaims.length === 0
            ? <><p role="status" aria-live="polite" data-testid="project-task-claims-no-matches">{t.projectTaskClaimsNoMatches}</p>
              <button type="button" className="text-button" onClick={() => clearTaskClaimsFilters(selectedProject.id)}>{t.clearFilters}</button></>
            : taskClaims.length === 0 ? <p role="status" data-testid="project-task-claims-empty">{t.projectTaskClaimsEmpty}</p>
            : visibleTaskClaims.length === 0 ? <div data-testid="project-task-claims-no-active"><p role="status">{t.projectTaskClaimsNoActive}</p>
              <button type="button" className="text-button" onClick={() => setTaskClaimsActiveOnlyProjectIds(current => {
                const next = new Set(current); next.delete(selectedProject.id); return next;
              })}>{t.projectTaskClaimsFullHistory}</button></div>
            : taskClaimsPage.items.map((claim, index) => <article className="project-update-item" key={`${claim.claimId}-${claim.action}-${claim.claimedAt}-${index}`}>
              <div><strong>{claim.taskTopic ?? claim.taskId}</strong><p>{claim.taskStatement ?? claim.taskId}</p>
                <small>{claim.state === 'active' ? t.projectTaskClaimActive
                  : claim.state === 'released' ? t.projectTaskClaimReleased
                  : claim.state === 'expired' ? t.projectTaskClaimExpired
                  : claim.state === 'superseded' ? t.projectTaskClaimSuperseded : t.projectTaskClaimTaskIneligible}
                  {' · '}{t[taskClaimActionLabelKeys[claim.action]]} · {t.projectUpdateClientClaim} · {claim.client} · {formatDate(claim.claimedAt)}
                  {claim.releasedBy === 'local-user' ? ` · ${t.projectTaskClaimReleasedByLocalUser}` : ''}
                  {claim.expiresAt ? ` · ${t.projectTaskClaimExpires} ${formatDate(claim.expiresAt)}` : ''}</small>
              </div>
              {currentTaskMemoryFactIds?.includes(claim.taskId) && <button type="button" className="text-button" disabled={!!busy}
                onClick={() => {
                  const scope = selectionScopeRef.current;
                  if (claim.projectId !== selectedProject.id || selectedProject.id !== selectedProjectId
                    || scope.projectId !== selectedProject.id || scope.generation !== selectionGeneration
                    || !currentTaskMemoryFactIds?.includes(claim.taskId)) return;
                  setTaskMemoryFocusRequest({ kind: 'task', projectId: selectedProject.id, generation: selectionGeneration,
                    reloadKey: projectReload, factId: claim.taskId, requestId: ++taskMemoryFocusSequence.current });
                }}>{t.projectTaskClaimViewTask}</button>}
              {canReleaseTaskClaims && ['active', 'task-ineligible'].includes(claim.state) && (claim.expiresAt ?? 0) > Date.now()
                && <button type="button" className="text-button" disabled={!!busy}
                  onClick={() => beginTaskClaimRelease(claim)}>{t.projectTaskClaimRelease}</button>}
              {claimReleaseConfirmation?.projectId === claim.projectId && claimReleaseConfirmation.claimId === claim.claimId
                && claimReleaseConfirmation.eventId === claim.eventId && isReleasableTaskClaim(claim) && <div className="project-confirm" role="group"
                  aria-label={t.projectTaskClaimReleaseConfirm}>
                  <span>{t.projectTaskClaimReleasePrompt.replace('{client}', claim.client)}<small>{t.projectTaskClaimReleasedByLocalUser}</small></span>
                  <button ref={claimReleaseConfirmButton} type="button" className="button danger small" disabled={!!busy} onClick={confirmTaskClaimRelease}>{t.projectTaskClaimReleaseConfirm}</button>
                  <button type="button" className="button secondary small" disabled={!!busy} onClick={cancelTaskClaimRelease}>{t.cancel}</button>
                </div>}
            </article>)}
          {(taskClaimsQuery.trim() || taskClaimsState !== 'all') && visibleTaskClaims.length > 0
            && <button type="button" className="text-button" onClick={() => clearTaskClaimsFilters(selectedProject.id)}>{t.clearFilters}</button>}
          {taskClaimsPage.pageCount > 1 && <nav className="project-session-pagination" aria-label={t.projectTaskClaimsPagination}>
            <button className="button secondary small" type="button" disabled={taskClaimsPage.page === 0}
              onClick={() => setTaskClaimsPageSelection({ scope: taskClaimsPageScope, page: taskClaimsPage.page - 1 })}>{t.prev}</button>
            <span aria-live="polite">{t.projectTaskClaimsPage.replace('{page}', numberFormatter.format(taskClaimsPage.page + 1))
              .replace('{pages}', numberFormatter.format(taskClaimsPage.pageCount))}</span>
            <button className="button secondary small" type="button" disabled={taskClaimsPage.page + 1 >= taskClaimsPage.pageCount}
              onClick={() => setTaskClaimsPageSelection({ scope: taskClaimsPageScope, page: taskClaimsPage.page + 1 })}>{t.next}</button>
          </nav>}
        </section>}
        {proposalReadFailed && <section className="project-update-list" aria-label={t.projectUpdateInbox}>
          <h4>{t.projectUpdateInbox}</h4><p role="alert" data-testid="project-proposals-read-failed">{t.projectStorageError}</p>
          <button className="button secondary small" data-testid="project-proposals-read-retry" disabled={!!busy}
            onClick={() => void retryProposalRead()}><RefreshCw size={13} />{t.projectSessionRetry}</button>
        </section>}
        {scopedProposals.some(proposal => proposal.status === 'pending') && <section className="project-update-list" aria-label={t.projectUpdateInbox}>
          <h4>{t.projectUpdateReview}</h4>
          {scopedProposals.filter(proposal => proposal.status === 'pending').map(proposal => {
            const previousRejectionNote = latestProjectUpdateRejectionNote(proposal);
            return <article className="project-update-item" key={proposal.id} data-proposal-id={proposal.id}
              tabIndex={-1} aria-label={`${t.projectUpdateReview}: ${proposal.topic}`}
              ref={element => {
                const key = proposalHistoryRowKey(proposal.projectId, proposal.id);
                if (element) proposalPendingRows.current.set(key, element);
                else proposalPendingRows.current.delete(key);
              }}>
            <div>
              {editingProposalId === proposal.id ? <div className="project-update-edit">
                <label><span>{t.memoryCategory}</span><select value={editingProposalCategory} onChange={event => setEditingProposalCategory(event.target.value as ProjectUpdateProposal['category'])}>{['goal', 'decision', 'preference', 'constraint', 'task', 'risk', 'open-question'].map(category => <option key={category} value={category}>{category}</option>)}</select></label>
                <label><span>{t.projectUpdateTopic}</span><input maxLength={160} value={editingProposalTopic} onChange={event => setEditingProposalTopic(event.target.value)} /></label>
                <label><span>{t.projectUpdateStatement}</span><textarea maxLength={4000} value={editingProposalStatement} onChange={event => setEditingProposalStatement(event.target.value)} /></label>
                {editingProposalCategory === 'task' && <label><span>{t.memoryTaskProgress}</span><select value={editingProposalTaskState} onChange={event => setEditingProposalTaskState(event.target.value as NonNullable<ProjectUpdateProposal['taskState']>)}>{[['not-started', t.memoryTaskNotStarted], ['in-progress', t.memoryTaskInProgress], ['done', t.memoryTaskDone], ['blocked', t.memoryTaskBlocked], ['unclear', t.memoryTaskUnclear]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
                <small>{t.memorySession}: {sessions.find(session => session.id === proposal.sessionId)?.title ?? proposal.sessionId} · v{proposal.sessionVersion} · {proposal.messageId}</small>
                <label><span>{t.memoryReference}</span><input maxLength={1000} value={editingProposalEvidence} onChange={event => setEditingProposalEvidence(event.target.value)} /></label>
                <label><span>{t.memoryQuote}</span><textarea maxLength={1000} value={editingProposalQuote} onChange={event => setEditingProposalQuote(event.target.value)} /></label>
                <button className="button secondary small" disabled={!!busy} onClick={() => saveProposalEdit(proposal)}>{t.projectUpdateSaveEdit}</button>
              </div> : <>
                <strong>{proposal.topic}</strong>
                <small>{t.projectUpdateClientClaim} · {proposal.client} · {formatDate(proposal.createdAt)}</small>
                {proposal.taskId && proposal.claimId && <small>{t.projectTaskClaimLink} · {proposal.taskId} · {proposal.claimId}</small>}
                <p>{proposal.statement}</p>
                <small>{proposal.evidenceReference || t.projectUpdateNoEvidence}</small>
                {proposal.evidenceQuote && <blockquote>{proposal.evidenceQuote}</blockquote>}
                {proposalRejection?.projectId === proposal.projectId && proposalRejection.proposalId === proposal.id && <div className="project-update-edit">
                  <label><span>{t.projectUpdateRejectionNote}</span><textarea autoFocus aria-label={t.projectUpdateRejectionNote}
                    maxLength={PROJECT_UPDATE_REVIEW_NOTE_MAX_LENGTH} value={proposalRejection.note}
                    onChange={event => setProposalRejection({ ...proposalRejection, note: event.target.value })} /></label>
                  <button className="button danger small" disabled={!!busy}
                    onClick={() => reviewProposal(proposal, 'rejected', proposalRejection.note)}>{t.projectUpdateRejectConfirm}</button>
                </div>}
              </>}
              {previousRejectionNote && <p><strong>{t.projectUpdatePreviousRejectionReason}:</strong> {previousRejectionNote}</p>}
            </div>
            <div>
              {!(proposalRejection?.projectId === proposal.projectId && proposalRejection.proposalId === proposal.id) && <>
                <button className="text-button" disabled={!!busy} onClick={() => reviewProposal(proposal, 'accepted')}><Check size={12} />{t.projectUpdateAccept}</button>
                <button className="text-button" disabled={!!busy} onClick={() => beginProposalEdit(proposal)}>{t.projectUpdateEdit}</button>
              </>}
              <button className={`text-button${proposalRejection?.projectId === proposal.projectId && proposalRejection.proposalId === proposal.id ? '' : ' danger-text'}`}
                disabled={!!busy} onClick={() => proposalRejection?.projectId === proposal.projectId && proposalRejection.proposalId === proposal.id
                  ? setProposalRejection(null) : setProposalRejection({ projectId: proposal.projectId, proposalId: proposal.id, note: '' })}>
                {proposalRejection?.projectId === proposal.projectId && proposalRejection.proposalId === proposal.id ? t.cancel : <><X size={12} />{t.projectUpdateReject}</>}
              </button>
            </div>
            </article>;
          })}
        </section>}
        {!!proposalHistoryRowsAll.length && <section className="project-update-list" aria-label={t.projectUpdateHistory}>
          <h4>{t.projectUpdateHistory}</h4>
          <label className="project-search"><Search size={14} /><input ref={proposalHistorySearchInput} type="search" maxLength={1000}
            aria-label={t.projectUpdateHistorySearch} placeholder={t.projectUpdateHistorySearch} value={proposalHistoryQuery}
            disabled={!!busy} onChange={event => changeProposalHistorySearch(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape' && proposalHistoryQuery) { event.preventDefault(); event.stopPropagation(); changeProposalHistorySearch(''); } }} /></label>
          <label><span>{t.projectUpdateHistoryFilter}</span><select aria-label={t.projectUpdateHistoryFilter} value={proposalHistoryStatusFilter}
            disabled={!!busy} onChange={event => changeProposalHistoryStatus(event.target.value as ProjectUpdateProposal['status'] | 'all')}
            onKeyDown={event => { if (event.key === 'Escape' && proposalHistoryStatusFilter !== 'all') {
              event.preventDefault(); event.stopPropagation(); changeProposalHistoryStatus('all');
            } }}>
            <option value="all">{t.projectUpdateHistoryFilterAll}</option>
            <option value="accepted">{t.projectUpdateHistoryFilterAccepted}</option>
            <option value="rejected">{t.projectUpdateHistoryFilterRejected}</option>
            <option value="revoked">{t.projectUpdateHistoryFilterRevoked}</option>
          </select></label>
          <p className="project-session-range" role="status" aria-live="polite">{t.projectUpdateHistoryCount
            .replace('{shown}', numberFormatter.format(proposalHistoryPage.items.length))
            .replace('{total}', numberFormatter.format(proposalHistoryMatches.length))}</p>
          {!proposalHistoryMatches.length && <p role="status" aria-live="polite">{t.projectUpdateHistoryNoMatches}</p>}
          {(proposalHistoryQuery || proposalHistoryStatusFilter !== 'all') && <button type="button" className="text-button" disabled={!!busy}
            onClick={() => { changeProposalHistorySearch(''); changeProposalHistoryStatus('all');
              requestAnimationFrame(() => proposalHistorySearchInput.current?.focus()); }}>{t.clearFilters}</button>}
          {proposalHistoryPage.items.map(proposal => {
            const focusedDecisionIndex = proposal.auditHistory.reduce((lastIndex, auditEntry, index) =>
              auditEntry.action === proposal.status && auditEntry.status === proposal.status ? index : lastIndex, -1);
            return <article className="project-update-item project-update-history-item" key={proposal.id} data-proposal-id={proposal.id} tabIndex={-1}
            ref={element => { const key = proposalHistoryRowKey(proposal.projectId, proposal.id); if (element) proposalHistoryRows.current.set(key, element); else proposalHistoryRows.current.delete(key); }}>
            <div><strong>{proposal.topic} · {proposalHistoryStatusLabels[proposal.status]}</strong><small>{t.projectUpdateClientClaim} · {proposal.client} · {formatDate(proposal.createdAt)}</small>
              {proposal.taskId && proposal.claimId && <small>{t.projectTaskClaimLink} · {proposal.taskId} · {proposal.claimId}</small>}<p>{proposal.statement}</p>
              <ol className="project-update-audit">{proposal.auditHistory.map((entry, index) => {
                const snapshot = entry.snapshot;
                const hasSavedSource = typeof snapshot.sessionId === 'string' && !!snapshot.sessionId.trim()
                  && typeof snapshot.messageId === 'string' && !!snapshot.messageId.trim()
                  && Number.isSafeInteger(snapshot.sessionVersion) && (snapshot.sessionVersion ?? 0) > 0;
                const evidence: MemoryEvidence | null = hasSavedSource ? {
                  id: `${proposal.id}:${index}`, projectId: selectedProject.id, kind: 'conversation',
                  reference: snapshot.evidenceReference, quote: snapshot.evidenceQuote,
                  sessionId: snapshot.sessionId, version: snapshot.sessionVersion, messageId: snapshot.messageId,
                  recordedAt: entry.changedAt, verification: 'unattached',
                } : null;
                return <li key={`${proposal.id}-${index}`}><small>{entry.action === 'submitted' ? t.projectUpdateSubmitted : entry.action === 'review-started' ? t.projectUpdateReviewStarted : entry.action === 'edited' ? t.projectUpdateEdited : entry.action === 'accepted' ? t.projectUpdateAccept : entry.action === 'rejected' ? t.projectUpdateReject : entry.action === 'revoked' ? t.projectUpdateRevocation : t.projectUpdateReopened} · {entry.actor === 'user' ? t.projectUpdateActorUser : `${t.projectUpdateActorClient}: ${entry.clientClaim ?? proposal.client}`} · {formatDate(entry.changedAt)}</small><p>{snapshot.topic}: {snapshot.statement}</p>
                  {entry.reviewNote && <p><strong>{t.projectUpdateRejectionNote}:</strong> {entry.reviewNote}</p>}
                  {snapshot.evidenceReference || snapshot.evidenceQuote
                    ? <details open={index === focusedDecisionIndex || undefined}><summary>{t.projectUpdateEvidence}</summary>
                      {snapshot.evidenceReference && <small>{snapshot.evidenceReference}</small>}
                      {snapshot.evidenceQuote && <blockquote>{snapshot.evidenceQuote}</blockquote>}
                      {evidence && <>
                        <small>{t.memoryEvidenceUnattached} · {t.memoryBindingUnverified}</small>
                        <EvidenceSourceViewer projectId={selectedProject.id} evidence={evidence} lang={lang} labels={{
                          open: t.memoryEvidenceSourceOpen, close: t.memoryEvidenceSourceClose, loading: t.memoryEvidenceSourceLoading,
                          unavailable: t.memoryEvidenceSourceUnavailable, retry: t.memoryEvidenceSourceRetry,
                          sourceHint: t.memoryEvidenceSourceHint, legacyHint: t.memoryEvidenceSourceLegacyHint,
                          version: t.memoryEvidenceSourceVersion, message: t.memoryEvidenceSourceMessage, role: t.memoryEvidenceSourceRole,
                          roles: { system: t.system, user: t.user, assistant: t.assistant, tool: t.tool },
                          showMore: t.memoryEvidenceSourceShowMore, progress: t.memoryEvidenceSourceProgress,
                          timeUnavailable: t.memoryStatusHistoryTimeUnavailable,
                          repositoryChooseFile: t.memoryEvidenceRepositoryChooseFile, repositoryClear: t.memoryEvidenceRepositoryClear,
                          repositoryDisclaimer: t.memoryEvidenceRepositoryDisclaimer,
                          repositoryUnsupportedType: t.memoryEvidenceRepositoryUnsupportedType,
                          repositoryTooLarge: t.memoryEvidenceRepositoryTooLarge,
                          repositoryInvalidText: t.memoryEvidenceRepositoryInvalidText,
                          repositoryReadFailed: t.memoryEvidenceRepositoryReadFailed,
                        }} />
                      </>}
                    </details>
                    : <small>{t.projectUpdateNoEvidence}</small>}
                </li>;
              })}</ol>
            </div>{(proposal.status === 'accepted' || proposal.status === 'revoked') && proposal.acceptedFactId
              && currentProposalFactLinks?.some(link => link.proposalId === proposal.id && link.factId === proposal.acceptedFactId
                && link.targetKey === proposalFactTargetKey(proposal))
              && <button className="text-button" type="button" disabled={!!busy}
                onClick={() => focusProposalMemoryFact(proposal)}>{t.memoryTimelineViewFact}</button>}
            {proposal.status === 'accepted' && <button className="text-button danger-text" disabled={!!busy || !proposal.acceptedFactId} onClick={event => beginProposalRevoke(proposal, event.currentTarget)}>{t.projectUpdateRevoke}</button>}
            {proposal.status === 'rejected' && <button className="text-button" disabled={!!busy} onClick={() => reopenRejectedProposal(proposal)}>{t.projectUpdateReopen}</button>}
            {proposalRevokeTarget?.id === proposal.id && <div className="project-confirm project-proposal-revoke-confirmation" role="group" aria-labelledby={proposalRevokeQuestionId}
              onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeProposalRevoke(); } }}>
              <strong id={proposalRevokeQuestionId}>{t.projectUpdateRevokeConfirmation}</strong>
              <dl><div><dt>{t.projectName}</dt><dd>{selectedProject.name}</dd></div>
                <div><dt>{t.projectUpdateTopic}</dt><dd>{proposal.topic}</dd></div>
                <div><dt>{t.projectUpdateStatement}</dt><dd>{proposal.statement}</dd></div>
                <div><dt>{t.projectUpdateAcceptedFact}</dt><dd>{proposal.acceptedFactId}</dd></div></dl>
              <p>{t.projectUpdateRevokeHint}</p>
              <div><button className="button danger small" disabled={!!busy} onClick={revokeProposal}>{t.projectUpdateRevokeConfirm}</button>
                <button ref={proposalRevokeCancel} className="button secondary small" disabled={!!busy} onClick={closeProposalRevoke}>{t.cancel}</button></div>
            </div>}
          </article>;
          })}
          {proposalHistoryPage.pageCount > 1 && <nav className="project-session-pagination" aria-label={t.projectUpdateHistoryPagination}>
            <button className="button secondary small" type="button" disabled={!!busy || proposalHistoryPage.page === 0}
              onClick={() => changeProposalHistoryPage(proposalHistoryPage.page - 1)}>{t.prev}</button>
            <span aria-live="polite">{t.projectUpdateHistoryPage.replace('{page}', numberFormatter.format(proposalHistoryPage.page + 1))
              .replace('{pages}', numberFormatter.format(proposalHistoryPage.pageCount))}</span>
            <button className="button secondary small" type="button" disabled={!!busy || proposalHistoryPage.page + 1 >= proposalHistoryPage.pageCount}
              onClick={() => changeProposalHistoryPage(proposalHistoryPage.page + 1)}>{t.next}</button>
          </nav>}
        </section>}
        {confirmDeleteProjectId === selectedProject.id && <div className="project-confirm"><span>{t.projectDeleteConfirm}<small>{t.memoryTrustAnchorRetainedOnDelete}</small></span>
          <button className="button secondary small" disabled={!!busy} onClick={() => downloadBackup()}>{t.projectBackupExport}</button>
          <button className="button danger small" disabled={!!busy} onClick={removeSelectedProject}>{t.projectDelete}</button>
          <button className="button secondary small" disabled={!!busy} onClick={() => setConfirmDeleteProjectId('')}>{t.cancel}</button></div>}
        {projectDetailsConflict && <div className="project-error" role="alert"><p>{t.projectDetailsConflict}</p>
          {projectDetailsConflictFields.length > 0 && <p>{t.projectDetailsConflictFields.replace('{fields}', projectDetailsConflictFields
            .map(field => projectDetailsConflictFieldLabels[field]).join(' · '))}</p>}
          <button className="button secondary small" disabled={!!busy || projectsLoading || projectsReadFailed}
            onClick={loadLatestProjectDetails}>{t.projectDetailsLoadLatest}</button>
          <button className="button secondary small" disabled={!!busy || projectsLoading || projectsReadFailed}
            onClick={keepProjectDetailsDraft}>{t.projectDetailsKeepDraft}</button>
        </div>}
        <div className="project-fields"><label><span>{t.projectName}</span><input ref={projectDetailsNameInput} value={projectName} maxLength={100} disabled={!!busy || projectDetailsBaselineProjectId.current !== selectedProject.id} onChange={event => editProjectDetails('name', event.target.value)} /></label><label><span>{t.projectStatus}</span><textarea value={summary} maxLength={10000} rows={2} disabled={!!busy || projectDetailsBaselineProjectId.current !== selectedProject.id} onChange={event => editProjectDetails('summary', event.target.value)} /></label><label><span>{t.projectImportantNotes}</span><textarea value={importantNotes} maxLength={20000} rows={3} disabled={!!busy || projectDetailsBaselineProjectId.current !== selectedProject.id} onChange={event => editProjectDetails('importantNotes', event.target.value)} /></label><button ref={projectDetailsSaveButton} className="button secondary small" disabled={!!busy || !projectDetailsChanged || projectDetailsConflict} onClick={saveDetails}>{t.projectSaveDetails}</button></div>
        <ProjectMemoryPanel key={selectedProject.id} project={selectedProject} reloadKey={projectReload} t={t} lang={lang} notify={notify}
          taskMemoryFocusGeneration={selectionGeneration} onTaskMemoryFactIdsChange={handleTaskMemoryFactIdsChange}
          proposalFactTargets={proposalFactTargets}
          taskFocusRequest={taskMemoryFocusRequest?.projectId === selectedProject.id ? taskMemoryFocusRequest : null}
          onTaskFocusHandled={handleTaskMemoryFocusHandled}
          taskWorkbenchRequest={taskWorkbenchRequest?.projectId === selectedProject.id ? taskWorkbenchRequest : null}
          onTaskWorkbenchHandled={handleTaskWorkbenchHandled}
          taskClaims={taskClaims} taskClaimsReady={taskClaimsRecord?.phase === 'ready'}
          canCoordinateTaskClaims={canReleaseTaskClaims} taskClaimBusy={!!busy || taskClaimsLoading}
          taskClaimLeaseSeconds={taskClaimLeaseSeconds} onTaskClaimLeaseSecondsChange={changeTaskClaimLeaseSeconds}
          onCoordinateTaskClaim={coordinateTaskClaim} onRequestTaskClaimHistory={openTaskClaimHistory} onOpenSharedSetup={openSharedSetup}
          onRequestTaskClaimRelease={beginTaskClaimRelease}
          onChanged={async () => { await refreshProjectMetadata(selectedProject.id); }} />
        <div className="project-sessions-heading"><h3>{t.projectSessions} {sessionsReady && <span>{numberFormatter.format(sessionTotal)}</span>}</h3><label className="project-search"><Search size={14} /><input ref={sessionSearchInput} type="search" maxLength={1000} value={query} aria-label={t.projectSearch} placeholder={t.projectSearch} disabled={!!busy} onChange={event => changeSessionQuery(event.target.value)} onKeyDown={event => {
          if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); changeSessionQuery(''); }
        }} /></label></div>
        {activeSession && <button className="button primary small project-save-session" disabled={!!busy} onClick={saveSession}><Archive size={14} />{t.projectSaveSession}<span>{activeSession.title}</span></button>}
        {sessionsLoading && <p className="project-session-read-status" role="status">{t.projectSessionLoading}</p>}
        {sessionsFailed && <div className="project-error project-session-read-error" role="alert"><p>{t.projectSessionLoadFailed}</p><button className="button secondary small" disabled={!!busy} onClick={() => setSessionReadVersion(value => value + 1)}>{t.projectSessionRetry}</button></div>}
        {sessionsReady && !sessions.length && <div className="project-empty-state">
          <p className="project-empty">{query ? t.projectNoMatches : t.projectNoSessions}</p>
          {query && <button type="button" className="text-button" onClick={() => { changeSessionQuery(''); requestAnimationFrame(() => sessionSearchInput.current?.focus()); }}>{t.clearFilters}</button>}
          {!query && !activeSession && <><p className="project-empty-next-step">{t.projectNoSessionsNextStep}</p><button className="text-button" onClick={close}>{t.projectReturnToWorkbench}</button></>}
        </div>}
        <div className="project-session-list" aria-busy={sessionsLoading}>{sessions.map(session => <article key={session.id} className="project-session-item" data-session-id={session.id}><div className="project-session-copy"><strong>{session.title || session.sourceName}</strong><small>{session.platform} · {session.messageCount.toLocaleString()} · {t.projectVersion} {session.currentVersion} · {formatDate(session.updatedAt)}</small>{session.matchedText && <small>{t.projectTextMatch}</small>}</div><button className="button secondary small" disabled={!!busy} onClick={() => openSavedSession(session.id)}>{t.projectOpenSession}</button><button className="icon-button muted" aria-label={t.projectHistory} title={t.projectHistory} disabled={!!busy} onClick={() => setHistorySessionId(historySessionId === session.id ? '' : session.id)}><Clock3 size={15} /></button></article>)}</div>
        {sessionsReady && <p className="project-session-range" role="status">{t.projectSessionRange
          .replace('{start}', numberFormatter.format(sessionTotal ? sessionPage * PROJECT_SESSION_PAGE_SIZE + 1 : 0))
          .replace('{end}', numberFormatter.format(sessionPage * PROJECT_SESSION_PAGE_SIZE + sessions.length))
          .replace('{total}', numberFormatter.format(sessionTotal))}</p>}
        {sessionNavigationVisible && <nav className="project-session-pagination" aria-label={t.projectSessionPagination}>
          <button className="button secondary small" disabled={!!busy || sessionPage === 0} onClick={() => changeSessionPage(sessionPage - 1)}>{t.prev}</button>
          <span>{sessionsReady ? t.projectSessionPage.replace('{page}', numberFormatter.format(sessionPage + 1)).replace('{pages}', numberFormatter.format(sessionPageCount))
            : sessionsFailed ? t.projectSessionLoadFailed : t.projectSessionLoading}</span>
          <button className="button secondary small" disabled={!!busy || !sessionsReady || sessionPage + 1 >= sessionPageCount} onClick={() => changeSessionPage(sessionPage + 1)}>{t.next}</button>
        </nav>}
        {historyVisible && <div ref={revisionRestoreHistory} className="project-history" data-session-id={historySessionId} aria-label={t.projectHistory} aria-busy={historyLoading} tabIndex={-1}>
          <h4>{t.projectHistory}</h4>
          {historyLoading && <p className="project-session-read-status" role="status">{t.projectSessionLoading}</p>}
          {historyFailed && <div className="project-error project-history-read-error" role="alert">
            <p>{t.projectSessionLoadFailed}</p>
            <button className="button secondary small" disabled={!!busy} onClick={() => setHistoryReadVersion(value => value + 1)}>{t.projectSessionRetry}</button>
          </div>}
          {historyReady && history.map(revision => {
            const unavailable = unavailableRevisionKeys.includes(revisionRestoreKey(selectedProjectId, historySessionId, revision.version));
            return <div className="project-history-item" key={revision.version} data-revision-version={revision.version}><span>{t.projectVersion} {revision.version} · {formatDate(revision.createdAt)}{revision.current ? ` · ${t.projectCurrent}` : ''}</span><button className="text-button" disabled={!!busy || unavailable} onClick={() => openSavedSession(historySessionId, revision.version)}>{t.projectOpenSession}</button>{!revision.current && <button className="text-button" disabled={!!busy || unavailable} onClick={event => beginRevisionRestore(historySessionId, revision.version, event.currentTarget)}>{t.projectRestoreRevision}</button>}</div>;
          })}
          {historyReady && revisionRestoreConfirmation?.projectId === selectedProjectId && revisionRestoreConfirmation.sessionId === historySessionId
            && revisionRestoreConfirmation.scopeKey === sessionScopeKey
            && <div className="project-confirm project-revision-restore-confirmation" role="group" aria-labelledby={revisionRestoreQuestionId}
              onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRevisionRestore(); } }}>
              <span id={revisionRestoreQuestionId}><strong>{revisionRestoreConfirmation.sessionTitle}</strong><br />
                {t.projectRevisionRestoreQuestion.replace('{version}', String(revisionRestoreConfirmation.version))}<br />
                <small>{t.projectRestoreRevisionDuplicateHint}</small></span>
              <button className="button primary small" disabled={!!busy} onClick={restoreRevision}>{t.projectRestoreRevisionConfirm}</button>
              <button ref={revisionRestoreCancel} className="button secondary small" disabled={!!busy} onClick={closeRevisionRestore}>{t.cancel}</button>
            </div>}
        </div>}
      </section>}
    </div>
    <p className="project-library-footnote"><FileJson size={14} />{t.projectLocalPrivacy}</p>
    <p className="project-library-footnote project-backup-warning"><ShieldCheck size={14} />{t.projectBackupSensitive}</p>
    {busy && <span className="project-busy" role="status"><LoaderCircle size={15} className="spin" />{t.projectWorking}</span>}
  </div>;
}
