import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import type { TranslationKey } from '../i18n';
import type { Lang } from '../i18n';
import McpClientCommandGuide from './McpClientCommandGuide';
import McpConnectionLogPanel from './McpConnectionLogPanel';
import { buildMcpCheckCommand } from './mcp-check-command';
import { isMcpCheckResultCurrent, mcpCheckConfigurationKey, mcpCheckRecoveryField, parseMcpCheckResult, shouldShowMcpCheckResultStale } from './mcp-check-result';
import type { McpCheckResult } from './mcp-check-result';
import { isValidMcpBundlePath } from './mcp-client-command';
import type { McpCommandShell } from './mcp-client-command';

type ClientTarget = 'codex' | 'claude-code' | 'workbuddy' | 'generic';
type CliInstallMode = 'path' | 'bundle';

const RELEASES_URL = 'https://github.com/hajimi1214/ThreadPack/releases';

const configurationLocationKeys: Record<ClientTarget, TranslationKey> = {
  codex: 'mcpSetupLocationCodex',
  'claude-code': 'mcpSetupLocationClaudeCode',
  workbuddy: 'mcpSetupLocationWorkBuddy',
  generic: 'mcpSetupLocationGeneric',
};

const mcpCheckFailureHelpKeys: Record<string, TranslationKey> = {
  FILE_NOT_FOUND: 'mcpCheckFailureFileNotFound', FILE_ACCESS_DENIED: 'mcpCheckFailureFileAccessDenied',
  PROJECT_SCOPE_MISMATCH: 'mcpCheckFailureProjectScope', CLIENT_AUTHENTICATION_FAILED: 'mcpCheckFailureClientAuthentication',
  INVALID_UPDATE_INBOX: 'mcpCheckFailureUpdateInbox', INVALID_PROJECT_BACKUP: 'mcpCheckFailureProjectBackup',
  MISSING_BACKUP_ARGUMENT: 'mcpCheckFailureMissingBackup', CHECK_FAILED: 'mcpCheckFailureGeneric',
};

const boundedContextRequest = JSON.stringify({
  jsonrpc: '2.0', id: 1, method: 'tools/call',
  params: { name: 'threadpack_project_context_bounded', arguments: { maxBytes: 24576 } },
}, null, 2);
const indexFirstPageRequest = JSON.stringify({
  jsonrpc: '2.0', id: 2, method: 'tools/call',
  params: { name: 'threadpack_project_index_page', arguments: { maxBytes: 24576, offset: 0, limit: 100 } },
}, null, 2);

interface Props {
  projectId: string;
  t: Record<TranslationKey, string>;
  lang: Lang;
  autoOpen?: boolean;
  onAutoOpenHandled?: () => void;
}

interface ProjectClientSummary {
  maskedId: string;
  clientHandle: string;
  readProject: boolean;
  candidateUpdates: boolean;
  taskCoordination: boolean;
  createdAt: number;
  updatedAt: number;
  revokedAt: number | null;
}

interface ProjectClientRegistryState {
  projectId: string;
  status: 'loading' | 'ready' | 'error';
  clients: ProjectClientSummary[];
}

interface DesktopManagementHost {
  setManagementLocale?: (locale: Lang) => Promise<unknown>;
  listProjectClients?: (projectId: string) => Promise<unknown>;
  revokeProjectClient?: (projectId: string, clientHandle: string) => Promise<unknown>;
  issueProjectClient?: (projectId: string, clientId: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<unknown>;
  rotateProjectClient?: (projectId: string, clientHandle: string) => Promise<unknown>;
  updateProjectClientPermissions?: (projectId: string, clientHandle: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<unknown>;
  getManagementCapability?: () => Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function projectClientSummaries(value: unknown, projectId: string): ProjectClientSummary[] {
  const rows = Array.isArray(value) ? value
    : isRecord(value) && Array.isArray(value.clients) ? value.clients : null;
  if (!rows || rows.length > 256) throw new Error('Invalid client registry response');

  return rows.flatMap(row => {
    if (!isRecord(row) || row.projectId !== projectId) return [];
    const permissions = row.permissions;
    if (typeof row.maskedId !== 'string' || !/^(?:••••|[a-z0-9][a-z0-9._-]?)••••[a-z0-9._-]{0,2}$/.test(row.maskedId)
      || typeof row.clientHandle !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(row.clientHandle)
      || !isRecord(permissions) || permissions.readProject !== true
      || typeof permissions.candidateUpdates !== 'boolean' || typeof permissions.taskCoordination !== 'boolean'
      || !Number.isSafeInteger(row.createdAt) || !Number.isSafeInteger(row.updatedAt)
      || row.revokedAt !== null && !Number.isSafeInteger(row.revokedAt)) {
      throw new Error('Invalid client registry response');
    }

    return [{
      maskedId: row.maskedId,
      clientHandle: row.clientHandle,
      readProject: true,
      candidateUpdates: permissions.candidateUpdates,
      taskCoordination: permissions.taskCoordination,
      createdAt: row.createdAt as number,
      updatedAt: row.updatedAt as number,
      revokedAt: row.revokedAt as number | null,
    }];
  });
}

function jsonConfiguration(command: string, args: string[]): string {
  return JSON.stringify({ mcpServers: { threadpack: { command, args } } }, null, 2);
}

function tomlString(value: string): string {
  const escapes: Record<string, string> = {
    '\\': '\\\\', '"': '\\"', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r',
  };
  const escaped = value.replace(/[\\"\u0000-\u001f\u007f]/g, character => escapes[character]
    ?? `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `"${escaped}"`;
}

function codexConfiguration(command: string, args: string[]): string {
  return `[mcp_servers.threadpack]\ncommand = ${tomlString(command)}\nargs = [${args.map(tomlString).join(', ')}]`;
}

export default function McpSetupGuide({ projectId, t, lang, autoOpen = false, onAutoOpenHandled }: Props) {
  const [target, setTarget] = useState<ClientTarget>('codex');
  const [installMode, setInstallMode] = useState<CliInstallMode>('path');
  const [command, setCommand] = useState('threadpack');
  const [nodeCommand, setNodeCommand] = useState('node');
  const [bundlePath, setBundlePath] = useState('');
  const [backupPath, setBackupPath] = useState('');
  const backupPathInput = useRef<HTMLInputElement>(null);
  const setupFieldsHeading = useRef<HTMLHeadingElement>(null);
  const [inboxPath, setInboxPath] = useState('');
  const inboxPathInput = useRef<HTMLInputElement>(null);
  const [connectionLogPath, setConnectionLogPath] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientRegistryPath, setClientRegistryPath] = useState('');
  const [clientTokenEnvironment, setClientTokenEnvironment] = useState('THREADPACK_CLIENT_TOKEN');
  const [authenticateClient, setAuthenticateClient] = useState(false);
  const [allowCandidates, setAllowCandidates] = useState(false);
  const [allowTaskCoordination, setAllowTaskCoordination] = useState(false);
  const [checkShell, setCheckShell] = useState<McpCommandShell>('powershell');
  const [copyState, setCopyState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const [checkCopyState, setCheckCopyState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const [checkResultText, setCheckResultText] = useState('');
  const [checkResult, setCheckResult] = useState<McpCheckResult | null>(null);
  const [checkResultKey, setCheckResultKey] = useState<string | null>(null);
  const [checkResultReviewedAt, setCheckResultReviewedAt] = useState<number | null>(null);
  const [checkResultInvalid, setCheckResultInvalid] = useState(false);
  const [checkResultStale, setCheckResultStale] = useState(false);
  const [credentialGuideOpenSignal, setCredentialGuideOpenSignal] = useState(0);
  const [registryState, setRegistryState] = useState<ProjectClientRegistryState | null>(null);
  const [registryAction, setRegistryAction] = useState<{ projectId: string; clientHandle: string; status: 'pending' | 'error' | 'success' } | null>(null);
  const [nativeSecretDeliveryAvailable, setNativeSecretDeliveryAvailable] = useState(false);
  const [managementCapabilityLoaded, setManagementCapabilityLoaded] = useState(false);
  const [managementCapabilityReadFailed, setManagementCapabilityReadFailed] = useState(false);
  const [managementCapabilityRetry, setManagementCapabilityRetry] = useState(0);
  const [managedClientId, setManagedClientId] = useState('');
  const [managedCandidateUpdates, setManagedCandidateUpdates] = useState(false);
  const [managedTaskCoordination, setManagedTaskCoordination] = useState(false);
  const [permissionEdit, setPermissionEdit] = useState<{ projectId: string; clientHandle: string; candidateUpdates: boolean; taskCoordination: boolean } | null>(null);
  const [credentialAction, setCredentialAction] = useState<{ projectId: string; operation: 'issue' | 'rotate' | 'permissions'; status: 'pending' | 'success' | 'unknown' | 'reconciled' | 'error' } | null>(null);
  const registryActionPending = useRef(false);
  const registryRequest = useRef(0);
  const setupDetails = useRef<HTMLDetailsElement>(null);
  const setupSummary = useRef<HTMLElement>(null);
  const configurationOutput = useRef<HTMLTextAreaElement>(null);
  const checkCommandOutput = useRef<HTMLTextAreaElement>(null);
  const checkArgumentsOutput = useRef<HTMLTextAreaElement>(null);
  const didAutoOpen = useRef(false);
  const currentProjectId = useRef(projectId);
  currentProjectId.current = projectId;
  const mounted = useRef(false);
  const copyPending = useRef(false);
  const copyGeneration = useRef(0);
  const resetCopyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkCopyPending = useRef(false);
  const checkCopyGeneration = useRef(0);
  const resetCheckCopyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authenticated = authenticateClient || allowCandidates || allowTaskCoordination;
  const resolvedClientId = clientId.trim() || target;
  const runtimeCommand = installMode === 'bundle' ? nodeCommand.trim() : command.trim();
  const runtimePrefixArgs = useMemo(() => installMode === 'bundle' ? [bundlePath.trim()] : [],
    [bundlePath, installMode]);
  const args = useMemo(() => {
    const result = ['mcp', '--backup', backupPath.trim(), '--project-id', projectId];
    if (inboxPath.trim()) result.push('--inbox', inboxPath.trim());
    if (connectionLogPath.trim()) result.push('--connection-log', connectionLogPath.trim());
    if (authenticated) {
      result.push('--client-id', resolvedClientId, '--client-registry', clientRegistryPath.trim(),
        '--client-token-env', clientTokenEnvironment.trim(), ...(allowCandidates ? ['--allow-candidate-updates'] : []),
        ...(allowTaskCoordination ? ['--allow-task-coordination'] : []));
    } else result.push('--read-only');
    return result;
  }, [allowCandidates, allowTaskCoordination, authenticated, backupPath, clientRegistryPath, clientTokenEnvironment, connectionLogPath, inboxPath, projectId, resolvedClientId]);
  const configuredArgs = useMemo(() => [...runtimePrefixArgs, ...args], [args, runtimePrefixArgs]);
  const checkCommand = useMemo(() => buildMcpCheckCommand(runtimeCommand, args, checkShell, runtimePrefixArgs),
    [args, checkShell, runtimeCommand, runtimePrefixArgs]);
  const configuration = useMemo(() => target === 'codex'
    ? codexConfiguration(runtimeCommand, configuredArgs)
    : jsonConfiguration(runtimeCommand, configuredArgs),
  [configuredArgs, runtimeCommand, target]);
  const authReady = !authenticated || (/^[a-z0-9][a-z0-9._-]{0,63}$/.test(resolvedClientId)
      && !!clientRegistryPath.trim() && /^THREADPACK_[A-Z0-9_]{1,54}$/.test(clientTokenEnvironment.trim()));
  const installReady = installMode === 'bundle'
    ? !!runtimeCommand && isValidMcpBundlePath(bundlePath) && runtimePrefixArgs.length === 1
    : !!runtimeCommand;
  const bundlePathInvalid = installMode === 'bundle' && !!bundlePath.trim() && !isValidMcpBundlePath(bundlePath);
  const ready = installReady && !!backupPath.trim() && authReady;
  const copyContext = JSON.stringify([projectId, ready, configuration]);
  const copyContextRef = useRef(copyContext);
  copyContextRef.current = copyContext;
  const checkCopyContext = JSON.stringify([projectId, ready, checkShell, checkCommand.shellText, checkCommand.argvJson]);
  const checkResultContext = mcpCheckConfigurationKey(projectId, configuration, checkShell);
  const visibleCheckResult = isMcpCheckResultCurrent(checkResultKey, checkResultContext) ? checkResult : null;
  const checkResultReviewedAtText = checkResultReviewedAt === null ? null
    : new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : lang, { dateStyle: 'medium', timeStyle: 'short' }).format(checkResultReviewedAt);
  const previousCheckResultContext = useRef(checkResultContext);
  const previousCheckResultProjectId = useRef(projectId);
  const checkCopyContextRef = useRef(checkCopyContext);
  checkCopyContextRef.current = checkCopyContext;
  const registryHost = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
  const registryAvailable = typeof registryHost?.listProjectClients === 'function';
  const visibleRegistryState = registryState?.projectId === projectId ? registryState : null;
  const visibleRegistryAction = registryAction?.projectId === projectId ? registryAction : null;
  const visiblePermissionEdit = permissionEdit?.projectId === projectId ? permissionEdit : null;
  const permissionEditPending = !!visiblePermissionEdit;
  const registryDateFormatter = useMemo(() => new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : lang,
    { dateStyle: 'medium', timeStyle: 'short' }), [lang]);

  async function syncNativeManagementLocale(host: DesktopManagementHost | undefined) {
    await host?.setManagementLocale?.(lang);
  }

  useEffect(() => {
    let active = true;
    setManagementCapabilityLoaded(false);
    setManagementCapabilityReadFailed(false);
    const host = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
    void Promise.resolve().then(() => host?.getManagementCapability?.()).then(capability => {
      if (active) setNativeSecretDeliveryAvailable(isRecord(capability)
        && capability.nativeSecretDeliveryAvailable === true);
    }).catch(() => {
      if (!active) return;
      setNativeSecretDeliveryAvailable(false);
      setManagementCapabilityReadFailed(true);
    })
      .finally(() => { if (active) setManagementCapabilityLoaded(true); });
    return () => { active = false; };
  }, [managementCapabilityRetry]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      copyPending.current = false;
      ++copyGeneration.current;
      if (resetCopyTimer.current !== null) clearTimeout(resetCopyTimer.current);
      checkCopyPending.current = false;
      ++checkCopyGeneration.current;
      if (resetCheckCopyTimer.current !== null) clearTimeout(resetCheckCopyTimer.current);
    };
  }, []);
  useEffect(() => {
    ++registryRequest.current;
    setRegistryState(null);
    setRegistryAction(null);
    setCredentialAction(null);
    setPermissionEdit(null);
    setCheckResultText('');
    setCheckResult(null);
    setCheckResultKey(null);
    setCheckResultReviewedAt(null);
    setCheckResultInvalid(false);
    setCheckResultStale(false);
    return () => { ++registryRequest.current; };
  }, [projectId]);
  useEffect(() => {
    if (!autoOpen || didAutoOpen.current) return;
    didAutoOpen.current = true;
    if (setupDetails.current) setupDetails.current.open = true;
    setupSummary.current?.focus();
    onAutoOpenHandled?.();
  }, [autoOpen, onAutoOpenHandled]);
  useEffect(() => {
    ++copyGeneration.current;
    copyPending.current = false;
    if (resetCopyTimer.current !== null) clearTimeout(resetCopyTimer.current);
    resetCopyTimer.current = null;
    setCopyState('idle');
  }, [copyContext]);
  useEffect(() => {
    ++checkCopyGeneration.current;
    checkCopyPending.current = false;
    if (resetCheckCopyTimer.current !== null) clearTimeout(resetCheckCopyTimer.current);
    resetCheckCopyTimer.current = null;
    setCheckCopyState('idle');
  }, [checkCopyContext]);
  useEffect(() => {
    if (previousCheckResultContext.current === checkResultContext) return;
    const projectChanged = previousCheckResultProjectId.current !== projectId;
    previousCheckResultProjectId.current = projectId;
    previousCheckResultContext.current = checkResultContext;
    setCheckResultStale(shouldShowMcpCheckResultStale(projectChanged, !!checkResult || !!checkResultText.trim()));
    setCheckResult(null);
    setCheckResultKey(null);
    setCheckResultReviewedAt(null);
    setCheckResultText('');
    setCheckResultInvalid(false);
  }, [checkResultContext]);

  async function selectClientRegistry() {
    const host = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
    if (typeof host?.listProjectClients !== 'function' || registryActionPending.current) return;
    const request = ++registryRequest.current;
    setRegistryState({ projectId, status: 'loading', clients: [] });
    try {
      await syncNativeManagementLocale(host);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      const response = await host.listProjectClients(projectId);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      if (isRecord(response) && response.status === 'cancelled') { setRegistryState(null); return; }
      const clients = projectClientSummaries(response, projectId);
      setRegistryState({ projectId, status: 'ready', clients });
      setRegistryAction(null);
      setCredentialAction(current => current?.projectId === projectId && current.status === 'unknown'
        ? { ...current, status: 'reconciled' }
        : current?.projectId === projectId && current.status === 'error' ? null : current);
    } catch {
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      setRegistryState({ projectId, status: 'error', clients: [] });
    }
  }

  function applyManagedClientResult(result: unknown, expectedStatus: 'issued' | 'rotated' | 'updated', previousClientHandle?: string,
    expectedPermissions?: Pick<ProjectClientSummary, 'candidateUpdates' | 'taskCoordination'>) {
    if (!isRecord(result) || result.status !== expectedStatus || !isRecord(result.client)) throw new Error('Invalid client lifecycle response');
    const [client] = projectClientSummaries({ clients: [result.client] }, projectId);
    if (!client) throw new Error('Invalid client lifecycle summary');
    if (expectedPermissions && (client.candidateUpdates !== expectedPermissions.candidateUpdates
      || client.taskCoordination !== expectedPermissions.taskCoordination)) throw new Error('Invalid client permission response');
    const previous = registryState?.projectId === projectId && registryState.status === 'ready'
      ? registryState.clients.find(row => row.clientHandle === previousClientHandle) : undefined;
    if (expectedStatus === 'updated' && (!previous || previous.maskedId !== client.maskedId)) {
      throw new Error('Invalid client permission target response');
    }
    if (previous && previous.maskedId !== client.maskedId) throw new Error('Invalid client lifecycle target response');
    setRegistryState(current => {
      const currentClients = current?.projectId === projectId && current.status === 'ready' ? current.clients : [];
      // Any registry mutation invalidates every handle from the previous revision.
      const clients = currentClients.map(row => ({ ...row, clientHandle: '' }));
      if (expectedStatus !== 'issued') {
        const previousIndex = currentClients.findIndex(row => row.clientHandle === previousClientHandle);
        if (previousIndex >= 0) clients[previousIndex] = client;
        else clients.push(client);
      } else {
        clients.push(client);
      }
      return { projectId, status: 'ready', clients };
    });
  }

  async function issueManagedClient() {
    const host = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
    if (!nativeSecretDeliveryAvailable || typeof host?.issueProjectClient !== 'function'
      || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(managedClientId) || permissionEditPending
      || registryActionPending.current) return;
    const request = registryRequest.current;
    registryActionPending.current = true;
    setCredentialAction({ projectId, operation: 'issue', status: 'pending' });
    try {
      await syncNativeManagementLocale(host);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      const result: unknown = await host.issueProjectClient(projectId, managedClientId, managedCandidateUpdates, managedTaskCoordination);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      if (isRecord(result) && result.status === 'cancelled') { setCredentialAction(null); return; }
      if (isRecord(result) && result.status === 'OUTCOME_UNKNOWN') {
        setRegistryState(null);
        setCredentialAction({ projectId, operation: 'issue', status: 'unknown' });
        return;
      }
      applyManagedClientResult(result, 'issued');
      setCredentialAction({ projectId, operation: 'issue', status: 'success' });
      setManagedClientId('');
    } catch {
      if (request === registryRequest.current && currentProjectId.current === projectId) {
        setRegistryState(null);
        setCredentialAction({ projectId, operation: 'issue', status: 'error' });
      }
    } finally {
      registryActionPending.current = false;
    }
  }

  async function rotateManagedClient(client: ProjectClientSummary) {
    const host = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
    if (!nativeSecretDeliveryAvailable || typeof host?.rotateProjectClient !== 'function'
      || !/^[A-Za-z0-9_-]{43}$/.test(client.clientHandle)
      || client.revokedAt !== null || permissionEditPending || registryActionPending.current) return;
    const request = registryRequest.current;
    registryActionPending.current = true;
    setCredentialAction({ projectId, operation: 'rotate', status: 'pending' });
    try {
      await syncNativeManagementLocale(host);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      const result: unknown = await host.rotateProjectClient(projectId, client.clientHandle);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      if (isRecord(result) && result.status === 'cancelled'
        && typeof result.clientHandle === 'string' && /^[A-Za-z0-9_-]{43}$/.test(result.clientHandle)) {
        setRegistryState(current => current?.projectId === projectId && current.status === 'ready'
          ? { ...current, clients: current.clients.map(row => row.clientHandle === client.clientHandle
            ? { ...row, clientHandle: result.clientHandle as string }
            : row) }
          : current);
        setCredentialAction(null);
        return;
      }
      if (isRecord(result) && result.status === 'OUTCOME_UNKNOWN') {
        setRegistryState(null);
        setCredentialAction({ projectId, operation: 'rotate', status: 'unknown' });
        return;
      }
      applyManagedClientResult(result, 'rotated', client.clientHandle);
      setCredentialAction({ projectId, operation: 'rotate', status: 'success' });
    } catch {
      if (request === registryRequest.current && currentProjectId.current === projectId) {
        setRegistryState(null);
        setCredentialAction({ projectId, operation: 'rotate', status: 'error' });
      }
    } finally {
      registryActionPending.current = false;
    }
  }

  async function updateManagedClientPermissions(client: ProjectClientSummary) {
    const host = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
    const edit = permissionEdit;
    if (!nativeSecretDeliveryAvailable || typeof host?.updateProjectClientPermissions !== 'function'
      || !edit || edit.projectId !== projectId || edit.clientHandle !== client.clientHandle
      || !/^[A-Za-z0-9_-]{43}$/.test(client.clientHandle) || client.revokedAt !== null || registryActionPending.current) return;
    const request = registryRequest.current;
    registryActionPending.current = true;
    setCredentialAction({ projectId, operation: 'permissions', status: 'pending' });
    try {
      await syncNativeManagementLocale(host);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      const result: unknown = await host.updateProjectClientPermissions(
        projectId, client.clientHandle, edit.candidateUpdates, edit.taskCoordination,
      );
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      if (isRecord(result) && result.status === 'cancelled'
        && typeof result.clientHandle === 'string' && /^[A-Za-z0-9_-]{43}$/.test(result.clientHandle)) {
        setRegistryState(current => current?.projectId === projectId && current.status === 'ready'
          ? { ...current, clients: current.clients.map(row => row.clientHandle === client.clientHandle
            ? { ...row, clientHandle: result.clientHandle as string }
            : row) }
          : current);
        setPermissionEdit({ ...edit, clientHandle: result.clientHandle });
        setCredentialAction(null);
        return;
      }
      if (isRecord(result) && result.status === 'OUTCOME_UNKNOWN') {
        setRegistryState(null);
        setPermissionEdit(null);
        setCredentialAction({ projectId, operation: 'permissions', status: 'unknown' });
        return;
      }
      applyManagedClientResult(result, 'updated', client.clientHandle, {
        candidateUpdates: edit.candidateUpdates,
        taskCoordination: edit.taskCoordination,
      });
      setPermissionEdit(null);
      setCredentialAction({ projectId, operation: 'permissions', status: 'success' });
    } catch {
      if (request === registryRequest.current && currentProjectId.current === projectId) {
        // The one-use handle may have been consumed before a native confirmation or write failed.
        setRegistryState(null);
        setPermissionEdit(null);
        setCredentialAction({ projectId, operation: 'permissions', status: 'error' });
      }
    } finally {
      registryActionPending.current = false;
    }
  }

  function beginPermissionEdit(client: ProjectClientSummary) {
    if (!client.clientHandle || client.revokedAt !== null || permissionEditPending || registryActionPending.current) return;
    setPermissionEdit({ projectId, clientHandle: client.clientHandle,
      candidateUpdates: client.candidateUpdates, taskCoordination: client.taskCoordination });
  }

  async function revokeProjectClient(client: ProjectClientSummary) {
    const host = (window as Window & { threadpackHost?: DesktopManagementHost }).threadpackHost;
    if (typeof host?.revokeProjectClient !== 'function' || !/^[A-Za-z0-9_-]{43}$/.test(client.clientHandle)
      || client.revokedAt !== null || permissionEditPending || registryActionPending.current) return;
    const request = registryRequest.current;
    registryActionPending.current = true;
    setRegistryAction({ projectId, clientHandle: client.clientHandle, status: 'pending' });
    try {
      await syncNativeManagementLocale(host);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      const result: unknown = await host.revokeProjectClient(projectId, client.clientHandle);
      if (request !== registryRequest.current || currentProjectId.current !== projectId) return;
      if (isRecord(result) && result.status === 'cancelled'
        && typeof result.clientHandle === 'string' && /^[A-Za-z0-9_-]{43}$/.test(result.clientHandle)) {
        setRegistryState(current => current?.projectId === projectId && current.status === 'ready'
          ? { ...current, clients: current.clients.map(row => row.clientHandle === client.clientHandle
            ? { ...row, clientHandle: result.clientHandle as string }
            : row) }
          : current);
        setRegistryAction(null);
        return;
      }
      if (!isRecord(result) || result.status !== 'revoked' || result.maskedId !== client.maskedId
        || !Number.isSafeInteger(result.revokedAt)) throw new Error('Invalid client revoke response');
      setRegistryState(current => current?.projectId === projectId && current.status === 'ready'
        ? { ...current, clients: current.clients.map(row => ({
          ...row,
          clientHandle: '',
          ...(row.clientHandle === client.clientHandle ? { revokedAt: result.revokedAt as number } : {}),
        })) }
        : current);
      setRegistryAction({ projectId, clientHandle: client.clientHandle, status: 'success' });
    } catch {
      if (request === registryRequest.current && currentProjectId.current === projectId) {
        setRegistryState(null);
        setRegistryAction({ projectId, clientHandle: client.clientHandle, status: 'error' });
      }
    } finally {
      registryActionPending.current = false;
    }
  }

  function formatRegistryTime(value: number): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? t.mcpRegistryTimeUnavailable : registryDateFormatter.format(date);
  }

  async function copyConfiguration() {
    if (!ready || copyPending.current) return;
    if (resetCopyTimer.current !== null) clearTimeout(resetCopyTimer.current);
    resetCopyTimer.current = null;
    const operation = ++copyGeneration.current;
    const context = copyContext;
    const isCurrent = () => mounted.current && operation === copyGeneration.current && context === copyContextRef.current;
    copyPending.current = true;
    setCopyState('pending');
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(configuration);
      if (!isCurrent()) return;
      setCopyState('success');
      resetCopyTimer.current = setTimeout(() => {
        if (!isCurrent()) return;
        resetCopyTimer.current = null;
        setCopyState('idle');
      }, 1800);
    } catch {
      if (isCurrent()) {
        setCopyState('error');
        configurationOutput.current?.focus();
        configurationOutput.current?.select();
      }
    } finally {
      if (isCurrent()) copyPending.current = false;
    }
  }

  async function copyCheckCommand() {
    if (!ready || checkCopyPending.current) return;
    if (resetCheckCopyTimer.current !== null) clearTimeout(resetCheckCopyTimer.current);
    resetCheckCopyTimer.current = null;
    const operation = ++checkCopyGeneration.current;
    const context = checkCopyContext;
    const isCurrent = () => mounted.current && operation === checkCopyGeneration.current && context === checkCopyContextRef.current;
    checkCopyPending.current = true;
    setCheckCopyState('pending');
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(checkCommand.shellText ?? checkCommand.argvJson);
      if (!isCurrent()) return;
      setCheckCopyState('success');
      resetCheckCopyTimer.current = setTimeout(() => {
        if (!isCurrent()) return;
        resetCheckCopyTimer.current = null;
        setCheckCopyState('idle');
      }, 1800);
    } catch {
      if (isCurrent()) {
        setCheckCopyState('error');
        const output = checkCommand.shellText === null ? checkArgumentsOutput.current : checkCommandOutput.current;
        output?.focus();
        output?.select();
      }
    } finally {
      if (isCurrent()) checkCopyPending.current = false;
    }
  }

  function reviewCheckResult() {
    const result = parseMcpCheckResult(checkResultText);
    if (!result) {
      setCheckResult(null);
      setCheckResultKey(null);
      setCheckResultReviewedAt(null);
      setCheckResultStale(false);
      setCheckResultInvalid(true);
      return;
    }
    setCheckResult(result);
    setCheckResultKey(checkResultContext);
    setCheckResultReviewedAt(Date.now());
    setCheckResultStale(false);
    setCheckResultText('');
    setCheckResultInvalid(false);
  }

  function clearCheckResult() {
    setCheckResult(null);
    setCheckResultKey(null);
    setCheckResultReviewedAt(null);
    setCheckResultStale(false);
    setCheckResultText('');
    setCheckResultInvalid(false);
  }

  return <details className="mcp-setup-guide" ref={setupDetails}>
    <summary ref={setupSummary}>{t.mcpSetupTitle}</summary>
    <div className="mcp-setup-content">
      <p>{t.mcpSetupIntro}</p>
      <section className="mcp-setup-steps" aria-labelledby="mcp-setup-steps-heading">
        <h3 id="mcp-setup-steps-heading">{t.mcpSetupStepsHeading}</h3>
        <ol>
          <li>{t.mcpSetupStepInstall}</li>
          <li>{t.mcpSetupStepPaths}</li>
          <li>{t.mcpSetupStepApply}</li>
          <li>{t.mcpSetupStepCheck}</li>
        </ol>
      </section>
      <div className="mcp-setup-fields">
        <label><span>{t.mcpSetupClient}</span><select value={target} onChange={event => setTarget(event.target.value as ClientTarget)}>
          <option value="codex">Codex · config.toml</option>
          <option value="claude-code">Claude Code · .mcp.json</option>
          <option value="workbuddy">WorkBuddy · mcp.json</option>
          <option value="generic">Generic · mcpServers JSON</option>
        </select></label>
        <p className="mcp-setup-note" role="note">{t.mcpSetupLocationTitle} {t[configurationLocationKeys[target]]}</p>
        {target === 'workbuddy' && <p className="mcp-setup-note" role="note">{t.mcpSetupWorkBuddyPermissionBoundary}</p>}
        <label><span>{t.mcpSetupCommandMode}</span><select value={installMode} onChange={event => setInstallMode(event.target.value as CliInstallMode)}>
          <option value="path">{t.mcpSetupCommandModePath}</option>
          <option value="bundle">{t.mcpSetupCommandModeBundle}</option>
        </select></label>
        {installMode === 'path'
          ? <label><span>{t.mcpSetupCommand}</span><input value={command} onChange={event => setCommand(event.target.value)} autoComplete="off" /></label>
          : <>
            <label><span>{t.mcpSetupNodeCommand}</span><input value={nodeCommand} onChange={event => setNodeCommand(event.target.value)} autoComplete="off" /></label>
            <label><span>{t.mcpSetupBundlePath}</span><input value={bundlePath} onChange={event => setBundlePath(event.target.value)} placeholder={t.mcpSetupBundlePathPlaceholder} autoComplete="off" aria-invalid={bundlePathInvalid} /></label>
            {bundlePathInvalid && <p className="mcp-setup-note" role="alert">{t.mcpSetupBundlePathInvalid}</p>}
            <p className="mcp-setup-note">{t.mcpSetupBundleHint}</p>
          </>}
        <a href={RELEASES_URL} target="_blank" rel="noreferrer">{t.mcpSetupDownloadRelease}</a>
        <label><span>{t.mcpSetupBackup}</span><input value={backupPath} onChange={event => setBackupPath(event.target.value)} placeholder={t.mcpSetupBackupPlaceholder} autoComplete="off" /></label>
        <label><span>{t.mcpSetupInbox}</span><input value={inboxPath} onChange={event => setInboxPath(event.target.value)} placeholder={t.mcpSetupInboxPlaceholder} autoComplete="off" /></label>
        <label><span>{t.mcpSetupConnectionLog}</span><input value={connectionLogPath} onChange={event => setConnectionLogPath(event.target.value)} placeholder={t.mcpSetupConnectionLogPlaceholder} autoComplete="off" /></label>
      </div>
      <p className="mcp-setup-note">{t.mcpSetupPathNote} <code>{projectId}</code></p>
      <section className="mcp-project-client-registry" aria-labelledby="mcp-project-client-registry-title">
        <div className="mcp-project-client-registry-heading">
          <div>
            <h3 id="mcp-project-client-registry-title">{t.mcpRegistryTitle}</h3>
            <p>{t.mcpRegistryDescription}</p>
            <p>{t.mcpRegistryReadOnly}</p>
            {visiblePermissionEdit && <p className="mcp-registry-message" role="status">{t.mcpRegistryPermissionEditPending}</p>}
          </div>
          {registryAvailable && <button className="button secondary small" type="button"
            aria-busy={visibleRegistryState?.status === 'loading' || registryActionPending.current}
            disabled={visibleRegistryState?.status === 'loading' || registryActionPending.current || !!visiblePermissionEdit}
            onClick={() => void selectClientRegistry()}>
            {visibleRegistryState?.status === 'loading' ? t.mcpRegistryLoading
              : visibleRegistryState?.status === 'error' || visibleRegistryAction?.status === 'error'
                || credentialAction?.projectId === projectId && ['unknown', 'error'].includes(credentialAction.status)
                ? t.mcpRegistryReselect : t.mcpRegistrySelect}
          </button>}
        </div>
        {managementCapabilityLoaded && managementCapabilityReadFailed && <div className="mcp-registry-message" role="alert">
          <p>{t.mcpRegistryCredentialDeliveryUnavailable}</p>
          <button className="text-button" type="button" onClick={() => setManagementCapabilityRetry(value => value + 1)}>{t.projectSessionRetry}</button>
        </div>}
        {nativeSecretDeliveryAvailable && visibleRegistryState?.status === 'ready' && <div className="mcp-registry-issue">
          <label><span>{t.mcpRegistryNewClientId}</span><input value={managedClientId} onChange={event => setManagedClientId(event.target.value)} autoComplete="off" maxLength={64} /></label>
          <label><input type="checkbox" checked={managedCandidateUpdates} onChange={event => setManagedCandidateUpdates(event.target.checked)} />{t.mcpRegistryCandidatePermission}</label>
          <label><input type="checkbox" checked={managedTaskCoordination} onChange={event => setManagedTaskCoordination(event.target.checked)} />{t.mcpRegistryTaskPermission}</label>
          <button className="button secondary small" type="button" disabled={permissionEditPending || registryActionPending.current || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(managedClientId)} onClick={() => void issueManagedClient()}>{credentialAction?.status === 'pending' && credentialAction.operation === 'issue' ? t.mcpRegistryIssuing : t.mcpRegistryIssue}</button>
          <p className="mcp-registry-revoke-warning">{t.mcpRegistrySecretDeliveryNotice}</p>
        </div>}
        {managementCapabilityLoaded && !managementCapabilityReadFailed && !nativeSecretDeliveryAvailable && visibleRegistryState?.status === 'ready'
          && <p className="mcp-registry-message" role="status">{t.mcpRegistryCredentialDeliveryUnavailable}</p>}
        {!registryAvailable && <p className="mcp-registry-message" role="status">{t.mcpRegistryUnavailable}</p>}
        {visibleRegistryState?.status === 'loading' && <p className="mcp-registry-message" role="status">{t.mcpRegistryLoading}</p>}
        {visibleRegistryState?.status === 'error' && <p className="mcp-registry-message" role="alert">{t.mcpRegistryFailed}</p>}
        {visibleRegistryState?.status === 'ready' && (visibleRegistryState.clients.length === 0
          ? <p className="mcp-registry-message" role="status">{t.mcpRegistryEmpty}</p>
          : <ul className="mcp-registry-list">{visibleRegistryState.clients.map((client, index) => {
            const editingPermissions = permissionEdit?.projectId === projectId
              && permissionEdit.clientHandle === client.clientHandle ? permissionEdit : null;
            return <li className="mcp-registry-client" key={`${client.maskedId}-${index}`}>
              <div className="mcp-registry-client-heading">
                <strong>{t.mcpRegistryClient}: {client.maskedId}</strong>
                <span className={`mcp-registry-status${client.revokedAt === null ? '' : ' is-revoked'}`}>
                  {client.revokedAt === null ? t.mcpRegistryActive : t.mcpRegistryRevoked}
                </span>
              </div>
              <div className="mcp-registry-permissions" aria-label={t.mcpRegistryPermissions}>
                <span>{t.mcpRegistryReadPermission}: {client.readProject ? t.mcpRegistryAllowed : t.mcpRegistryNotGranted}</span>
                {!editingPermissions && <>
                  <span>{t.mcpRegistryCandidatePermission}: {client.candidateUpdates ? t.mcpRegistryAllowed : t.mcpRegistryNotGranted}</span>
                  <span>{t.mcpRegistryTaskPermission}: {client.taskCoordination ? t.mcpRegistryAllowed : t.mcpRegistryNotGranted}</span>
                </>}
              </div>
              {editingPermissions && <div className="mcp-registry-issue">
                <label><input type="checkbox" checked={editingPermissions.candidateUpdates}
                  disabled={registryActionPending.current}
                  onChange={event => setPermissionEdit(current => current?.projectId === projectId && current.clientHandle === client.clientHandle
                    ? { ...current, candidateUpdates: event.target.checked } : current)} />{t.mcpRegistryCandidatePermission}</label>
                <label><input type="checkbox" checked={editingPermissions.taskCoordination}
                  disabled={registryActionPending.current}
                  onChange={event => setPermissionEdit(current => current?.projectId === projectId && current.clientHandle === client.clientHandle
                    ? { ...current, taskCoordination: event.target.checked } : current)} />{t.mcpRegistryTaskPermission}</label>
                <p className="mcp-registry-revoke-warning">{t.mcpRegistryPermissionConfirmNotice}</p>
                <div className="mcp-registry-client-heading">
                  <button className="button secondary small" type="button" disabled={registryActionPending.current
                    || editingPermissions.candidateUpdates === client.candidateUpdates
                      && editingPermissions.taskCoordination === client.taskCoordination}
                    aria-busy={credentialAction?.operation === 'permissions' && credentialAction.status === 'pending'}
                    onClick={() => void updateManagedClientPermissions(client)}>
                    {credentialAction?.operation === 'permissions' && credentialAction.status === 'pending'
                      ? t.mcpRegistrySavingPermissions : t.mcpRegistrySavePermissions}
                  </button>
                  <button className="button secondary small" type="button" disabled={registryActionPending.current}
                    onClick={() => setPermissionEdit(null)}>{t.cancel}</button>
                </div>
              </div>}
              <dl className="mcp-registry-times">
                <div><dt>{t.mcpRegistryCreated}</dt><dd>{formatRegistryTime(client.createdAt)}</dd></div>
                <div><dt>{t.mcpRegistryUpdated}</dt><dd>{formatRegistryTime(client.updatedAt)}</dd></div>
                {client.revokedAt !== null && <div><dt>{t.mcpRegistryRevokedAt}</dt><dd>{formatRegistryTime(client.revokedAt)}</dd></div>}
              </dl>
              {client.revokedAt === null && client.clientHandle && nativeSecretDeliveryAvailable && typeof registryHost?.rotateProjectClient === 'function' && !editingPermissions && <button
                className="button secondary small mcp-registry-revoke" type="button" disabled={permissionEditPending || registryActionPending.current}
                onClick={() => void rotateManagedClient(client)}>{credentialAction?.status === 'pending' && credentialAction.operation === 'rotate' ? t.mcpRegistryRotating : t.mcpRegistryRotate}</button>}
              {client.revokedAt === null && client.clientHandle && nativeSecretDeliveryAvailable
                && typeof registryHost?.updateProjectClientPermissions === 'function' && !editingPermissions && <button
                className="button secondary small mcp-registry-revoke" type="button" disabled={permissionEditPending || registryActionPending.current}
                onClick={() => beginPermissionEdit(client)}>{t.mcpRegistryEditPermissions}</button>}
              {client.revokedAt === null && client.clientHandle && typeof registryHost?.revokeProjectClient === 'function' && !editingPermissions && <button
                className="button secondary small mcp-registry-revoke" type="button"
                disabled={permissionEditPending || registryActionPending.current || visibleRegistryAction?.status === 'pending'}
                aria-busy={visibleRegistryAction?.clientHandle === client.clientHandle && visibleRegistryAction.status === 'pending'}
                onClick={() => void revokeProjectClient(client)}>
                {visibleRegistryAction?.clientHandle === client.clientHandle && visibleRegistryAction.status === 'pending'
                  ? t.mcpRegistryRevoking : t.mcpRegistryRevokeButton}
              </button>}
            </li>;
          })}</ul>)}
        {registryAvailable && <p className="mcp-registry-revoke-warning">{t.mcpRegistryRevokeWarning}</p>}
        {visibleRegistryAction?.status === 'error' && <p className="mcp-registry-message" role="alert">{t.mcpRegistryRevokeFailed}</p>}
        {visibleRegistryAction?.status === 'success' && <p className="mcp-registry-message" role="status">{t.mcpRegistryRevokeSuccess}</p>}
        {credentialAction?.projectId === projectId && credentialAction.status === 'success' && credentialAction.operation !== 'permissions'
          && <p className="mcp-registry-message" role="status">{t.mcpRegistryCredentialSuccess}</p>}
        {credentialAction?.projectId === projectId && credentialAction.status === 'success' && credentialAction.operation === 'permissions'
          && <p className="mcp-registry-message" role="status">{t.mcpRegistryPermissionsSuccess}</p>}
        {credentialAction?.projectId === projectId && credentialAction.status === 'unknown' && <p className="mcp-registry-message" role="alert">{credentialAction.operation === 'permissions' ? t.mcpRegistryPermissionsUnknown : t.mcpRegistryOutcomeUnknown}</p>}
        {credentialAction?.projectId === projectId && credentialAction.status === 'reconciled' && <p className="mcp-registry-message" role="status">{credentialAction.operation === 'permissions' ? t.mcpRegistryPermissionsReconciled : t.mcpRegistryCredentialReconciled}</p>}
        {credentialAction?.projectId === projectId && credentialAction.status === 'error' && <p className="mcp-registry-message" role="alert">{credentialAction.operation === 'permissions' ? t.mcpRegistryPermissionsFailed : t.mcpRegistryCredentialFailed}</p>}
      </section>
      <fieldset className="mcp-setup-permissions">
        <legend>{t.mcpSetupIdentity}</legend>
        <label><input type="checkbox" checked={authenticateClient} onChange={event => setAuthenticateClient(event.target.checked)} />{t.mcpSetupUseIdentity}</label>
      </fieldset>
      {authenticated && <div className="mcp-setup-fields">
        <label><span>{t.mcpSetupClientId}</span><input value={clientId} onChange={event => setClientId(event.target.value)} placeholder={target} autoComplete="off" /></label>
        <label><span>{t.mcpSetupRegistry}</span><input value={clientRegistryPath} onChange={event => setClientRegistryPath(event.target.value)} placeholder={t.mcpSetupRegistryPlaceholder} autoComplete="off" /></label>
        <label><span>{t.mcpSetupTokenEnv}</span><input value={clientTokenEnvironment} onChange={event => setClientTokenEnvironment(event.target.value)} autoComplete="off" /></label>
        <p className="mcp-setup-note">{t.mcpSetupTokenWarning}</p>
      </div>}
      <fieldset className="mcp-setup-permissions">
        <legend>{t.mcpSetupPermissions}</legend>
        <label><input type="checkbox" checked={allowCandidates} onChange={event => setAllowCandidates(event.target.checked)} />{t.mcpSetupCandidatePermission}</label>
        <label><input type="checkbox" checked={allowTaskCoordination} onChange={event => setAllowTaskCoordination(event.target.checked)} />{t.mcpSetupTaskPermission}</label>
      </fieldset>
      {(allowCandidates || allowTaskCoordination) && <p className="mcp-setup-note">{t.mcpSetupWriteWarning}</p>}
      <label className="mcp-setup-output-label"><span>{t.mcpSetupSnippet}</span><textarea ref={configurationOutput} aria-label={t.mcpSetupSnippet} readOnly value={ready ? configuration : authenticated && !authReady ? t.mcpSetupFillAuth : t.mcpSetupFillPaths} rows={target === 'codex' ? 5 : 9} /></label>
      <section className="mcp-setup-check" aria-labelledby="mcp-setup-check-heading">
        <h3 id="mcp-setup-check-heading">{t.mcpSetupCheckTitle}</h3>
        {authenticated && authReady && <p className="mcp-setup-note">{t.mcpSetupCheckTokenEnvironment.replace('{name}', clientTokenEnvironment.trim())}</p>}
        <label><span>{t.mcpSetupCheckShell}</span><select value={checkShell} onChange={event => setCheckShell(event.target.value as McpCommandShell)}>
          <option value="powershell">PowerShell</option><option value="posix">POSIX sh</option>
        </select></label>
        {ready && checkCommand.shellFallback && <p role="status">{t.mcpClientCommandFallback}</p>}
        <label className="mcp-setup-output-label"><span>{t.mcpSetupCheckPreview}</span><textarea ref={checkCommandOutput} aria-label={t.mcpSetupCheckPreview} readOnly wrap="soft"
          value={ready ? checkCommand.shellText ?? '' : authenticated && !authReady ? t.mcpSetupFillAuth : t.mcpSetupFillPaths} rows={4} /></label>
        <label className="mcp-setup-output-label"><span>{t.mcpSetupCheckArguments}</span><textarea ref={checkArgumentsOutput} aria-label={t.mcpSetupCheckArguments} readOnly wrap="soft"
          value={ready ? checkCommand.argvJson : authenticated && !authReady ? t.mcpSetupFillAuth : t.mcpSetupFillPaths} rows={10} /></label>
        <button className="button secondary small" type="button" data-state={checkCopyState} aria-busy={checkCopyState === 'pending'}
          disabled={!ready || checkCopyState === 'pending'} onClick={() => void copyCheckCommand()}>
          <Copy size={13} />{checkCopyState === 'pending' ? t.copying : checkCopyState === 'success' ? t.mcpSetupCheckCopied
            : checkCopyState === 'error' ? t.mcpSetupManualCopyHint : checkCommand.shellFallback ? t.mcpSetupCopyCheckArguments : t.mcpSetupCopyCheckCommand}
        </button>
        {checkCopyState === 'error' && <p className="mcp-setup-note" role="alert">{t.copyFailed}</p>}
        <label className="mcp-setup-output-label"><span>{t.mcpCheckResultLabel}</span><textarea aria-label={t.mcpCheckResultLabel}
          maxLength={64 * 1024}
          value={checkResultText} onChange={event => { setCheckResultText(event.target.value); setCheckResult(null); setCheckResultKey(null); setCheckResultReviewedAt(null); setCheckResultStale(false); setCheckResultInvalid(false); }}
          placeholder={t.mcpCheckResultPlaceholder} rows={6} /></label>
        <div className="mcp-check-result-actions">
          <button className="button secondary small" type="button" disabled={!checkResultText.trim()} onClick={reviewCheckResult}>{t.mcpCheckReviewResult}</button>
          <button className="button secondary small" type="button" disabled={!visibleCheckResult && !checkResultText} onClick={clearCheckResult}>{t.mcpCheckClearResult}</button>
        </div>
        <p className="mcp-setup-note">{t.mcpCheckResultPrivacy}</p>
        {checkResultStale && <p className="mcp-setup-note" role="status">{t.mcpCheckResultStale}</p>}
        {checkResultInvalid && <p className="mcp-setup-note" role="alert">{t.mcpCheckResultInvalid}</p>}
        {visibleCheckResult && checkResultReviewedAtText && <p className="mcp-setup-note">{t.mcpCheckResultReviewedAt.replace('{time}', checkResultReviewedAtText)}</p>}
        {visibleCheckResult && <div className="mcp-check-result-summary" aria-live="polite" role={visibleCheckResult.status === 'ready' ? 'status' : 'alert'}>
          <strong>{visibleCheckResult.status === 'ready' ? t.mcpCheckResultReady : t.mcpCheckResultFailed.replace('{code}', visibleCheckResult.code)}</strong>
          {visibleCheckResult.status === 'failed' && <p>{t[mcpCheckFailureHelpKeys[visibleCheckResult.code] ?? 'mcpCheckFailureGeneric']}</p>}
          {visibleCheckResult.status === 'failed' && visibleCheckResult.code === 'PROJECT_SCOPE_MISMATCH'
            && <button type="button" className="button secondary small" data-state={copyState} aria-busy={copyState === 'pending'} disabled={!ready || copyState === 'pending'} onClick={() => void copyConfiguration()}>{copyState === 'pending' ? t.copying : copyState === 'success' ? t.mcpSetupCopied : copyState === 'error' ? t.mcpSetupManualCopyHint : t.mcpCheckCopyCurrentConfiguration}</button>}
          {visibleCheckResult.status === 'failed' && mcpCheckRecoveryField(visibleCheckResult.code) === 'paths'
            && <button type="button" className="button secondary small" onClick={() => setupFieldsHeading.current?.focus()}>{t.mcpCheckReviewConfiguredPaths}</button>}
          {visibleCheckResult.status === 'failed' && mcpCheckRecoveryField(visibleCheckResult.code) === 'backup'
            && <button type="button" className="button secondary small" onClick={() => backupPathInput.current?.focus()}>{t.mcpCheckOpenBackupPath}</button>}
          {visibleCheckResult.status === 'failed' && mcpCheckRecoveryField(visibleCheckResult.code) === 'inbox'
            && <button type="button" className="button secondary small" onClick={() => inboxPathInput.current?.focus()}>{t.mcpCheckOpenInboxPath}</button>}
          {visibleCheckResult.status === 'failed' && visibleCheckResult.code === 'CLIENT_AUTHENTICATION_FAILED'
            && <button type="button" className="button secondary small" onClick={() => setCredentialGuideOpenSignal(value => value + 1)}>{t.mcpCheckOpenCredentialGuide}</button>}
          {visibleCheckResult.status === 'ready' && <>
            {visibleCheckResult.serverVersion && <p>{t.mcpCheckResultVersion.replace('{version}', visibleCheckResult.serverVersion)}</p>}
            <p>{t.mcpCheckResultBackup.replace('{sessions}', String(visibleCheckResult.sessions)).replace('{facts}', String(visibleCheckResult.facts))}</p>
            <p>{t.mcpCheckResultInbox.replace('{state}', visibleCheckResult.inboxState === 'valid' ? t.mcpCheckInboxValid : t.mcpCheckInboxAbsent)
              .replace('{records}', String(visibleCheckResult.inboxRecords))}</p>
            <p>{t.mcpCheckResultAccess.replace('{candidates}', visibleCheckResult.candidateUpdates ? t.on : t.off)
              .replace('{tasks}', visibleCheckResult.taskCoordination ? t.on : t.off)}</p>
            <p>{t.mcpCheckLocalPrincipal.replace('{status}', t[visibleCheckResult.localPrincipalStatus === 'authenticated'
              ? 'mcpCheckPrincipalAuthenticated' : visibleCheckResult.localPrincipalStatus === 'not-configured'
                ? 'mcpCheckPrincipalNotConfigured' : 'mcpCheckPrincipalNotReported'])}</p>
            <p>{t.mcpCheckResultTools} {visibleCheckResult.tools.length ? visibleCheckResult.tools.join(', ') : t.mcpCheckNoKnownTools}</p>
          </>}
          <p>{t.mcpCheckResultNotConnected}</p>
          <p>{t.mcpCheckLocalIdentityBoundary}</p>
        </div>}
      </section>
      <button className="button secondary small" data-state={copyState} aria-busy={copyState === 'pending'} disabled={!ready || copyState === 'pending'} onClick={() => void copyConfiguration()}><Copy size={13} />{copyState === 'pending' ? t.copying : copyState === 'success' ? t.mcpSetupCopied : copyState === 'error' ? t.mcpSetupManualCopyHint : t.mcpSetupCopy}</button>
      {copyState === 'error' && <p className="mcp-setup-note" role="alert">{t.copyFailed}</p>}
      <p className="mcp-setup-note"><ExternalLink size={12} /> {t.mcpSetupUnverified}</p>
      <McpClientCommandGuide projectId={projectId} executable={installReady ? runtimeCommand : ''}
        prefixArgs={runtimePrefixArgs} registryPath={clientRegistryPath.trim()}
        clientId={resolvedClientId} allowCandidateUpdates={allowCandidates} allowTaskCoordination={allowTaskCoordination} t={t} openSignal={credentialGuideOpenSignal} />
      <details className="mcp-reading-guide">
        <summary>{t.mcpReadingTitle}</summary>
        <div className="mcp-reading-content">
          <p>{t.mcpReadingIntro}</p>
          <p>{t.mcpReadingBudget}</p>
          <label className="mcp-setup-output-label"><span>{t.mcpReadingContextExample}</span><textarea aria-label={t.mcpReadingContextExample} readOnly wrap="soft" value={boundedContextRequest} rows={12} /></label>
          <p>{t.mcpReadingCoverage}</p>
          <p>{t.mcpReadingIndexIndependent}</p>
          <label className="mcp-setup-output-label"><span>{t.mcpReadingIndexExample}</span><textarea aria-label={t.mcpReadingIndexExample} readOnly wrap="soft" value={indexFirstPageRequest} rows={14} /></label>
          <ol>
            <li>{t.mcpReadingSnapshot}</li>
            <li>{t.mcpReadingNextPage}</li>
            <li>{t.mcpReadingComplete}</li>
            <li>{t.mcpReadingRestart}</li>
            <li>{t.mcpReadingRetry}</li>
          </ol>
          <p>{t.mcpReadingTrust}</p>
        </div>
      </details>
      <McpConnectionLogPanel t={t} lang={lang} />
    </div>
  </details>;
}
