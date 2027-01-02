import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDownToLine, Check, Clipboard, Clock3, FileJson, FolderPlus, Inbox, Link2, LoaderCircle, RefreshCw, Search, ShieldCheck, Stethoscope, Trash2, Unlink, Upload, X } from 'lucide-react';
import type { TranslationKey } from '../i18n';
import type { Lang } from '../i18n';
import {
  archiveProject, connectSharedProjectBackup, connectSharedProjectInbox, createProject, deleteProject, disconnectSharedProjectBackup, exportProjectBackup,
  discardInactiveProjectRestoreCheckpoint, getProjectLibraryCounts, getProjectSession, getProjectTrustSummary, getSharedProjectBackupStatus,
  hasResumableProjectBackupRestore, listArchivedProjects, listInactiveProjectRestoreCheckpoints, listProjectRevisions, listProjects, listProjectSessions,
  assessProjectUpdateProposalEvidence, importSharedProjectUpdates, importSharedProjectUpdatesFile, listProjectTaskClaims, listProjectUpdateProposals, reconnectSharedProjectBackup, reconnectSharedProjectInbox, recoverStaleProjectUpdateReviews, releaseProjectTaskClaim, reviewProjectUpdateProposal,
  editProjectUpdateProposal, preflightProjectBackup, revokeAcceptedProjectUpdate, restoreProjectBackup, restoreProjectRevision,
  readProjectBackupMemoryPreviewEntry, readProjectContextExportSnapshot, restoreArchivedProject, saveProjectSession, syncSharedProjectBackup, updateProject,
} from './store';
import { projectTaskRevisionChanged, projectUpdateCanRevoke, projectUpdateIsLinkedTaskResult, projectUpdateTaskLeaseState, projectUpdateTaskResultCanAccept } from './task-update-review';
import { buildProjectTaskClaimHandoff } from './task-claim-handoff';
import { projectScopedValue, projectSessionScopedValue, projectUpdatesForProject } from './project-scope';
import { runProjectScopedInboxLoad, syncChangedProjectInbox, type ProjectInboxLoadState } from './project-inbox-load';
import { isQuotaExceededRestoreError } from './restore-errors';
import type { InactiveProjectRestoreCheckpoint, ProjectBackupPreflightResult, ProjectBackupRestoreProgress, ProjectRecord, ProjectRevisionSummary, ProjectSessionInput, ProjectSessionSummary, ProjectTrustSummary, SharedProjectBackupStatus, SharedProjectFileHandle } from './store';
import type { EvidenceBindingIssue, MemoryCategory, MemoryOrigin, MemoryStatus, ProjectTaskClaim, ProjectUpdateProposal } from './memory-types';
import { MAX_SHARED_PROJECT_BACKUP_BYTES, utf8ByteLength } from './limits';
import ProjectMemoryPanel from './ProjectMemoryPanel';
import McpSetupGuide from './McpSetupGuide';
import McpClientManager from './McpClientManager';
import { clearMcpSetupProjectPreferences } from './mcp-setup-paths';
import { APP_VERSION } from '../version';
import { getSupportEventSnapshot, recordSupportEvent, subscribeToSupportEvents } from '../support-event-log';
import type { SupportRuntimeEvent } from '../support-event-log';

interface ActiveSession { conversationId: string; title: string; messageCount: number }
interface CandidateInboxPreview { file: File; projectId: string; fileName: string; records: number; updates: number; taskClaims: number; unsupported: number }
const MAX_PASTED_CANDIDATE_BYTES = 8 * 1024 * 1024;
interface ProjectSessionsState { projectId: string; value: { sessions: ProjectSessionSummary[]; total: number } }
interface ProjectHistoryState { projectId: string; sessionId: string; value: ProjectRevisionSummary[] }
interface ProjectDetailsDraft { projectId: string; name: string; summary: string; importantNotes: string }
const disconnectedSharedStatus: SharedProjectBackupStatus = { connected: false, state: 'disconnected' };
const emptyProjectTrustSummary: ProjectTrustSummary = { events: [], trusted: false, deviceKeyAvailable: false, readyForConfirmations: false };
const emptyProjectSessions: ProjectSessionSummary[] = [];
const emptyProjectSessionsState = { sessions: emptyProjectSessions, total: 0 };
const emptyProjectHistory: ProjectRevisionSummary[] = [];
type DiagnosticStatus = 'available' | 'unavailable' | 'unsupported';
type DiagnosticCheckId = 'indexedDb' | 'webCrypto' | 'secureContext' | 'sharedFileAccess' | 'inboxFileAccess' | 'storageEstimate';
interface ProjectDiagnosticReport {
  format: 'threadpack.support-diagnostics.v2';
  generatedAt: string;
  language: Lang;
  activeProjectCount: number | null;
  archivedProjectCount: number | null;
  checks: Record<DiagnosticCheckId, DiagnosticStatus>;
  originStorageEstimate: { usageBytes: number | null; quotaBytes: number | null; persistent: boolean | null };
  runtimeEvents: SupportRuntimeEvent[];
  includesUserContent: false;
}
type BackupPreflightState =
  | { phase: 'scanning'; bytesRead: number }
  | { phase: 'ready'; result: ProjectBackupPreflightResult }
  | { phase: 'failed'; error: string };
const BACKUP_MEMORY_PREVIEW_PAGE_SIZE = 50;

function projectUpdateTaskStateLabel(taskState: ProjectUpdateProposal['taskState'], t: Record<TranslationKey, string>): string | undefined {
  switch (taskState) {
    case 'not-started': return t.memoryTaskNotStarted;
    case 'in-progress': return t.memoryTaskInProgress;
    case 'done': return t.memoryTaskDone;
    case 'blocked': return t.memoryTaskBlocked;
    case 'unclear': return t.memoryTaskUnclear;
    default: return undefined;
  }
}

function projectTaskResultStatusLabel(status: ProjectUpdateProposal['status'], t: Record<TranslationKey, string>): string {
  switch (status) {
    case 'pending': return t.projectUpdatePending;
    case 'reviewing': return t.projectUpdateReviewStarted;
    case 'accepted': return t.projectUpdateAccepted;
    case 'rejected': return t.projectUpdateRejected;
    case 'revoked': return t.projectUpdateRevoked;
    default: return status;
  }
}

function projectUpdateEvidenceIssueLabel(issue: EvidenceBindingIssue | undefined, t: Record<TranslationKey, string>): string | undefined {
  switch (issue) {
    case 'missing_binding': return t.projectUpdateEvidenceIssueBinding;
    case 'missing_revision': return t.projectUpdateEvidenceIssueRevisionMissing;
    case 'project_mismatch': case 'source_mismatch': case 'missing_project_scope':
      return t.projectUpdateEvidenceIssueScope;
    case 'revision_mismatch': return t.projectUpdateEvidenceIssueRevisionMismatch;
    case 'revision_integrity': case 'revision_structure': case 'revision_content_invalid':
      return t.projectUpdateEvidenceIssueRevisionInvalid;
    case 'missing_message': case 'message_fingerprint_mismatch': case 'quote_mismatch':
    case 'quote_fingerprint_mismatch': case 'quote_range_mismatch':
      return t.projectUpdateEvidenceIssueCitation;
    case 'relation_mismatch': return t.projectUpdateEvidenceIssueRelation;
    default: return undefined;
  }
}

function projectTaskResultForClaim(proposals: readonly ProjectUpdateProposal[], claim: ProjectTaskClaim): ProjectUpdateProposal | undefined {
  return proposals.filter(proposal => proposal.category === 'task' && proposal.taskId === claim.taskId
    && proposal.claimId === claim.claimId && proposal.client === claim.client)
    .sort((first, second) => first.createdAt - second.createdAt || first.id.localeCompare(second.id)).at(-1);
}

function projectTaskResultSummary(result: ProjectUpdateProposal | undefined, claim: ProjectTaskClaim,
  t: Record<TranslationKey, string>): string | undefined {
  if (!result) return claim.state === 'active' ? t.projectTaskClaimAwaitingResult : undefined;
  const progress = result.taskState
    ? projectUpdateTaskStateComparison(result, [claim], t) ?? t.memoryTaskProgress + ' · ' + projectUpdateTaskStateLabel(result.taskState, t)
    : undefined;
  const revisionNotice = projectUpdateTaskRevisionNotice(result, [claim], t);
  const reviewNote = result.reviewNote ? t.memoryDecisionNote + ': ' + result.reviewNote : undefined;
  return [t.projectTaskClaimLatestResult, projectTaskResultStatusLabel(result.status, t), progress, revisionNotice, reviewNote]
    .filter(Boolean).join(' · ');
}

function projectUpdateTaskStateComparison(proposal: ProjectUpdateProposal, claims: readonly ProjectTaskClaim[],
  t: Record<TranslationKey, string>): string | undefined {
  if (!proposal.taskId || !proposal.claimId || proposal.category !== 'task' || !proposal.taskState) return undefined;
  const claim = claims.find(item => item.claimId === proposal.claimId && item.taskId === proposal.taskId && item.client === proposal.client);
  const current = projectUpdateTaskStateLabel(claim?.taskState, t);
  const submitted = projectUpdateTaskStateLabel(proposal.taskState, t);
  return current && submitted ? t.projectUpdateTaskStateComparison.replace('{current}', current).replace('{submitted}', submitted) : undefined;
}

function projectUpdateTaskRevisionNotice(proposal: ProjectUpdateProposal, claims: readonly ProjectTaskClaim[],
  t: Record<TranslationKey, string>): string | undefined {
  if (!proposal.taskId || !proposal.claimId || proposal.category !== 'task') return undefined;
  const claim = claims.find(item => item.claimId === proposal.claimId && item.taskId === proposal.taskId && item.client === proposal.client);
  if (!projectTaskRevisionChanged(proposal.taskRevision, claim?.taskRevision)) return undefined;
  return t.projectUpdateTaskRevisionChanged.replace('{submitted}', String(proposal.taskRevision))
    .replace('{current}', String(claim!.taskRevision));
}

function projectUpdateTaskLeaseNotice(proposal: ProjectUpdateProposal, claims: readonly ProjectTaskClaim[],
  t: Record<TranslationKey, string>): string | undefined {
  const state = projectUpdateTaskLeaseState(proposal, claims);
  if (state === 'expired') return t.projectUpdateTaskLeaseExpired;
  if (state === 'released') return t.projectUpdateTaskLeaseReleased;
  if (state === 'superseded') return t.projectUpdateTaskLeaseSuperseded;
  if (state === 'task-ineligible') return t.projectUpdateTaskNoLongerEligible;
  return undefined;
}

interface Props {
  activeSession: ActiveSession | null;
  t: Record<TranslationKey, string>;
  lang: Lang;
  close: () => void;
  readActiveSession: (conversationId: string) => Promise<ProjectSessionInput>;
  openSession: (content: string, filename: string, sourceQuote?: string) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
}

export default function ProjectLibrary({ activeSession, t, lang, close, readActiveSession, openSession, notify }: Props) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<ProjectRecord[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [resumableBackupRestoreAvailable, setResumableBackupRestoreAvailable] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [credentialManagerOpenRequest, setCredentialManagerOpenRequest] = useState<{ projectId: string; requestId: number } | null>(null);
  const credentialManagerOpenRequestId = useRef(0);
  useEffect(() => {
    setCredentialManagerOpenRequest(current => current && current.projectId !== selectedProjectId ? null : current);
  }, [selectedProjectId]);
  const [projectReload, setProjectReload] = useState(0);
  const [focusedProjectMemory, setFocusedProjectMemory] = useState<{ projectId: string; factId: string; requestId: number } | null>(null);
  const [projectSessionsState, setProjectSessionsState] = useState<ProjectSessionsState>({ projectId: '', value: emptyProjectSessionsState });
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newImportantNotes, setNewImportantNotes] = useState('');
  const [projectDetailsDraft, setProjectDetailsDraft] = useState<ProjectDetailsDraft | null>(null);
  const [historySelection, setHistorySelection] = useState<{ projectId: string; sessionId: string } | null>(null);
  const [projectHistoryState, setProjectHistoryState] = useState<ProjectHistoryState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setErrorState] = useState('');
  const setError = useCallback((message: string) => {
    if (message) recordSupportEvent('project_library.operation_error');
    setErrorState(message);
  }, []);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupRestoreError, setBackupRestoreError] = useState('');
  const [backupRestorePaused, setBackupRestorePaused] = useState(false);
  const [backupPreflight, setBackupPreflight] = useState<BackupPreflightState | null>(null);
  const [backupMemoryPreviewPage, setBackupMemoryPreviewPage] = useState(0);
  const [backupRestoreProgress, setBackupRestoreProgress] = useState<ProjectBackupRestoreProgress | null>(null);
  const [inactiveRestoreCheckpoints, setInactiveRestoreCheckpoints] = useState<InactiveProjectRestoreCheckpoint[] | null>(null);
  const [restoreCheckpointConfirmation, setRestoreCheckpointConfirmation] = useState<InactiveProjectRestoreCheckpoint | null>(null);
  const [restoreCheckpointError, setRestoreCheckpointError] = useState('');
  const [restoreCheckpointBusy, setRestoreCheckpointBusy] = useState(false);
  const [diagnosticReport, setDiagnosticReport] = useState<ProjectDiagnosticReport | null>(null);
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  const [supportIssueSummary, setSupportIssueSummary] = useState('');
  const [supportReproductionSteps, setSupportReproductionSteps] = useState('');
  const [runtimeEvents, setRuntimeEvents] = useState(getSupportEventSnapshot);
  const [sharedStatusEntry, setSharedStatusEntry] = useState<{ projectId: string; value: SharedProjectBackupStatus }>(
    { projectId: '', value: disconnectedSharedStatus });
  const sharedStatus = projectScopedValue(sharedStatusEntry, selectedProjectId, disconnectedSharedStatus);
  const setSharedStatusForProject = (projectId: string, value: SharedProjectBackupStatus) => {
    setSharedStatusEntry({ projectId, value });
  };
  const updateSharedStatusForProject = (projectId: string,
    update: (current: SharedProjectBackupStatus) => SharedProjectBackupStatus) => {
    setSharedStatusEntry(current => ({ projectId,
      value: update(projectScopedValue(current, projectId, disconnectedSharedStatus)) }));
  };
  const [proposals, setProposals] = useState<ProjectUpdateProposal[]>([]);
  const [proposalEvidenceCheck, setProposalEvidenceCheck] = useState<{ projectId: string; proposalId: string; bindingStatus: 'source_matched' | 'unverified' | 'invalid'; bindingIssue?: EvidenceBindingIssue } | null>(null);
  const [candidateInboxPreview, setCandidateInboxPreview] = useState<CandidateInboxPreview | null>(null);
  const [candidateInboxPasteOpen, setCandidateInboxPasteOpen] = useState(false);
  const [candidateInboxPasteText, setCandidateInboxPasteText] = useState('');
  const [taskClaims, setTaskClaims] = useState<ProjectTaskClaim[]>([]);
  const [taskClaimHandoffFallback, setTaskClaimHandoffFallback] = useState<{ projectId: string; claimId: string; contents: string } | null>(null);
  const [taskClaimCopyBusy, setTaskClaimCopyBusy] = useState(false);
  const taskClaimHandoffFallbackOutput = useRef<HTMLTextAreaElement>(null);
  const taskClaimCopySequence = useRef(0);
  const taskClaimCopyBusyRef = useRef(false);
  const taskClaimCopyMounted = useRef(false);
  const selectedProjectIdRef = useRef(selectedProjectId);
  selectedProjectIdRef.current = selectedProjectId;
  const [projectTrustSummaryEntry, setProjectTrustSummaryEntry] = useState<{ projectId: string; value: ProjectTrustSummary }>(
    { projectId: '', value: emptyProjectTrustSummary });
  const [confirmProposalAcceptanceState, setConfirmProposalAcceptanceState] = useState<{ projectId: string; value: string } | null>(null);
  const [proposalAcceptanceReason, setProposalAcceptanceReason] = useState('');
  const [confirmProposalRejectionState, setConfirmProposalRejectionState] = useState<{ projectId: string; value: string } | null>(null);
  const [proposalRejectionReason, setProposalRejectionReason] = useState('');
  const [editingProposalState, setEditingProposalState] = useState<{ projectId: string; value: string } | null>(null);
  const [editingProposalTopic, setEditingProposalTopic] = useState('');
  const [editingProposalStatement, setEditingProposalStatement] = useState('');
  const [editingProposalCategory, setEditingProposalCategory] = useState<ProjectUpdateProposal['category']>('decision');
  const [editingProposalTaskState, setEditingProposalTaskState] = useState<ProjectUpdateProposal['taskState']>('unclear');
  const [editingProposalEvidence, setEditingProposalEvidence] = useState('');
  const [editingProposalQuote, setEditingProposalQuote] = useState('');
  const backupInput = useRef<HTMLInputElement>(null);
  const requestedRestoreCheckpoint = useRef<InactiveProjectRestoreCheckpoint | null>(null);
  const diagnosticHeading = useRef<HTMLHeadingElement>(null);
  const candidateInboxInput = useRef<HTMLInputElement>(null);
  const backupPreflightController = useRef<AbortController | null>(null);
  const backupRestoreController = useRef<AbortController | null>(null);
  const inboxLoadInFlight = useRef(new Map<string, ProjectInboxLoadState>());
  const selectedProject = projects.find(project => project.id === selectedProjectId) ?? null;
  const confirmProposalAcceptanceId = projectScopedValue(confirmProposalAcceptanceState, selectedProjectId, '');
  const setConfirmProposalAcceptanceId = (value: string) => setConfirmProposalAcceptanceState(
    value ? { projectId: selectedProjectId, value } : null);
  const confirmProposalRejectionId = projectScopedValue(confirmProposalRejectionState, selectedProjectId, '');
  const setConfirmProposalRejectionId = (value: string) => setConfirmProposalRejectionState(
    value ? { projectId: selectedProjectId, value } : null);
  const editingProposalId = projectScopedValue(editingProposalState, selectedProjectId, '');
  const setEditingProposalId = (value: string) => setEditingProposalState(value ? { projectId: selectedProjectId, value } : null);
  const selectedProjectDetails = projectDetailsDraft?.projectId === selectedProjectId ? projectDetailsDraft : {
    projectId: selectedProjectId, name: selectedProject?.name ?? '',
    summary: selectedProject?.summary ?? '', importantNotes: selectedProject?.importantNotes ?? '',
  };
  const projectName = selectedProjectDetails.name;
  const summary = selectedProjectDetails.summary;
  const importantNotes = selectedProjectDetails.importantNotes;
  const updateProjectDetailsDraft = (field: 'name' | 'summary' | 'importantNotes', value: string) => {
    setProjectDetailsDraft(current => {
      const base = current?.projectId === selectedProjectId ? current : selectedProjectDetails;
      return { ...base, [field]: value };
    });
  };
  const setProjectName = (value: string) => updateProjectDetailsDraft('name', value);
  const setSummary = (value: string) => updateProjectDetailsDraft('summary', value);
  const setImportantNotes = (value: string) => updateProjectDetailsDraft('importantNotes', value);
  const selectedProjectSessionState = projectScopedValue(projectSessionsState, selectedProjectId, emptyProjectSessionsState);
  const sessions = selectedProjectSessionState.sessions;
  const sessionTotal = selectedProjectSessionState.total;
  const historySessionId = historySelection?.projectId === selectedProjectId ? historySelection.sessionId : '';
  const setHistorySessionId = (sessionId: string) => setHistorySelection(sessionId ? { projectId: selectedProjectId, sessionId } : null);
  const history = projectSessionScopedValue(projectHistoryState, selectedProjectId, historySessionId, emptyProjectHistory);
  const setProjectSessions = (projectId: string, result: { sessions: ProjectSessionSummary[]; total: number }) => {
    setProjectSessionsState({ projectId, value: result });
  };
  const projectTrustSummary = projectScopedValue(projectTrustSummaryEntry, selectedProjectId, emptyProjectTrustSummary);
  const setProjectTrustSummaryForProject = (projectId: string, value: ProjectTrustSummary) => {
    setProjectTrustSummaryEntry({ projectId, value });
  };
  const selectedProjectProposals = useMemo(() => projectUpdatesForProject(proposals, selectedProjectId),
    [proposals, selectedProjectId]);
  const selectedProjectTaskClaims = useMemo(() => taskClaims.filter(claim => claim.projectId === selectedProjectId),
    [selectedProjectId, taskClaims]);
  useEffect(() => setFocusedProjectMemory(null), [selectedProjectId]);
  const selectedProjectFocusRequest = focusedProjectMemory?.projectId === selectedProjectId ? focusedProjectMemory : null;
  const openMemoryFact = (factId: string) => setFocusedProjectMemory(current => ({
    projectId: selectedProjectId, factId,
    requestId: (current?.projectId === selectedProjectId ? current.requestId : 0) + 1,
  }));
  const focusProjectUpdateProposal = (proposalId: string) => {
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-project-update-proposal-id]'))
      .find(element => element.dataset.projectUpdateProposalId === proposalId);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
  };
  useEffect(() => {
    taskClaimCopyMounted.current = true;
    return () => {
      taskClaimCopyMounted.current = false;
      taskClaimCopySequence.current += 1;
      taskClaimCopyBusyRef.current = false;
    };
  }, []);
  useEffect(() => {
    setCandidateInboxPreview(null);
    setCandidateInboxPasteOpen(false);
    setCandidateInboxPasteText('');
    taskClaimCopySequence.current += 1;
    taskClaimCopyBusyRef.current = false;
    setTaskClaimCopyBusy(false);
    setTaskClaimHandoffFallback(null);
  }, [selectedProjectId]);
  useEffect(() => {
    if (!taskClaimHandoffFallback) return;
    taskClaimHandoffFallbackOutput.current?.focus();
    taskClaimHandoffFallbackOutput.current?.select();
  }, [taskClaimHandoffFallback]);
  const firstProjectSetup = !projectsLoading && projects.length === 0 && archivedProjects.length === 0;
  const projectGridClass = projectsLoading || projects.length > 0
    ? 'project-library-grid'
    : archivedProjects.length > 0 ? 'project-library-grid archived-only' : 'project-library-grid first-project-empty';
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }), [lang]);

  useEffect(() => {
    if (!selectedProjectId) {
      setProjectTrustSummaryForProject('', emptyProjectTrustSummary);
      return;
    }
    let active = true;
    void getProjectTrustSummary(selectedProjectId).then(summary => {
      if (active) setProjectTrustSummaryForProject(selectedProjectId, summary);
    }).catch(() => {
      if (active) setProjectTrustSummaryForProject(selectedProjectId, emptyProjectTrustSummary);
    });
    return () => { active = false; };
  }, [selectedProjectId, projectReload]);

  function proposalDecisionNoteTrust(proposal: ProjectUpdateProposal): string {
    const event = proposal.reviewTrustEventId
      ? projectTrustSummary.events.find(candidate => candidate.id === proposal.reviewTrustEventId)
      : undefined;
    const authenticated = !!proposal.reviewNote && !!proposal.reviewTrustEventId && !!proposal.reviewTrustEventHash
      && !!proposal.reviewTrustKeyId && !!projectTrustSummary.trusted
      && !!projectTrustSummary.verification?.verifiedEventIds.includes(proposal.reviewTrustEventId)
      && !!event && event.eventType === 'project-update.rejected' && event.subjectId === proposal.id
      && event.eventHash === proposal.reviewTrustEventHash && event.actorKeyId === proposal.reviewTrustKeyId
      && event.details?.proposalId === proposal.id && event.details?.toStatus === 'rejected'
      && event.details?.decisionNote === proposal.reviewNote
      && JSON.stringify(event.details?.snapshot) === JSON.stringify(proposal.auditHistory.at(-1)?.snapshot);
    return authenticated ? t.memoryDecisionNoteSigned : t.memoryDecisionNoteUnverified;
  }

  useEffect(() => () => backupPreflightController.current?.abort(), []);
  useEffect(() => subscribeToSupportEvents(() => setRuntimeEvents(getSupportEventSnapshot())), []);

  async function discardRestoreCheckpoint(checkpoint: InactiveProjectRestoreCheckpoint) {
    if (restoreCheckpointBusy || restoreCheckpointConfirmation?.projectId !== checkpoint.projectId) return;
    setRestoreCheckpointBusy(true);
    setRestoreCheckpointError('');
    try {
      const discarded = await discardInactiveProjectRestoreCheckpoint(checkpoint);
      if (!discarded) {
        setRestoreCheckpointError(t.projectRestoreCheckpointChanged);
        setInactiveRestoreCheckpoints(await listInactiveProjectRestoreCheckpoints());
      } else {
        setInactiveRestoreCheckpoints(current => current?.filter(item => item.projectId !== checkpoint.projectId) ?? []);
      }
      setRestoreCheckpointConfirmation(null);
    } catch {
      setRestoreCheckpointError(t.projectRestoreCheckpointDiscardFailed);
    } finally {
      setRestoreCheckpointBusy(false);
    }
  }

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
          setBackupPreflight({ phase: 'failed', error: value instanceof Error ? value.message : t.projectBackupPreflightFailed });
        }
      })
      .finally(() => {
        if (backupPreflightController.current === controller) backupPreflightController.current = null;
      });
  }

  function selectBackupFile(file: File | null) {
    if (!file) return;
    setBackupFile(file);
    setBackupRestoreError('');
    setBackupRestorePaused(false);
    setBackupRestoreProgress(null);
    setBackupMemoryPreviewPage(0);
    setError('');
    startBackupPreflight(file);
  }

  function clearBackupSelection() {
    requestedRestoreCheckpoint.current = null;
    backupPreflightController.current?.abort();
    backupPreflightController.current = null;
    setBackupFile(null);
    setBackupPreflight(null);
    setBackupRestoreError('');
    setBackupRestorePaused(false);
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

  async function refreshProjects(preferredId = selectedProjectId) {
    const [next, archived] = await Promise.all([listProjects(), listArchivedProjects()]);
    setProjects(next);
    setArchivedProjects(archived);
    const nextId = next.some(project => project.id === preferredId) ? preferredId : next[0]?.id ?? '';
    setSelectedProjectId(nextId);
    setProjectReload(value => value + 1);
    setSharedStatusForProject(nextId, nextId ? await syncSharedProjectBackup(nextId) : disconnectedSharedStatus);
  }

  async function refreshProjectMetadata(projectId: string) {
    const [next, archived] = await Promise.all([listProjects(), listArchivedProjects()]);
    setProjects(next);
    setArchivedProjects(archived);
    if (next.some(project => project.id === projectId)) setSelectedProjectId(projectId);
    setProjectReload(value => value + 1);
    setSharedStatusForProject(projectId, await syncSharedProjectBackup(projectId));
  }

  useEffect(() => {
    let active = true;
    void Promise.all([listProjects(), listArchivedProjects()]).then(([activeProjects, archived]) => {
      if (active) { setProjects(activeProjects); setArchivedProjects(archived); setSelectedProjectId(activeProjects[0]?.id ?? ''); }
    })
      .catch(value => { if (active) setError(value instanceof Error ? value.message : t.projectStorageError); })
      .finally(() => { if (active) setProjectsLoading(false); });
    return () => { active = false; };
  }, [t.projectStorageError]);

  useEffect(() => {
    let active = true;
    setInactiveRestoreCheckpoints(null);
    setRestoreCheckpointError('');
    void listInactiveProjectRestoreCheckpoints().then(checkpoints => {
      if (active) setInactiveRestoreCheckpoints(checkpoints);
    }).catch(() => {
      if (active) setRestoreCheckpointError(t.projectRestoreCheckpointLoadFailed);
    });
    return () => { active = false; };
  }, [projectReload, t.projectRestoreCheckpointLoadFailed]);

  useEffect(() => {
    if (projectsLoading) return;
    let active = true;
    void hasResumableProjectBackupRestore().then(available => {
      if (active) setResumableBackupRestoreAvailable(available);
    }).catch(value => {
      if (active) setError(value instanceof Error ? value.message : t.projectStorageError);
    });
    return () => { active = false; };
  }, [projectsLoading, projectReload, setError, t.projectStorageError]);

  useEffect(() => {
    if (!selectedProjectId) { setSharedStatusForProject('', disconnectedSharedStatus); return; }
    let active = true;
    void getSharedProjectBackupStatus(selectedProjectId).then(async current => {
      let latest = current.connected && current.state === 'out-of-date'
        ? await syncSharedProjectBackup(selectedProjectId) : current;
      const recovered = await recoverStaleProjectUpdateReviews(selectedProjectId);
      if (recovered) {
        if (current.connected) latest = await syncSharedProjectBackup(selectedProjectId);
        const [nextProjects, nextProposals] = await Promise.all([
          listProjects(), listProjectUpdateProposals(selectedProjectId),
        ]);
        if (active) { setProjects(nextProjects); setProposals(nextProposals); }
      }
      if (active) setSharedStatusForProject(selectedProjectId, latest);
    }).catch(() => { if (active) setSharedStatusForProject(selectedProjectId, { connected: true, state: 'error' }); });
    return () => { active = false; };
  }, [selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId) { setProposals([]); return; }
    let active = true;
    const inboxLoadOwner = {};
    const load = async () => {
      await runProjectScopedInboxLoad(inboxLoadInFlight.current, selectedProjectId, inboxLoadOwner,
        () => active && document.visibilityState === 'visible', async () => {
        const result = sharedStatus.inboxConnected
          ? await importSharedProjectUpdates(selectedProjectId)
          : { imported: 0, pending: 0, changed: false };
        const status = await syncChangedProjectInbox(result.changed,
          () => syncSharedProjectBackup(selectedProjectId));
        const next = await listProjectUpdateProposals(selectedProjectId);
        const nextTaskClaims = await listProjectTaskClaims(selectedProjectId);
        if (active) {
          setProposals(next);
          setTaskClaims(nextTaskClaims);
        }
        if (active && status) {
          setSharedStatusForProject(selectedProjectId, status);
          setProjects(await listProjects());
          setProjectReload(value => value + 1);
        }
      });
    };
    void load().catch(value => { if (active) setError(value instanceof Error ? value.message : t.projectStorageError); });
    const timer = sharedStatus.inboxConnected ? window.setInterval(() => { void load().catch(() => {}); }, 2000) : undefined;
    const handleVisibilityChange = () => { if (document.visibilityState === 'visible') void load().catch(() => {}); };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [selectedProjectId, sharedStatus.inboxConnected, projectReload, t.projectStorageError]);

  useEffect(() => {
    if (!selectedProjectId) return;
    let active = true;
    let sequence = 0;
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('threadpack-project-memory-changes-v1');
    channel.addEventListener('message', event => {
      const stores = (event.data as { type?: unknown; stores?: unknown } | null)?.stores;
      if ((event.data as { type?: unknown } | null)?.type !== 'changed' || !Array.isArray(stores)) return;
      const refreshSessions = stores.some(store => store === 'sessions' || store === 'revisions');
      const refreshCoordination = stores.some(store => store === 'claims' || store === 'updates' || store === 'memory');
      if (!refreshSessions && !refreshCoordination) return;
      const currentSequence = ++sequence;
      void Promise.all([
        refreshSessions ? listProjectSessions(selectedProjectId, query) : Promise.resolve(undefined),
        refreshCoordination ? listProjectTaskClaims(selectedProjectId) : Promise.resolve(undefined),
        refreshCoordination ? listProjectUpdateProposals(selectedProjectId) : Promise.resolve(undefined),
      ]).then(([sessionsResult, claimsResult, proposalsResult]) => {
        if (!active || currentSequence !== sequence) return;
        if (sessionsResult) {
          setProjectSessions(selectedProjectId, sessionsResult);
          setProjectReload(value => value + 1);
        }
        if (claimsResult) setTaskClaims(claimsResult);
        if (proposalsResult) {
          setProposals(proposalsResult);
          setProjectReload(value => value + 1);
        }
      }).catch(value => {
        if (active && currentSequence === sequence) setError(value instanceof Error ? value.message : t.projectStorageError);
      });
    });
    return () => { active = false; channel.close(); };
  }, [selectedProjectId, query, t.projectStorageError]);

  useEffect(() => {
    if (!selectedProjectId) return;
    let active = true;
    const maximumTimeout = 2_147_483_647;
    const refresh = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      try {
        const latest = await listProjectTaskClaims(selectedProjectId);
        if (active) setTaskClaims(latest);
      } catch (value) {
        if (active) setError(value instanceof Error ? value.message : t.projectStorageError);
      }
    };
    const nextExpiry = selectedProjectTaskClaims.reduce((nearest, claim) => claim.expiresAt !== undefined && claim.expiresAt > Date.now()
      ? Math.min(nearest, claim.expiresAt) : nearest, Number.POSITIVE_INFINITY);
    const timer = Number.isFinite(nextExpiry)
      ? window.setTimeout(() => { void refresh(); }, Math.max(0, Math.min(maximumTimeout, nextExpiry - Date.now() + 1)))
      : undefined;
    const handleVisibilityChange = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [selectedProjectId, selectedProjectTaskClaims, setError, t.projectStorageError]);

  const hasReviewingProposal = selectedProjectProposals.some(proposal => proposal.status === 'reviewing');
  useEffect(() => {
    if (!selectedProjectId || !hasReviewingProposal) return;
    let active = true;
    let recovering = false;
    let reportedRecoveryError = false;
    const retryStaleReview = async () => {
      if (recovering) return;
      recovering = true;
      try {
        if (!await recoverStaleProjectUpdateReviews(selectedProjectId)) return;
        const current = await getSharedProjectBackupStatus(selectedProjectId);
        const latest = current.connected ? await syncSharedProjectBackup(selectedProjectId) : current;
        const [nextProjects, nextProposals] = await Promise.all([
          listProjects(), listProjectUpdateProposals(selectedProjectId),
        ]);
        if (active) {
          setProjects(nextProjects);
          setProposals(nextProposals);
          setProjectReload(value => value + 1);
          setSharedStatusForProject(selectedProjectId, latest);
          reportedRecoveryError = false;
          setError('');
        }
      } catch (value) {
        if (active && !reportedRecoveryError) {
          reportedRecoveryError = true;
          setError(value instanceof Error ? value.message : t.projectStorageError);
        }
      } finally {
        recovering = false;
      }
    };
    const timer = window.setInterval(() => { void retryStaleReview(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedProjectId, hasReviewingProposal, setError, t.projectStorageError]);

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmProposalAcceptanceState(null);
    setConfirmProposalRejectionState(null);
    setProposalAcceptanceReason('');
    setProposalRejectionReason('');
    setEditingProposalState(null);
    setHistorySelection(null);
  }, [selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId) { setProjectSessions('', emptyProjectSessionsState); return; }
    let active = true;
    const timer = setTimeout(() => {
      void listProjectSessions(selectedProjectId, query).then(result => {
        if (active) setProjectSessions(selectedProjectId, result);
      }).catch(value => { if (active) setError(value instanceof Error ? value.message : t.projectStorageError); });
    }, query ? 180 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [selectedProjectId, query, projectReload, t.projectStorageError]);

  useEffect(() => {
    if (!selectedProjectId || !historySessionId) { setProjectHistoryState(null); return; }
    let active = true;
    void listProjectRevisions(selectedProjectId, historySessionId).then(value => {
      if (active) setProjectHistoryState({ projectId: selectedProjectId, sessionId: historySessionId, value });
    })
      .catch(value => { if (active) setError(value instanceof Error ? value.message : t.projectStorageError); });
    return () => { active = false; };
  }, [selectedProjectId, historySessionId, projectReload, t.projectStorageError]);

  async function run(action: string, operation: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(action); setError('');
    try { await operation(); }
    catch (value) { setError(value instanceof Error ? value.message : t.projectStorageError); }
    finally { setBusy(''); }
  }

  function create() {
    if (projectsLoading) return;
    void run('create', async () => {
      const initialDetails = projects.length === 0
        ? { summary: newSummary, importantNotes: newImportantNotes }
        : undefined;
      const project = await createProject(newName, initialDetails);
      setNewName('');
      setNewSummary('');
      setNewImportantNotes('');
      await refreshProjects(project.id);
      notify(t.projectCreated);
    });
  }

  function saveDetails() {
    if (!selectedProject) return;
    void run('details', async () => {
      const project = await updateProject(selectedProject.id, { name: projectName, summary, importantNotes });
      await refreshProjectMetadata(project.id);
      notify(t.projectDetailsSaved);
    });
  }

  function connectSharedFile() {
    if (!selectedProject) return;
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
      const handle = await picker.call(window, { suggestedName, types: [{ description: 'ThreadPack project state', accept: { 'application/x-ndjson': ['.jsonl'] } }] });
      const status = await connectSharedProjectBackup(projectId, handle as SharedProjectFileHandle);
      setSharedStatusForProject(selectedProject.id, status);
      if (status.state !== 'current') setError(t.projectSharedFailed);
      else notify(t.projectSharedCurrent);
    });
  }

  function reconnectSharedFile() {
    if (!selectedProject) return;
    void run('shared-reconnect', async () => {
      const status = await reconnectSharedProjectBackup(selectedProject.id);
      setSharedStatusForProject(selectedProject.id, status);
      if (status.state !== 'current') setError(status.state === 'permission-required' ? t.projectSharedPermission : t.projectSharedFailed);
      else notify(t.projectSharedCurrent);
    });
  }

  function disconnectSharedFile() {
    if (!selectedProject) return;
    void run('shared-disconnect', async () => {
      await disconnectSharedProjectBackup(selectedProject.id);
      setSharedStatusForProject(selectedProject.id, disconnectedSharedStatus);
      notify(t.projectSharedDisconnected);
    });
  }

  function connectUpdateInbox() {
    if (!selectedProject) return;
    const picker = (window as Window & {
      showOpenFilePicker?: (options: { multiple?: boolean; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>;
    }).showOpenFilePicker;
    if (!supportsLocalFilePicker('showOpenFilePicker') || !picker) { setError(t.projectSharedUnsupported); return; }
    void run('inbox-connect', async () => {
      const [handle] = await picker.call(window, { multiple: false, types: [{ description: 'ThreadPack update inbox', accept: { 'application/x-ndjson': ['.jsonl'] } }] });
      if (!handle) return;
      const result = await connectSharedProjectInbox(selectedProject.id, handle as SharedProjectFileHandle);
      updateSharedStatusForProject(selectedProject.id, current => ({ ...current, inboxConnected: true,
        inboxFilename: handle.name, pendingUpdates: result.pending }));
      setProposals(await listProjectUpdateProposals(selectedProject.id));
      setTaskClaims(await listProjectTaskClaims(selectedProject.id));
      await refreshProjectMetadata(selectedProject.id);
    });
  }

  function reviewProposal(proposal: ProjectUpdateProposal, decision: 'accepted' | 'rejected') {
    if (!selectedProject) return;
    if (decision === 'accepted' && confirmProposalAcceptanceId !== proposal.id) {
      setConfirmProposalAcceptanceId(proposal.id);
      setProposalAcceptanceReason('');
      return;
    }
    if (decision === 'rejected' && confirmProposalRejectionId !== proposal.id) {
      setConfirmProposalRejectionId(proposal.id);
      setProposalRejectionReason('');
      return;
    }
    void run('proposal-review', async () => {
      let completed = false;
      try {
        const factStatus = await reviewProjectUpdateProposal(selectedProject.id, proposal.id, decision,
          decision === 'accepted' ? proposalAcceptanceReason : proposalRejectionReason);
        setTaskClaims(await listProjectTaskClaims(selectedProject.id));
        await refreshProjectMetadata(selectedProject.id);
        notify(decision === 'accepted'
          ? factStatus === 'confirmed' ? t.projectUpdateAccepted : t.projectUpdateAcceptedConflict
          : t.projectUpdateRejected);
        completed = true;
      } finally {
        setProposals(await listProjectUpdateProposals(selectedProject.id));
        if (completed && decision === 'accepted') {
          setConfirmProposalAcceptanceId('');
          setProposalAcceptanceReason('');
        }
        if (completed && decision === 'rejected') {
          setConfirmProposalRejectionId('');
          setProposalRejectionReason('');
        }
      }
    });
  }

  function beginProposalEdit(proposal: ProjectUpdateProposal) {
    setEditingProposalId(proposal.id);
    setEditingProposalTopic(proposal.topic);
    setEditingProposalStatement(proposal.statement);
    setEditingProposalCategory(proposal.category);
    setEditingProposalTaskState(proposal.taskState ?? 'unclear');
    setEditingProposalEvidence(proposal.evidenceReference);
    setEditingProposalQuote(proposal.evidenceQuote);
  }

  function saveProposalEdit(proposal: ProjectUpdateProposal) {
    if (!selectedProject) return;
    void run('proposal-edit', async () => {
      await editProjectUpdateProposal(selectedProject.id, proposal.id, {
        category: editingProposalCategory, topic: editingProposalTopic, statement: editingProposalStatement,
        ...(editingProposalCategory === 'task' ? { taskState: editingProposalTaskState } : {}),
        evidenceReference: editingProposalEvidence, evidenceQuote: editingProposalQuote,
      });
      setProposalEvidenceCheck(current => current?.projectId === selectedProject.id && current.proposalId === proposal.id ? null : current);
      setEditingProposalId('');
      setProposals(await listProjectUpdateProposals(selectedProject.id));
    });
  }

  function recheckProposalEvidence(proposal: ProjectUpdateProposal) {
    if (!selectedProject) return;
    const projectId = selectedProject.id;
    void run('proposal-evidence-check', async () => {
      const result = await assessProjectUpdateProposalEvidence(projectId, proposal.id);
      if (selectedProjectIdRef.current === projectId) {
        setProposalEvidenceCheck({ projectId, proposalId: proposal.id, bindingStatus: result.bindingStatus, bindingIssue: result.bindingIssue });
      }
    });
  }

  function revokeProposal(proposal: ProjectUpdateProposal) {
    if (!selectedProject) return;
    void run('proposal-revoke', async () => {
      await revokeAcceptedProjectUpdate(selectedProject.id, proposal.id);
      setProposals(await listProjectUpdateProposals(selectedProject.id));
      setTaskClaims(await listProjectTaskClaims(selectedProject.id));
      await refreshProjectMetadata(selectedProject.id);
      notify(t.projectUpdateRevoked);
    });
  }

  function releaseTaskClaim(claim: ProjectTaskClaim) {
    if (!selectedProject || claim.projectId !== selectedProject.id
      || claim.state !== 'active' && claim.state !== 'task-ineligible') return;
    const projectId = selectedProject.id;
    void run('task-claim-release', async () => {
      await releaseProjectTaskClaim(projectId, claim.claimId);
      setTaskClaims(await listProjectTaskClaims(projectId));
      await refreshProjectMetadata(projectId);
      notify(t.projectTaskClaimReleaseCompleted);
    });
  }

  async function deliverTaskClaimHandoff(claim: ProjectTaskClaim, delivery: 'copy' | 'download') {
    const projectId = selectedProjectId;
    if (!projectId || claim.projectId !== projectId || !taskClaimCopyMounted.current || taskClaimCopyBusyRef.current) return;
    const sequence = ++taskClaimCopySequence.current;
    taskClaimCopyBusyRef.current = true;
    setTaskClaimCopyBusy(true);
    if (delivery === 'copy') setTaskClaimHandoffFallback(null);
    try {
      const snapshot = await readProjectContextExportSnapshot(projectId);
      if (!taskClaimCopyMounted.current || sequence !== taskClaimCopySequence.current || selectedProjectIdRef.current !== projectId) return;
      const freshClaim = snapshot.taskClaims.find(current => current.claimId === claim.claimId
        && current.taskId === claim.taskId && current.client === claim.client);
      if (!freshClaim) { setError(t.projectStorageError); return; }
      const contents = buildProjectTaskClaimHandoff(freshClaim, snapshot.observedAt);
      if (delivery === 'download') {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = 'threadpack-task-snapshot.json';
        document.body.append(anchor); anchor.click(); anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        if (taskClaimCopyMounted.current && sequence === taskClaimCopySequence.current && selectedProjectIdRef.current === projectId) {
          notify(t.projectTaskClaimDownloadCompleted);
        }
      } else {
        try {
          await navigator.clipboard.writeText(contents);
          if (taskClaimCopyMounted.current && sequence === taskClaimCopySequence.current && selectedProjectIdRef.current === projectId) {
            notify(t.projectTaskClaimCopyCompleted);
          }
        } catch {
          if (taskClaimCopyMounted.current && sequence === taskClaimCopySequence.current && selectedProjectIdRef.current === projectId) {
            setTaskClaimHandoffFallback({ projectId, claimId: freshClaim.claimId, contents });
          }
        }
      }
    } catch {
      if (taskClaimCopyMounted.current && sequence === taskClaimCopySequence.current && selectedProjectIdRef.current === projectId) {
        setError(t.projectStorageError);
      }
    } finally {
      if (taskClaimCopyMounted.current && sequence === taskClaimCopySequence.current) {
        taskClaimCopyBusyRef.current = false;
        setTaskClaimCopyBusy(false);
      }
    }
  }

  async function copyTaskClaimHandoff(claim: ProjectTaskClaim) {
    await deliverTaskClaimHandoff(claim, 'copy');
  }

  async function downloadTaskClaimHandoff(claim: ProjectTaskClaim) {
    await deliverTaskClaimHandoff(claim, 'download');
  }

  function checkUpdateInbox() {
    if (!selectedProject) return;
    void run('inbox-check', async () => {
      const result = await importSharedProjectUpdates(selectedProject.id);
      setProposals(await listProjectUpdateProposals(selectedProject.id));
      setTaskClaims(await listProjectTaskClaims(selectedProject.id));
      await refreshProjectMetadata(selectedProject.id);
      if (!result.imported) notify(t.projectUpdateNoNewUpdates);
    });
  }

  function previewCandidateInboxFile(file: File | null) {
    if (!selectedProject || !file) return;
    const projectId = selectedProject.id;
    setCandidateInboxPreview(null);
    void run('inbox-file-preview', async () => {
      if (file.size > MAX_SHARED_PROJECT_BACKUP_BYTES) throw new Error(t.projectUpdateInboxFileTooLarge);
      const reader = file.stream().getReader();
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let records = 0;
      let updates = 0;
      let taskClaims = 0;
      let unsupported = 0;
      let pendingLine = '';
      let pendingBytes = 0;
      let oversizedLine = false;
      const processLine = (line: string, oversized: boolean) => {
        if (!oversized && !line.trim()) return;
        records++;
        if (oversized || utf8ByteLength(line) > 64 * 1024) { unsupported++; return; }
        try {
          const record = JSON.parse(line) as { type?: unknown; version?: unknown; proposal?: unknown; event?: unknown } | null;
          if (!record || typeof record !== 'object' || record.version !== 1) { unsupported++; return; }
          if (record.type === 'threadpack_update' && record.proposal && typeof record.proposal === 'object') updates++;
          else if (record.type === 'threadpack_task_claim' && record.event && typeof record.event === 'object') taskClaims++;
          else unsupported++;
        } catch { unsupported++; }
      };
      const consumeText = (text: string) => {
        let start = 0;
        for (let newline = text.indexOf('\n'); newline >= 0; newline = text.indexOf('\n', start)) {
          const segment = text.slice(start, newline);
          pendingBytes += utf8ByteLength(segment);
          if (pendingBytes > 64 * 1024) oversizedLine = true;
          else if (!oversizedLine) pendingLine += segment;
          processLine(pendingLine.endsWith('\r') ? pendingLine.slice(0, -1) : pendingLine, oversizedLine);
          pendingLine = '';
          pendingBytes = 0;
          oversizedLine = false;
          start = newline + 1;
        }
        const tail = text.slice(start);
        pendingBytes += utf8ByteLength(tail);
        if (pendingBytes > 64 * 1024) oversizedLine = true;
        else if (!oversizedLine) pendingLine += tail;
      };
      try {
        for (;;) {
          const next = await reader.read();
          if (next.done) break;
          consumeText(decoder.decode(next.value, { stream: true }));
        }
        consumeText(decoder.decode());
        if (pendingBytes || pendingLine || oversizedLine) processLine(pendingLine, oversizedLine);
      } catch {
        await reader.cancel().catch(() => {});
        throw new Error(t.projectUpdateInboxInvalidEncoding);
      } finally { reader.releaseLock(); }
      setCandidateInboxPreview({ file, projectId, fileName: file.name, records, updates, taskClaims, unsupported });
    });
  }

  function importPreviewedCandidateFile() {
    if (!selectedProject || !candidateInboxPreview || candidateInboxPreview.projectId !== selectedProject.id
      || candidateInboxPreview.unsupported || candidateInboxPreview.updates + candidateInboxPreview.taskClaims === 0) return;
    const projectId = selectedProject.id;
    const file = candidateInboxPreview.file;
    void run('inbox-file-import', async () => {
      const result = await importSharedProjectUpdatesFile(projectId, file);
      setProposals(await listProjectUpdateProposals(projectId));
      setTaskClaims(await listProjectTaskClaims(projectId));
      await refreshProjectMetadata(projectId);
      setCandidateInboxPreview(null);
      setCandidateInboxPasteOpen(false);
      setCandidateInboxPasteText('');
      if (result.imported) notify(t.projectUpdateFileImported.replace('{count}', new Intl.NumberFormat(lang).format(result.imported)));
      else notify(t.projectUpdateNoNewUpdates);
    });
  }

  function previewPastedCandidateInbox() {
    if (!selectedProject) return;
    if (!candidateInboxPasteText.trim()) { setError(t.projectUpdatePasteEmpty); return; }
    if (utf8ByteLength(candidateInboxPasteText) > MAX_PASTED_CANDIDATE_BYTES) { setError(t.projectUpdatePasteTooLarge); return; }
    const file = new File([candidateInboxPasteText], 'pasted-candidate-updates.jsonl', { type: 'application/x-ndjson' });
    setCandidateInboxPasteOpen(false);
    setCandidateInboxPasteText('');
    previewCandidateInboxFile(file);
  }

  function reconnectUpdateInbox() {
    if (!selectedProject) return;
    void run('inbox-reconnect', async () => {
      await reconnectSharedProjectInbox(selectedProject.id);
      setSharedStatusForProject(selectedProject.id, await getSharedProjectBackupStatus(selectedProject.id));
      setProposals(await listProjectUpdateProposals(selectedProject.id));
      setTaskClaims(await listProjectTaskClaims(selectedProject.id));
      await refreshProjectMetadata(selectedProject.id);
    });
  }

  function saveSession() {
    if (!activeSession || !selectedProject) return;
    void run('save-session', async () => {
      const snapshot = await readActiveSession(activeSession.conversationId);
      const result = await saveProjectSession(selectedProject.id, snapshot);
      await refreshProjects(selectedProject.id);
      notify(result.duplicate ? t.projectDuplicate : t.projectSessionSaved);
    });
  }

  function openSavedSession(sessionId: string, version?: number, sourceQuote?: string) {
    if (!selectedProject) return;
    void run('open-session', async () => {
      const saved = await getProjectSession(selectedProject.id, sessionId, version);
      close();
      openSession(saved.content, 'threadpack-session.jsonl', sourceQuote);
    });
  }

  function restoreRevision(sessionId: string, version: number) {
    if (!selectedProject) return;
    void run('restore-revision', async () => {
      await restoreProjectRevision(selectedProject.id, sessionId, version);
      await refreshProjects(selectedProject.id);
      notify(t.projectRevisionRestored);
    });
  }

  function removeSelectedProject() {
    if (!selectedProject) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    void run('delete-project', async () => {
      await deleteProject(selectedProject.id);
      try {
        if (typeof window !== 'undefined') clearMcpSetupProjectPreferences(window.localStorage, selectedProject.id);
      } catch {
      }
      setConfirmDelete(false);
      await refreshProjects('');
      notify(t.projectDeleted);
    });
  }

  function archiveSelectedProject() {
    if (!selectedProject) return;
    void run('archive-project', async () => {
      await archiveProject(selectedProject.id);
      await refreshProjects('');
      notify(t.projectArchived);
    });
  }

  function restoreArchiveItem(projectId: string) {
    void run('restore-archived-project', async () => {
      const project = await restoreArchivedProject(projectId);
      await refreshProjects(project.id);
      notify(t.projectArchiveRestored);
    });
  }

  function downloadBackup() {
    if (!selectedProject) return;
    void run('backup', async () => {
      const blob = await exportProjectBackup(selectedProject.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `threadpack-project-${selectedProject.id.slice(0, 8)}.jsonl`;
      document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify(t.projectBackupExported);
    });
  }

  function restoreBackup() {
    if (!backupFile || backupPreflight?.phase !== 'ready') return;
    const requestedCheckpoint = requestedRestoreCheckpoint.current;
    if (requestedCheckpoint && backupPreflight.result.sourceChainHash !== requestedCheckpoint.sourceChainHash) return;
    setBackupRestoreError('');
    setBackupRestorePaused(false);
    let lastProgressPercent = -1;
    void run('backup-import', async () => {
      const controller = new AbortController();
      backupRestoreController.current = controller;
      setBackupRestoreProgress({ recordsProcessed: 0, totalRecords: backupPreflight.result.totalRecords });
      let restored;
      try {
        restored = await restoreProjectBackup(backupFile, progress => {
          const percent = progress.totalRecords > 0 ? Math.floor(progress.recordsProcessed / progress.totalRecords * 100) : 0;
          if (percent === lastProgressPercent) return;
          lastProgressPercent = percent;
          setBackupRestoreProgress(progress);
        }, backupPreflight.result.sourceChainHash, controller.signal);
      } catch (value) {
        setBackupRestoreProgress(null);
        if (controller.signal.aborted && value instanceof Error && value.name === 'AbortError') {
          setBackupRestorePaused(true);
          setResumableBackupRestoreAvailable(true);
          setError('');
          return;
        }
        setBackupRestoreError(value instanceof Error ? value.message : t.projectStorageError);
        throw new Error(isQuotaExceededRestoreError(value) ? t.projectBackupQuotaExceededRecoveryHint : t.projectBackupRestoreFailed);
      } finally {
        if (backupRestoreController.current === controller) backupRestoreController.current = null;
      }
      setBackupFile(null);
      setBackupPreflight(null);
      requestedRestoreCheckpoint.current = null;
      setBackupRestoreProgress(null);
      setBackupMemoryPreviewPage(0);
      await refreshProjects(restored.project.id);
      notify(restored.alreadyImported ? t.projectBackupAlreadyImported
        : restored.resumed ? t.projectBackupRestoreResumed : t.projectBackupRestored);
    });
  }

  async function runDiagnostics() {
    if (diagnosticsBusy) return;
    setDiagnosticsBusy(true);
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

      const browserStorage = navigator.storage;
      let usageBytes: number | null = null;
      let quotaBytes: number | null = null;
      let persistent: boolean | null = null;
      let storageEstimateAvailable = false;
      if (browserStorage?.estimate) {
        try {
          const estimate = await browserStorage.estimate();
          usageBytes = Number.isFinite(estimate.usage) ? estimate.usage! : null;
          quotaBytes = Number.isFinite(estimate.quota) ? estimate.quota! : null;
          storageEstimateAvailable = usageBytes !== null || quotaBytes !== null;
        } catch { storageEstimateAvailable = false; }
      }
      if (browserStorage?.persisted) {
        try { persistent = await browserStorage.persisted(); } catch { persistent = null; }
      }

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
          storageEstimate: storageEstimateAvailable ? 'available' : 'unsupported',
        },
        originStorageEstimate: { usageBytes, quotaBytes, persistent },
        runtimeEvents: getSupportEventSnapshot(),
        includesUserContent: false,
      });
    } catch {
      setError(t.projectDiagnosticFailed);
    } finally {
      setDiagnosticsBusy(false);
    }
  }

  function downloadDiagnosticReport() {
    const issueSummary = supportIssueSummary.trim();
    const reproductionSteps = supportReproductionSteps.trim();
    if (!diagnosticReport || !issueSummary || !reproductionSteps) return;
    const report = {
      format: 'threadpack.support-report.v2',
      generatedAt: new Date().toISOString(),
      threadpackVersion: APP_VERSION,
      language: diagnosticReport.language,
      browser: { userAgent: navigator.userAgent, secureContext: window.isSecureContext },
      issue: { summary: issueSummary, reproductionSteps },
      diagnostics: { ...diagnosticReport, runtimeEvents },
      includesProjectContent: false,
      includesUserProvidedText: true,
      includesRuntimeEventMessages: false,
      includesStackTraces: false,
    } as const;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `threadpack-support-report-${report.generatedAt.replace(/[:.]/g, '-')}.json`;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function diagnosticStatusText(status: DiagnosticStatus) {
    return status === 'available' ? t.projectDiagnosticAvailable : status === 'unsupported' ? t.projectDiagnosticUnsupported : t.projectDiagnosticUnavailable;
  }

  function formatBytes(value: number | null) {
    return value === null ? t.projectDiagnosticUnknown : `${new Intl.NumberFormat(lang).format(value)} ${t.projectBackupRestoreBytes}`;
  }

  function formatBackupPreflightSummary(result: ProjectBackupPreflightResult) {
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

  function formatBackupMigrationPreview(result: ProjectBackupPreflightResult) {
    return t.projectBackupMigrationPreview
      .replace('{targetVersion}', new Intl.NumberFormat(lang).format(result.targetVersion))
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
    <div className="project-library-heading"><div><h2>{t.projectsTitle}</h2><p className="dialog-subtitle">{t.projectsHint}</p></div><button className="button secondary small" disabled={!!busy || !!backupFile} onClick={() => openBackupPicker()}><Upload size={14} />{t.projectBackupImport}</button></div>
    <input ref={backupInput} className="file-input" type="file" accept=".jsonl,application/x-ndjson,application/json" aria-label={t.projectBackupImport} onChange={event => { selectBackupFile(event.target.files?.[0] ?? null); event.target.value = ''; }} />
    {resumableBackupRestoreAvailable && !backupFile && <p className="project-backup-restore-paused" role="status">{t.projectBackupResumeAvailable}</p>}
    {error && <div className="project-error" role="alert"><p>{error}</p>
      {error === t.projectBackupQuotaExceededRecoveryHint && <button type="button" className="button secondary small" disabled={diagnosticsBusy}
        onClick={() => { void runDiagnostics(); diagnosticHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          diagnosticHeading.current?.focus({ preventScroll: true }); }}>{diagnosticsBusy ? t.projectDiagnosticRunning : t.projectBackupOpenStorageDiagnostics}</button>}
      {backupRestoreError && <details><summary>{t.projectBackupRestoreTechnicalDetails}</summary><p>{backupRestoreError}</p></details>}</div>}
    {inactiveRestoreCheckpoints !== null && inactiveRestoreCheckpoints.length > 0 && <section className="project-backup-restore" aria-label={t.projectRestoreCheckpointTitle} aria-busy={restoreCheckpointBusy}>
      <div><h3>{t.projectRestoreCheckpointTitle}</h3><p>{t.projectRestoreCheckpointDescription}</p></div>
      <ul>{inactiveRestoreCheckpoints.map(checkpoint => <li key={checkpoint.projectId}>
        <strong>{checkpoint.projectName}</strong>
        <p>{t.projectRestoreCheckpointProgress.replace('{count}', new Intl.NumberFormat(lang).format(checkpoint.recordCount))}</p>
        <p>{t.projectRestoreCheckpointUntil.replace('{date}', dateFormatter.format(new Date(checkpoint.resumeUntil)))}</p>
        <button className="button secondary small" type="button" disabled={!!busy || !!backupFile || restoreCheckpointBusy
          || restoreCheckpointConfirmation?.projectId === checkpoint.projectId}
          onClick={() => openBackupPicker(checkpoint)}>{t.projectRestoreCheckpointResume}</button>
        {restoreCheckpointConfirmation?.projectId === checkpoint.projectId
          ? <div role="group" aria-label={t.projectRestoreCheckpointConfirmTitle}>
            <p>{t.projectRestoreCheckpointConfirmDescription}</p>
            <button className="button danger small" type="button" disabled={restoreCheckpointBusy}
              onClick={() => void discardRestoreCheckpoint(checkpoint)}>
              {restoreCheckpointBusy ? t.projectRestoreCheckpointDiscarding : t.projectRestoreCheckpointConfirm}
            </button>
            <button className="button secondary small" type="button" disabled={restoreCheckpointBusy}
              onClick={() => setRestoreCheckpointConfirmation(null)}>{t.cancel}</button>
          </div>
          : <button className="button secondary small" type="button" disabled={restoreCheckpointBusy}
            onClick={() => setRestoreCheckpointConfirmation(checkpoint)}>{t.projectRestoreCheckpointDiscard}</button>}
      </li>)}</ul>
      {restoreCheckpointError && <p className="project-error" role="alert">{restoreCheckpointError}</p>}
    </section>}
    {inactiveRestoreCheckpoints === null && restoreCheckpointError && <p className="project-error" role="alert">{restoreCheckpointError}</p>}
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
        <p>{t.projectBackupPreflightFailed}</p>
        <details><summary>{t.projectBackupRestoreTechnicalDetails}</summary><p>{backupPreflight.error}</p></details>
      </div>}
      {requestedRestoreCheckpoint.current && <p className="memory-unverified-note" role="status">
        {t.projectRestoreCheckpointSelected.replace('{name}', requestedRestoreCheckpoint.current.projectName)}
      </p>}
      {requestedRestoreCheckpoint.current && backupPreflight?.phase === 'ready'
        && backupPreflight.result.sourceChainHash !== requestedRestoreCheckpoint.current.sourceChainHash
        && <p className="project-error" role="alert">{t.projectRestoreCheckpointMismatch}</p>}
      {busy === 'backup-import' && backupRestoreProgress && <div className="project-backup-progress">
        {backupRestoreProgress.recordsProcessed >= backupRestoreProgress.totalRecords
          ? <span role="status">{t.projectBackupRestoreFinalizing}</span>
          : <span role="status">{t.projectBackupRestoreProgress
            .replace('{processed}', new Intl.NumberFormat(lang).format(backupRestoreProgress.recordsProcessed))
            .replace('{total}', new Intl.NumberFormat(lang).format(backupRestoreProgress.totalRecords))}</span>}
        <progress aria-label={t.projectBackupRestoring} max={backupRestoreProgress.totalRecords}
          value={backupRestoreProgress.recordsProcessed >= backupRestoreProgress.totalRecords
            ? Math.max(0, backupRestoreProgress.totalRecords - 1) : backupRestoreProgress.recordsProcessed} />
        <button className="button secondary small" disabled={!backupRestoreController.current || backupRestoreController.current.signal.aborted}
          onClick={() => backupRestoreController.current?.abort()}>{t.projectBackupRestorePause}</button>
      </div>}
      {backupRestorePaused && <p className="project-backup-restore-paused" role="status">{t.projectBackupRestorePaused}</p>}
      <div className="project-backup-restore-actions">
        {backupPreflight?.phase === 'failed' && <button className="button secondary small" disabled={!!busy} onClick={() => startBackupPreflight(backupFile)}>{t.projectBackupPreflightRetry}</button>}
        <button className="button primary small" disabled={!!busy || backupPreflight?.phase !== 'ready'
          || !!requestedRestoreCheckpoint.current && backupPreflight.result.sourceChainHash !== requestedRestoreCheckpoint.current.sourceChainHash}
          onClick={restoreBackup}><Upload size={14} />{busy === 'backup-import' ? t.projectBackupRestoring : backupRestorePaused ? t.projectBackupRestoreResume : t.projectBackupRestoreConfirm}</button>
        <button className="button secondary small" disabled={!!busy} onClick={clearBackupSelection}>{t.cancel}</button>
      </div>
    </section>}
    <section className="project-diagnostics" aria-label={t.projectDiagnosticTitle} aria-busy={diagnosticsBusy}>
      <div className="project-diagnostics-heading"><div><h3 ref={diagnosticHeading} tabIndex={-1}><Stethoscope size={15} />{t.projectDiagnosticTitle}</h3><p>{t.projectDiagnosticIntro}</p></div>
        <button className="button secondary small" disabled={diagnosticsBusy || !!busy} onClick={() => void runDiagnostics()}>{diagnosticsBusy ? t.projectDiagnosticRunning : t.projectDiagnosticRun}</button>
      </div>
      {diagnosticReport && <div className="project-diagnostics-result" aria-live="polite">
        <p>{t.projectDiagnosticProjectCounts.replace('{active}', String(diagnosticReport.activeProjectCount ?? '—')).replace('{archived}', String(diagnosticReport.archivedProjectCount ?? '—'))}</p>
        <ul>
          {([
            ['indexedDb', t.projectDiagnosticIndexedDb], ['webCrypto', t.projectDiagnosticCrypto],
            ['secureContext', t.projectDiagnosticSecureContext], ['sharedFileAccess', t.projectDiagnosticSharedFiles],
            ['inboxFileAccess', t.projectDiagnosticInboxFiles], ['storageEstimate', t.projectDiagnosticBrowserStorage],
          ] as const).map(([id, label]) => <li key={id}><span>{label}</span><strong data-status={diagnosticReport.checks[id]}>{diagnosticStatusText(diagnosticReport.checks[id])}</strong></li>)}
        </ul>
        <p>{t.projectDiagnosticStorageValues.replace('{usage}', formatBytes(diagnosticReport.originStorageEstimate.usageBytes)).replace('{quota}', formatBytes(diagnosticReport.originStorageEstimate.quotaBytes))}</p>
        <p>{t.projectDiagnosticPersistence.replace('{status}', diagnosticReport.originStorageEstimate.persistent === null
          ? t.projectDiagnosticUnknown : diagnosticStatusText(diagnosticReport.originStorageEstimate.persistent ? 'available' : 'unavailable'))}</p>
        <p>{t.projectDiagnosticGeneratedAt.replace('{time}', dateFormatter.format(new Date(diagnosticReport.generatedAt)))}</p>
        <p>{t.projectDiagnosticPrivacy}</p>
        <section className="project-support-events" aria-labelledby="project-support-events-heading">
          <h4 id="project-support-events-heading">{t.projectSupportRuntimeEvents}</h4>
          <p>{t.projectSupportRuntimeEventsHint}</p>
          {runtimeEvents.length > 0
            ? <ol>{runtimeEvents.map((event, index) => <li key={`${event.occurredAt}-${event.code}-${index}`}>
              <time dateTime={event.occurredAt}>{new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(event.occurredAt))}</time>
              <code>{event.code}</code>
            </li>)}</ol>
            : <p>{t.projectSupportNoRuntimeEvents}</p>}
        </section>
        <p>{t.projectSupportReportHint}</p>
        <label className="project-support-field"><span>{t.projectSupportIssueSummary}</span><textarea maxLength={2000} rows={2} value={supportIssueSummary} onChange={event => setSupportIssueSummary(event.target.value)} /></label>
        <label className="project-support-field"><span>{t.projectSupportReproductionSteps}</span><textarea maxLength={5000} rows={4} value={supportReproductionSteps} onChange={event => setSupportReproductionSteps(event.target.value)} /></label>
        <p>{t.projectSupportReportPrivacy}</p>
        <button className="button secondary small" disabled={!supportIssueSummary.trim() || !supportReproductionSteps.trim()} onClick={downloadDiagnosticReport}><ArrowDownToLine size={14} />{t.projectDiagnosticDownload}</button>
      </div>}
    </section>
    {firstProjectSetup ? <section className="project-first-setup" aria-labelledby="project-first-setup-title">
      <h3 id="project-first-setup-title">{t.projectSetupTitle}</h3>
      <p>{t.projectSetupHint}</p>
      <div className="project-fields project-first-setup-fields">
        <label><span>{t.projectName}</span><input autoFocus={firstProjectSetup} value={newName} maxLength={100} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && newName.trim()) create(); }} /></label>
        <label><span>{t.projectStatus}</span><textarea value={newSummary} maxLength={10_000} rows={2} onChange={event => setNewSummary(event.target.value)} /></label>
        <label><span>{t.projectImportantNotes}</span><textarea value={newImportantNotes} maxLength={20_000} rows={3} onChange={event => setNewImportantNotes(event.target.value)} /></label>
      </div>
      <button className="button primary small" disabled={!!busy || !newName.trim()} onClick={create}><FolderPlus size={14} />{t.projectCreate}</button>
    </section> : !projectsLoading && <div className="project-create-row"><label><span>{t.projectName}</span><input value={newName} maxLength={100} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && newName.trim()) create(); }} /></label><button className="button primary small" disabled={!!busy || !newName.trim()} onClick={create}><FolderPlus size={14} />{t.projectCreate}</button></div>}
    <div className={projectGridClass}>
      <section className="project-list" aria-label={t.projects} aria-busy={projectsLoading}>
        {projectsLoading && <p className="project-empty">{t.projectLoading}</p>}
        {projects.map(project => <button key={project.id} data-project-id={project.id} className={`project-list-item ${selectedProjectId === project.id ? 'active' : ''}`} aria-pressed={selectedProjectId === project.id} onClick={() => setSelectedProjectId(project.id)}><strong>{project.name}</strong><small>{formatDate(project.updatedAt)}</small></button>)}
        {!!archivedProjects.length && <section className="project-archived-list" aria-label={t.projectArchivedList}>
          <div className="project-archived-heading"><h3>{t.projectArchivedList}</h3><small>{t.projectArchiveNote}</small></div>
          {archivedProjects.map(project => <article className="project-archived-item" key={project.id} data-project-id={project.id}>
            <div><strong>{project.name}</strong><small>{t.projectArchivedOn} {formatDate(project.archivedAt!)}</small></div>
            <button className="text-button" disabled={!!busy} onClick={() => restoreArchiveItem(project.id)}>{t.projectArchiveRestore}</button>
          </article>)}
        </section>}
      </section>
      {selectedProject && <section className="project-detail">
        <div className="project-detail-heading"><div><h3>{selectedProject.name}</h3><small>{t.projectUpdated} · {formatDate(selectedProject.updatedAt)}</small></div><button className="icon-button muted" aria-label={t.projectBackupExport} title={t.projectBackupExport} disabled={!!busy} onClick={downloadBackup}><ArrowDownToLine size={16} /></button><button className="icon-button muted" aria-label={t.projectArchive} title={t.projectArchive} disabled={!!busy} onClick={archiveSelectedProject}><Archive size={16} /></button><button className="icon-button muted" aria-label={t.projectDelete} title={t.projectDelete} disabled={!!busy} onClick={removeSelectedProject}><Trash2 size={16} /></button></div>
        <div className="project-shared-state" aria-label={t.projectSharedConnect}>
          <div><strong><Link2 size={13} />{t.projectSharedConnect}</strong><small>{sharedStatus.connected
            ? sharedStatus.state === 'current' ? t.projectSharedCurrent : sharedStatus.state === 'out-of-date' ? t.projectSharedOutOfDate : sharedStatus.state === 'permission-required' ? t.projectSharedPermission : t.projectSharedFailed
            : sharedFileAvailable ? t.projectSharedHint : t.projectSharedUnsupported}</small>{sharedStatus.filename && <small>{sharedStatus.filename}</small>}</div>
          {sharedStatus.connected
            ? <><button className="button secondary small" disabled={!!busy || sharedStatus.state === 'current'} onClick={reconnectSharedFile}><RefreshCw size={13} />{t.projectSharedReconnect}</button><button className="icon-button muted" aria-label={t.projectSharedDisconnect} title={t.projectSharedDisconnect} disabled={!!busy} onClick={disconnectSharedFile}><Unlink size={14} /></button></>
            : <button className="button secondary small" disabled={!!busy || !sharedFileAvailable} onClick={connectSharedFile}><Link2 size={13} />{t.projectSharedConnect}</button>}
        </div>
        <div className="project-shared-state project-update-inbox" aria-label={t.projectUpdateInbox} aria-busy={busy === 'inbox-file-import' || busy === 'inbox-file-preview'}
          onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
          onDrop={event => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            if (busy) return;
            if (event.dataTransfer.files.length !== 1) {
              setCandidateInboxPreview(null);
              setError(t.projectUpdateDropSingleFile);
              return;
            }
            previewCandidateInboxFile(event.dataTransfer.files.item(0));
          }}>
          <div><strong><Inbox size={13} />{t.projectUpdateInbox}</strong><small>{sharedStatus.inboxConnected
            ? `${sharedStatus.inboxFilename ?? ''} · ${sharedStatus.inboxPermissionRequired ? t.projectUpdateInboxPermission : `${selectedProjectProposals.filter(proposal => proposal.status === 'pending').length} ${t.projectUpdatePending}`}`
            : t.projectUpdateInboxHint}</small></div>
          {sharedStatus.inboxConnected && <button className="button secondary small" disabled={!!busy} onClick={sharedStatus.inboxPermissionRequired ? reconnectUpdateInbox : checkUpdateInbox}>
            <RefreshCw size={13} />{sharedStatus.inboxPermissionRequired ? t.projectUpdateInboxReconnect : t.projectUpdateCheck}
          </button>}
          <button className="button secondary small" disabled={!!busy || !sharedStatus.connected || !sharedFileAvailable || !inboxFileAvailable} onClick={connectUpdateInbox}><Inbox size={13} />{t.projectUpdateConnect}</button>
          <input ref={candidateInboxInput} className="file-input" type="file" accept=".jsonl,application/x-ndjson" aria-label={t.projectUpdateImportFileInput} disabled={!!busy} onChange={event => { previewCandidateInboxFile(event.target.files?.[0] ?? null); event.target.value = ''; }} />
          <button className="button secondary small" disabled={!!busy || !selectedProject} onClick={() => candidateInboxInput.current?.click()}><Upload size={13} />{t.projectUpdateImportFile}</button>
          <button type="button" className="button secondary small" aria-expanded={candidateInboxPasteOpen}
            aria-controls="project-update-paste-input" disabled={!!busy || !selectedProject}
            onClick={() => { setCandidateInboxPasteOpen(value => !value); setCandidateInboxPreview(null); }}>
            <FileJson size={13} />{t.projectUpdatePaste}
          </button>
          {candidateInboxPasteOpen && <div className="project-update-inbox-preview">
            <label htmlFor="project-update-paste-input">{t.projectUpdatePasteInput}</label>
            <textarea id="project-update-paste-input" rows={5} maxLength={MAX_PASTED_CANDIDATE_BYTES}
              value={candidateInboxPasteText} disabled={!!busy} onChange={event => setCandidateInboxPasteText(event.target.value)} />
            <small>{t.projectUpdatePasteHint}</small>
            <button type="button" className="button secondary small" disabled={!!busy || !selectedProject}
              onClick={previewPastedCandidateInbox}>{t.projectUpdatePastePreview}</button>
          </div>}
          <small className="project-update-drop-hint">{t.projectUpdateDropHint}</small>
          {candidateInboxPreview?.projectId === selectedProject.id && <div className="project-update-list project-update-inbox-preview">
            <h4>{t.projectUpdatePreviewTitle}</h4>
            <small>{candidateInboxPreview.fileName}</small>
            <p role="status">{t.projectUpdatePreviewSummary
              .replace('{records}', new Intl.NumberFormat(lang).format(candidateInboxPreview.records))
              .replace('{updates}', new Intl.NumberFormat(lang).format(candidateInboxPreview.updates))
              .replace('{claims}', new Intl.NumberFormat(lang).format(candidateInboxPreview.taskClaims))
              .replace('{unsupported}', new Intl.NumberFormat(lang).format(candidateInboxPreview.unsupported))}</p>
            <p>{t.projectUpdatePreviewNote}</p>
            <button className="button secondary small" disabled={!!busy || candidateInboxPreview.unsupported > 0
              || candidateInboxPreview.updates + candidateInboxPreview.taskClaims === 0} onClick={importPreviewedCandidateFile}>{t.projectUpdateImportPreview}</button>
            <button className="text-button" disabled={!!busy} onClick={() => setCandidateInboxPreview(null)}>{t.cancel}</button>
          </div>}
        </div>
        <McpSetupGuide projectId={selectedProject.id} reloadKey={projectReload} t={t} lang={lang}
          onOpenCredentialManager={() => setCredentialManagerOpenRequest({ projectId: selectedProject.id,
            requestId: ++credentialManagerOpenRequestId.current })} />
        <McpClientManager key={'mcp-manager-' + selectedProject.id} projectId={selectedProject.id} t={t} lang={lang}
          openRequest={credentialManagerOpenRequest} onOpenRequestHandled={() => setCredentialManagerOpenRequest(null)} />
        {!!selectedProjectTaskClaims.length && <section className="project-update-list" aria-label={t.projectTaskCoordination}>
          <h4>{t.projectTaskCoordination}</h4>
          <p className="mcp-setup-note">{t.projectTaskClaimTrustNotice}</p>
          {selectedProjectTaskClaims.map((claim, index) => {
            const taskResult = projectTaskResultForClaim(selectedProjectProposals, claim);
            const taskResultSummary = projectTaskResultSummary(taskResult, claim, t);
            return <article className="project-update-item" key={claim.claimId + '-' + claim.action + '-' + claim.claimedAt + '-' + index}
              data-project-task-claim-id={claim.claimId}>
            <div><strong>{claim.taskTopic ?? claim.taskId}</strong><p>{claim.taskStatement ?? claim.taskId}</p>
              <small>{claim.state === 'active' ? t.projectTaskClaimActive
                : claim.state === 'released' ? t.projectTaskClaimReleased
                : claim.state === 'expired' ? t.projectTaskClaimExpired
                : claim.state === 'superseded' ? t.projectTaskClaimSuperseded : t.projectTaskClaimTaskIneligible}
                {' · '}{t.projectUpdateClientClaim} · {claim.client} · {formatDate(claim.claimedAt)}
                {claim.expiresAt ? ` · ${t.projectTaskClaimExpires} ${formatDate(claim.expiresAt)}` : ''}</small>
              {taskResultSummary && <small>{taskResultSummary}</small>}
              {taskResult && <button type="button" className="text-button" onClick={() => focusProjectUpdateProposal(taskResult.id)}>{t.projectTaskClaimOpenResult}</button>}
              {claim.releaseSource === 'project-user' && <small>{t.projectTaskClaimReleasedByUser}</small>}
              <button type="button" className="text-button" onClick={() => openMemoryFact(claim.taskId)}>{t.projectTaskClaimOpenTask}</button>
              <button type="button" className="text-button" disabled={taskClaimCopyBusy}
                onClick={() => void copyTaskClaimHandoff(claim)}>
                <Clipboard size={12} />{t.projectTaskClaimCopyHandoff}
              </button>
              <button type="button" className="text-button" disabled={taskClaimCopyBusy}
                onClick={() => void downloadTaskClaimHandoff(claim)}>
                <ArrowDownToLine size={12} />{t.projectTaskClaimDownloadHandoff}
              </button>
              {claim.state !== 'superseded' && taskClaimHandoffFallback?.projectId === selectedProject.id && taskClaimHandoffFallback.claimId === claim.claimId
                && <><p className="mcp-setup-note" role="alert">{t.projectTaskClaimCopyFallback}</p>
                  <textarea ref={taskClaimHandoffFallbackOutput} className="memory-context-output"
                    aria-label={t.projectTaskClaimCopyHandoff} readOnly value={taskClaimHandoffFallback.contents} />
                </>}
              {(claim.state === 'active' || claim.state === 'task-ineligible') && <button type="button" className="text-button" disabled={!!busy}
                onClick={() => releaseTaskClaim(claim)}>{t.projectTaskClaimRelease}</button>}
            </div>
          </article>;
          })}
        </section>}
        {selectedProjectProposals.some(proposal => proposal.status === 'pending' || proposal.status === 'reviewing') && <section className="project-update-list" aria-label={t.projectUpdateInbox}>
          <h4>{t.projectUpdateReview}</h4>
          {selectedProjectProposals.filter(proposal => proposal.status === 'pending' || proposal.status === 'reviewing').map(proposal => <article className="project-update-item" key={proposal.id} data-project-update-proposal-id={proposal.id} tabIndex={-1}>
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
                {proposal.category === 'task' && proposal.taskState && <small>{t.memoryTaskProgress} · {projectUpdateTaskStateLabel(proposal.taskState, t)}</small>}
                {projectUpdateTaskStateComparison(proposal, selectedProjectTaskClaims, t) && <small>{projectUpdateTaskStateComparison(proposal, selectedProjectTaskClaims, t)}</small>}
                {projectUpdateTaskRevisionNotice(proposal, selectedProjectTaskClaims, t) && <small role="note">{projectUpdateTaskRevisionNotice(proposal, selectedProjectTaskClaims, t)}</small>}
                {projectUpdateTaskLeaseNotice(proposal, selectedProjectTaskClaims, t) && <small role="note">{projectUpdateTaskLeaseNotice(proposal, selectedProjectTaskClaims, t)}</small>}
                {proposal.sourceProjectId && proposal.sourceProjectId !== selectedProject.id && <small>{t.projectUpdateSourceProjectClaim} · {proposal.sourceProjectId}</small>}
                {proposal.taskId && proposal.claimId && <><small>{t.projectTaskClaimLink} · {proposal.taskId} · {proposal.claimId}</small><button type="button" className="text-button" onClick={() => openMemoryFact(proposal.taskId!)}>{t.projectTaskClaimOpenTask}</button></>}
                <p>{proposal.statement}</p>
                {proposal.sessionId && typeof proposal.sessionVersion === 'number' && Number.isSafeInteger(proposal.sessionVersion) && proposal.sessionVersion >= 1 && <><small>{t.memorySession}: {sessions.find(session => session.id === proposal.sessionId)?.title ?? proposal.sessionId} · {t.projectVersion} {proposal.sessionVersion} · {proposal.messageId}</small><button type="button" className="text-button" disabled={!!busy} onClick={() => openSavedSession(proposal.sessionId!, proposal.sessionVersion, proposal.evidenceQuote)}>{t.projectUpdateOpenSourceSession}</button></>}
                <small>{proposal.evidenceReference || t.projectUpdateNoEvidence}</small>
                {proposal.evidenceQuote && <blockquote>{proposal.evidenceQuote}</blockquote>}
                <button type="button" className="text-button" disabled={!!busy} onClick={() => recheckProposalEvidence(proposal)}>{t.projectUpdateRecheckEvidence}</button>
                {proposalEvidenceCheck?.projectId === selectedProject.id && proposalEvidenceCheck.proposalId === proposal.id
                  && <small role="status">{proposalEvidenceCheck.bindingStatus === 'source_matched' ? t.projectUpdateEvidenceMatched
                    : proposalEvidenceCheck.bindingStatus === 'invalid' ? t.projectUpdateEvidenceInvalid : t.projectUpdateEvidenceUnverified}
                    {projectUpdateEvidenceIssueLabel(proposalEvidenceCheck.bindingIssue, t) && ` · ${projectUpdateEvidenceIssueLabel(proposalEvidenceCheck.bindingIssue, t)}`}</small>}
              </>}
            </div>
            <div>
              {proposal.status === 'reviewing' ? <small role="status">{t.projectUpdateReviewStarted}</small> : confirmProposalAcceptanceId === proposal.id ? <div className="project-update-accept-confirmation">
                <label><span>{t.memoryDecisionNote}</span><textarea rows={2} maxLength={500} value={proposalAcceptanceReason}
                  onChange={event => setProposalAcceptanceReason(event.target.value)} /></label>
                <button className="text-button" disabled={!!busy || !projectUpdateTaskResultCanAccept(proposal, selectedProjectTaskClaims)} onClick={() => reviewProposal(proposal, 'accepted')}><Check size={12} />{t.projectUpdateAccept}</button>
                <button className="text-button" disabled={!!busy} onClick={() => { setConfirmProposalAcceptanceId(''); setProposalAcceptanceReason(''); }}>{t.cancel}</button>
              </div> : confirmProposalRejectionId === proposal.id ? <div className="project-update-reject-confirmation">
                <label><span>{t.memoryDecisionNote}</span><textarea rows={2} maxLength={500} value={proposalRejectionReason}
                  onChange={event => setProposalRejectionReason(event.target.value)} /></label>
                <button className="text-button danger-text" disabled={!!busy} onClick={() => reviewProposal(proposal, 'rejected')}><X size={12} />{t.projectUpdateReject}</button>
                <button className="text-button" disabled={!!busy} onClick={() => { setConfirmProposalRejectionId(''); setProposalRejectionReason(''); }}>{t.cancel}</button>
              </div> : <>
                <button className="text-button" disabled={!!busy || !projectUpdateTaskResultCanAccept(proposal, selectedProjectTaskClaims)} onClick={() => reviewProposal(proposal, 'accepted')}><Check size={12} />{t.projectUpdateAccept}</button>
                <button className="text-button" disabled={!!busy} onClick={() => beginProposalEdit(proposal)}>{t.projectUpdateEdit}</button>
                <button className="text-button danger-text" disabled={!!busy} onClick={() => reviewProposal(proposal, 'rejected')}><X size={12} />{t.projectUpdateReject}</button>
              </>}
            </div>
          </article>)}
        </section>}
        {selectedProjectProposals.some(proposal => proposal.status !== 'pending' && proposal.status !== 'reviewing') && <section className="project-update-list" aria-label={t.projectUpdateHistory}>
          <h4>{t.projectUpdateHistory}</h4>
          {selectedProjectProposals.filter(proposal => proposal.status !== 'pending' && proposal.status !== 'reviewing').map(proposal => <article className="project-update-item" key={proposal.id} data-project-update-proposal-id={proposal.id} tabIndex={-1}>
            <div><strong>{proposal.topic} · {proposal.status}</strong><small>{t.projectUpdateClientClaim} · {proposal.client} · {formatDate(proposal.createdAt)}</small>
              {proposal.category === 'task' && proposal.taskState && <small>{t.memoryTaskProgress} · {projectUpdateTaskStateLabel(proposal.taskState, t)}</small>}
              {projectUpdateTaskStateComparison(proposal, selectedProjectTaskClaims, t) && <small>{projectUpdateTaskStateComparison(proposal, selectedProjectTaskClaims, t)}</small>}
              {projectUpdateTaskRevisionNotice(proposal, selectedProjectTaskClaims, t) && <small role="note">{projectUpdateTaskRevisionNotice(proposal, selectedProjectTaskClaims, t)}</small>}
              {proposal.sourceProjectId && proposal.sourceProjectId !== selectedProject.id && <small>{t.projectUpdateSourceProjectClaim} · {proposal.sourceProjectId}</small>}
              {proposal.taskId && proposal.claimId && <><small>{t.projectTaskClaimLink} · {proposal.taskId} · {proposal.claimId}</small><button type="button" className="text-button" onClick={() => openMemoryFact(proposal.taskId!)}>{t.projectTaskClaimOpenTask}</button></>}
              {proposal.sessionId && typeof proposal.sessionVersion === 'number' && Number.isSafeInteger(proposal.sessionVersion) && proposal.sessionVersion >= 1 && <><small>{t.memorySession}: {sessions.find(session => session.id === proposal.sessionId)?.title ?? proposal.sessionId} · {t.projectVersion} {proposal.sessionVersion} · {proposal.messageId}</small><button type="button" className="text-button" disabled={!!busy} onClick={() => openSavedSession(proposal.sessionId!, proposal.sessionVersion, proposal.evidenceQuote)}>{t.projectUpdateOpenSourceSession}</button></>}
              <details className="project-update-citation"><summary>{t.projectUpdateCitationEvidence}</summary>
                <small>{proposal.evidenceReference || t.projectUpdateNoEvidence}</small>
                {proposal.evidenceQuote ? <blockquote>{proposal.evidenceQuote}</blockquote> : <small>{t.projectUpdateNoEvidence}</small>}
              </details>
              <button type="button" className="text-button" disabled={!!busy} onClick={() => recheckProposalEvidence(proposal)}>{t.projectUpdateRecheckEvidence}</button>
              {proposalEvidenceCheck?.projectId === selectedProject.id && proposalEvidenceCheck.proposalId === proposal.id
                && <small role="status">{proposalEvidenceCheck.bindingStatus === 'source_matched' ? t.projectUpdateEvidenceMatched
                  : proposalEvidenceCheck.bindingStatus === 'invalid' ? t.projectUpdateEvidenceInvalid : t.projectUpdateEvidenceUnverified}
                  {projectUpdateEvidenceIssueLabel(proposalEvidenceCheck.bindingIssue, t) && ` · ${projectUpdateEvidenceIssueLabel(proposalEvidenceCheck.bindingIssue, t)}`}</small>}
              {proposal.acceptedFactId && (proposal.status === 'accepted' || proposal.status === 'revoked') && <><small>{t.projectUpdateAcceptedFactLink} · {proposal.acceptedFactId}</small><button type="button" className="text-button" onClick={() => openMemoryFact(proposal.acceptedFactId!)}>{t.projectUpdateOpenAcceptedFact}</button></>}
              <p>{proposal.statement}</p>
              {proposal.reviewNote && <small>{t.memoryDecisionNote}: {proposal.reviewNote} · {proposalDecisionNoteTrust(proposal)}</small>}
              <ol className="project-update-audit">{proposal.auditHistory.map((entry, index) => <li key={`${proposal.id}-${index}`}><small>{entry.action === 'submitted' ? t.projectUpdateSubmitted : entry.action === 'review-started' ? t.projectUpdateReviewStarted : entry.action === 'edited' ? t.projectUpdateEdited : entry.action === 'accepted' ? t.projectUpdateAccept : entry.action === 'rejected' ? t.projectUpdateReject : entry.action === 'revoked' ? t.projectUpdateRevocation : t.projectUpdateReopened} · {entry.actor === 'user' ? t.projectUpdateActorUser : `${t.projectUpdateActorClient}: ${entry.clientClaim ?? proposal.client}`} · {formatDate(entry.changedAt)}</small><p>{entry.snapshot.topic}: {entry.snapshot.statement}</p></li>)}</ol>
            </div>{proposal.status === 'accepted' && (projectUpdateCanRevoke(proposal)
              ? <button className="text-button danger-text" disabled={!!busy} onClick={() => revokeProposal(proposal)}>{t.projectUpdateRevoke}</button>
              : projectUpdateIsLinkedTaskResult(proposal) && <small role="note">{t.projectUpdateTaskRevokeGuard}</small>)}
          </article>)}
        </section>}
        {confirmDelete && <div className="project-confirm"><span>{t.projectDeleteConfirm}<small>{t.memoryTrustAnchorRetainedOnDelete}</small><small>{t.mcpSetupPreferencesRemovedOnDelete}</small></span><button className="button danger small" disabled={!!busy} onClick={removeSelectedProject}>{t.projectDelete}</button><button className="button secondary small" onClick={() => setConfirmDelete(false)}>{t.cancel}</button></div>}
        <div className="project-fields"><label><span>{t.projectName}</span><input value={projectName} maxLength={100} onChange={event => setProjectName(event.target.value)} /></label><label><span>{t.projectStatus}</span><textarea value={summary} maxLength={10000} rows={2} onChange={event => setSummary(event.target.value)} /></label><label><span>{t.projectImportantNotes}</span><textarea value={importantNotes} maxLength={20000} rows={3} onChange={event => setImportantNotes(event.target.value)} /></label><button className="button secondary small" disabled={!!busy} onClick={saveDetails}>{t.projectSaveDetails}</button></div>
        <ProjectMemoryPanel key={selectedProject.id} project={selectedProject} reloadKey={projectReload} sessions={sessions} taskClaims={selectedProjectTaskClaims} taskResults={selectedProjectProposals} t={t} lang={lang} notify={notify} onChanged={() => refreshProjectMetadata(selectedProject.id)} focusRequest={selectedProjectFocusRequest} onFocusHandled={() => setFocusedProjectMemory(current => current?.projectId === selectedProject.id ? null : current)} />
        <div className="project-sessions-heading"><h3>{t.projectSessions} <span>{sessionTotal}</span></h3><label className="project-search"><Search size={14} /><input type="search" maxLength={1000} value={query} aria-label={t.projectSearch} placeholder={t.projectSearch} onChange={event => setQuery(event.target.value)} /></label></div>
        {activeSession && <button className="button primary small project-save-session" disabled={!!busy} onClick={saveSession}><Archive size={14} />{t.projectSaveSession}<span>{activeSession.title}</span></button>}
        {!sessions.length && <div className="project-empty-state">
          <p className="project-empty">{query ? t.projectNoMatches : t.projectNoSessions}</p>
          {!query && !activeSession && <><p className="project-empty-next-step">{t.projectNoSessionsNextStep}</p><button className="text-button" onClick={close}>{t.projectReturnToWorkbench}</button></>}
        </div>}
        <div className="project-session-list">{sessions.map(session => <article key={session.id} className="project-session-item"><div className="project-session-copy"><strong>{session.title || session.sourceName}</strong><small>{session.platform} · {session.messageCount.toLocaleString()} · {t.projectVersion} {session.currentVersion} · {formatDate(session.updatedAt)}</small>{session.matchedText && <small>{t.projectTextMatch}</small>}</div><button className="button secondary small" disabled={!!busy} onClick={() => openSavedSession(session.id)}>{t.projectOpenSession}</button><button className="icon-button muted" aria-label={t.projectHistory} title={t.projectHistory} disabled={!!busy} onClick={() => setHistorySessionId(historySessionId === session.id ? '' : session.id)}><Clock3 size={15} /></button></article>)}</div>
        {sessionTotal > sessions.length && <p className="project-list-limit">{t.projectListLimit.replace('{shown}', String(sessions.length)).replace('{total}', String(sessionTotal))}</p>}
        {historySessionId && <div className="project-history" aria-label={t.projectHistory}><h4>{t.projectHistory}</h4>{history.map(revision => <div className="project-history-item" key={revision.version}><span>{t.projectVersion} {revision.version} · {formatDate(revision.createdAt)}{revision.current ? ` · ${t.projectCurrent}` : ''}</span><button className="text-button" disabled={!!busy} onClick={() => openSavedSession(historySessionId, revision.version)}>{t.projectOpenSession}</button>{!revision.current && <button className="text-button" disabled={!!busy} onClick={() => restoreRevision(historySessionId, revision.version)}>{t.projectRestoreRevision}</button>}</div>)}</div>}
      </section>}
    </div>
    <p className="project-library-footnote"><FileJson size={14} />{t.projectLocalPrivacy}</p>
    <p className="project-library-footnote project-backup-warning"><ShieldCheck size={14} />{t.projectBackupSensitive}</p>
    {busy && <span className="project-busy" role="status"><LoaderCircle size={15} className="spin" />{t.projectWorking}</span>}
  </div>;
}
