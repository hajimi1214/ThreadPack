import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, ExternalLink } from 'lucide-react';
import type { Lang, TranslationKey } from '../i18n';
import { listProjectMemory } from './store';
import type { ProjectMemoryFact } from './memory-types';
import { mcpCheckRecoveryField, parseMcpCheckResult } from './mcp-check-result';
import type { McpCheckResult } from './mcp-check-result';
import McpConnectionLogPanel from './McpConnectionLogPanel';
import { emptyMcpSetupPaths, managedProbeBaselineKey, managedTaskFingerprintKey, readMcpSetupClientTarget, readMcpSetupLaunchMode, readMcpSetupPaths, writeMcpSetupClientTarget, writeMcpSetupLaunchMode, writeMcpSetupPaths } from './mcp-setup-paths';
import type { McpSetupClientTarget, McpSetupLaunchMode, McpSetupPaths } from './mcp-setup-paths';

type ClientTarget = McpSetupClientTarget;
type LaunchMode = McpSetupLaunchMode;

const mcpCheckFailureHelpKeys: Partial<Record<string, TranslationKey>> = {
  BACKUP_NOT_FOUND: 'mcpCheckFailureBackupNotFound', FILE_NOT_FOUND: 'mcpCheckFailureFileNotFound',
  FILE_ACCESS_DENIED: 'mcpCheckFailureFileAccessDenied', PROJECT_SCOPE_MISMATCH: 'mcpCheckFailureProjectScope',
  CLIENT_AUTHENTICATION_FAILED: 'mcpCheckFailureAuthentication', INVALID_PROJECT_BACKUP: 'mcpCheckFailureInvalidBackup',
  INVALID_UPDATE_INBOX: 'mcpCheckFailureInvalidInbox', MISSING_BACKUP_ARGUMENT: 'mcpCheckFailureMissingBackup',
};

function readCurrentMcpSetupClientTarget(projectId: string): ClientTarget {
  try {
    return typeof window === 'undefined' ? 'codex' : readMcpSetupClientTarget(window.localStorage, projectId) ?? 'codex';
  } catch {
    return 'codex';
  }
}

function readCurrentMcpSetupLaunchMode(projectId: string, target: ClientTarget): LaunchMode | undefined {
  try {
    return typeof window === 'undefined' ? undefined : readMcpSetupLaunchMode(window.localStorage, projectId, target);
  } catch {
    return undefined;
  }
}

function readCurrentMcpSetupPaths(projectId: string, target: ClientTarget): McpSetupPaths {
  try { return typeof window === 'undefined' ? emptyMcpSetupPaths() : readMcpSetupPaths(window.localStorage, projectId, target); }
  catch { return emptyMcpSetupPaths(); }
}

interface McpLaunchConfiguration {
  command: string;
  argsPrefix: string[];
  env: Record<string, string>;
}

interface DesktopMcpProbeReceipt {
  status: 'ready';
  projectId: string;
  sourceVersion: string;
  readOnly: true;
  externalClientIdentityVerified: false;
}

interface DesktopMcpConfigReceipt {
  status: 'ready' | 'cancelled';
  format?: 'json' | 'toml' | 'unknown';
  state?: string;
  entryState?: string;
  commandPresent?: boolean;
  embeddedToken?: boolean;
  readyForCurrentProcess?: boolean;
  connectionLog?: {
    state: 'disabled' | 'new' | 'ready';
    bytes: number;
    observation: null | {
      lastObservedAt: string;
      clientName: string | null;
      clientVersion: string | null;
      protocolVersion: string | null;
      declaredCapabilities: string[];
      methods: string[];
      toolNames: string[];
    };
  };
}

interface DesktopMcpAuthProbeReceipt {
  status: 'ready';
  projectId: string;
  sourceVersion: string;
  sourceChanged: boolean | null;
  expectedConfirmed: boolean | null;
  expectedTaskAvailable: boolean | null;
  expectedTaskFingerprints: { messageFingerprint: string; revisionFingerprint: string; quoteFingerprint: string } | null;
  permissions: { candidateUpdates: boolean; taskCoordination: boolean };
  localClientPrincipalAuthenticated: true;
  externalClientIdentityVerified: false;
}

type TaskFingerprintTuple = { messageFingerprint: string; revisionFingerprint: string; quoteFingerprint: string };
type TaskFingerprintCursor = TaskFingerprintTuple | null;
type TaskFingerprintComparison = 'first' | 'same' | 'changed' | null;
const MAX_TASK_FINGERPRINT_CURSOR_CHARS = 512;

type ManagedProbeErrorCode = 'TP-MCP-PROBE-ARGUMENTS' | 'TP-MCP-PROBE-LAUNCHER' | 'TP-MCP-PROBE-PERMISSIONS'
  | 'TP-MCP-PROBE-SNAPSHOT' | 'TP-MCP-PROBE-PROTOCOL' | 'TP-MCP-PROBE-CONTINUATION' | 'TP-MCP-PROBE-REGISTRY';

const MANAGED_PROBE_ERROR_CODES: readonly ManagedProbeErrorCode[] = [
  'TP-MCP-PROBE-ARGUMENTS', 'TP-MCP-PROBE-LAUNCHER', 'TP-MCP-PROBE-PERMISSIONS',
  'TP-MCP-PROBE-SNAPSHOT', 'TP-MCP-PROBE-PROTOCOL', 'TP-MCP-PROBE-CONTINUATION', 'TP-MCP-PROBE-REGISTRY',
];

function managedProbeErrorCode(value: unknown): ManagedProbeErrorCode | null {
  if (!(value instanceof Error)) return null;
  const match = value.message.match(/TP-MCP-PROBE-[A-Z-]+/);
  return match && MANAGED_PROBE_ERROR_CODES.includes(match[0] as ManagedProbeErrorCode)
    ? match[0] as ManagedProbeErrorCode : null;
}

interface Props {
  projectId: string;
  reloadKey?: number;
  t: Record<TranslationKey, string>;
  lang: Lang;
  onOpenCredentialManager?: () => void;
}

function jsonConfiguration(command: string, args: string[], environment: Record<string, string>): string {
  return JSON.stringify({ mcpServers: { threadpack: {
    command,
    args,
    ...(Object.keys(environment).length ? { env: environment } : {}),
  } } }, null, 2);
}

function tomlString(value: string): string {
  const escapes: Record<string, string> = {
    '\\': '\\\\', '"': '\\"', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r',
  };
  const escaped = value.replace(/[\\"\u0000-\u001f\u007f]/g, character => escapes[character]
    ?? `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `"${escaped}"`;
}

function codexConfiguration(command: string, args: string[], environment: Record<string, string>): string {
  const configuration = '[mcp_servers.threadpack]\ncommand = ' + tomlString(command)
    + '\nargs = [' + args.map(tomlString).join(', ') + ']';
  const environmentLines = Object.entries(environment).map(([name, value]) => name + ' = ' + tomlString(value));
  return environmentLines.length
    ? [configuration, '', '[mcp_servers.threadpack.env]', ...environmentLines].join('\n')
    : configuration;
}

function isMcpLaunchConfiguration(value: unknown): value is McpLaunchConfiguration {
  if (!value || typeof value !== 'object') return false;
  const configuration = value as { command?: unknown; argsPrefix?: unknown; env?: unknown };
  if (typeof configuration.command !== 'string'
    || !configuration.command.trim()
    || !Array.isArray(configuration.argsPrefix)
    || !configuration.argsPrefix.every(argument => typeof argument === 'string')
    || !configuration.env
    || typeof configuration.env !== 'object'
    || Array.isArray(configuration.env)) return false;
  return Object.entries(configuration.env).every(([name, environmentValue]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)
    && typeof environmentValue === 'string'
    && !environmentValue.includes(String.fromCharCode(0)));
}

function isTaskFingerprintReceipt(value: unknown): value is TaskFingerprintTuple | null {
  if (value === null) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const fingerprints = value as Record<string, unknown>;
  return Object.keys(fingerprints).length === 3
    && ['messageFingerprint', 'revisionFingerprint', 'quoteFingerprint'].every(key => Object.hasOwn(fingerprints, key)
      && typeof fingerprints[key] === 'string' && /^[a-f0-9]{64}$/.test(fingerprints[key] as string));
}

function readManagedTaskFingerprint(projectId: string, clientId: string, taskId: string): TaskFingerprintCursor | undefined {
  try {
    const value = localStorage.getItem(managedTaskFingerprintKey(projectId, clientId, taskId));
    if (value === null) return undefined;
    if (value.length > MAX_TASK_FINGERPRINT_CURSOR_CHARS) return undefined;
    if (value === 'none') return null;
    const parsed: unknown = JSON.parse(value);
    return isTaskFingerprintReceipt(parsed) && parsed !== null ? parsed : undefined;
  } catch { return undefined; }
}

function saveManagedTaskFingerprint(projectId: string, clientId: string, taskId: string, fingerprints: TaskFingerprintCursor): void {
  try { localStorage.setItem(managedTaskFingerprintKey(projectId, clientId, taskId), fingerprints === null ? 'none' : JSON.stringify(fingerprints)); } catch { }
}

function taskFingerprintCursorsMatch(previous: TaskFingerprintCursor, current: TaskFingerprintCursor): boolean {
  if (previous === null || current === null) return previous === current;
  return previous.messageFingerprint === current.messageFingerprint
    && previous.revisionFingerprint === current.revisionFingerprint && previous.quoteFingerprint === current.quoteFingerprint;
}

function readManagedProbeBaseline(projectId: string, clientId: string): string | undefined {
  try {
    const value = localStorage.getItem(managedProbeBaselineKey(projectId, clientId));
    return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
  } catch { return undefined; }
}

function saveManagedProbeBaseline(projectId: string, clientId: string, sourceVersion: string): void {
  try { localStorage.setItem(managedProbeBaselineKey(projectId, clientId), sourceVersion); } catch { }
}

export default function McpSetupGuide({ projectId, reloadKey = 0, t, lang, onOpenCredentialManager }: Props) {
  const launchConfigurationHost = typeof window === 'undefined' ? undefined : (window as Window & {
    threadpackHost?: {
      getMcpLaunchConfiguration?: () => Promise<McpLaunchConfiguration | null>;
      getManagedMcpProbeAvailability?: () => Promise<{ status: string; managedMcpProbeAvailable?: boolean }>;
      probeDesktopMcp?: (backupPath: string, projectId: string) => Promise<DesktopMcpProbeReceipt>;
      probeManagedMcpClient?: (backupPath: string, projectId: string, clientId: string, registryPath: string,
        clientTokenEnvironment: string, allowCandidateUpdates: boolean, allowTaskCoordination: boolean,
        previousSourceVersion?: string, expectedConfirmedFactId?: string, expectedTaskId?: string,
        requireOwnedTaskClaim?: boolean) => Promise<DesktopMcpAuthProbeReceipt>;
      checkMcpClientConfig?: (backupPath: string, projectId: string, configPath?: string, connectionLogPath?: string) => Promise<DesktopMcpConfigReceipt>;
    };
  }).threadpackHost;
  const getLaunchConfiguration = launchConfigurationHost?.getMcpLaunchConfiguration;
  const defaultLaunchMode: LaunchMode = typeof getLaunchConfiguration === 'function' ? 'desktop' : 'cli';
  const [targetSelection, setTargetSelection] = useState<{ projectId: string; target: ClientTarget }>(() => ({
    projectId, target: readCurrentMcpSetupClientTarget(projectId),
  }));
  const target = targetSelection.projectId === projectId ? targetSelection.target : readCurrentMcpSetupClientTarget(projectId);
  function setTarget(value: ClientTarget) { setTargetSelection({ projectId, target: value }); }
  const [launchModeSelection, setLaunchModeSelection] = useState<{ projectId: string; target: ClientTarget; launchMode: LaunchMode }>(() => {
    const initialTarget = readCurrentMcpSetupClientTarget(projectId);
    return { projectId, target: initialTarget, launchMode: readCurrentMcpSetupLaunchMode(projectId, initialTarget) ?? defaultLaunchMode };
  });
  const rememberedLaunchMode = readCurrentMcpSetupLaunchMode(projectId, target);
  const launchMode = targetSelection.projectId === projectId && launchModeSelection.projectId === projectId
    && launchModeSelection.target === target ? launchModeSelection.launchMode
    : (typeof getLaunchConfiguration === 'function' ? rememberedLaunchMode ?? 'desktop' : 'cli');
  function setLaunchMode(value: LaunchMode) { setLaunchModeSelection({ projectId, target, launchMode: value }); }
  function selectLaunchMode(value: LaunchMode) {
    setLaunchMode(value);
    try { if (typeof window !== 'undefined') writeMcpSetupLaunchMode(window.localStorage, projectId, target, value); }
    catch { }
  }
  const [workbuddySafetyConfirmedProjectId, setWorkbuddySafetyConfirmedProjectId] = useState('');
  const [cliCommand, setCliCommand] = useState('threadpack');
  const [desktopCommand, setDesktopCommand] = useState('');
  const [desktopArgsPrefix, setDesktopArgsPrefix] = useState<string[]>([]);
  const [desktopEnvironment, setDesktopEnvironment] = useState<Record<string, string>>({});
  const [desktopLaunchState, setDesktopLaunchState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [managedMcpProbeAvailable, setManagedMcpProbeAvailable] = useState(false);
  const [desktopProbeState, setDesktopProbeState] = useState<'idle' | 'checking' | 'ready' | 'failed'>('idle');
  const [desktopProbeVersion, setDesktopProbeVersion] = useState('');
  const desktopProbeGeneration = useRef(0);
  const [desktopAuthProbeState, setDesktopAuthProbeState] = useState<'idle' | 'checking' | 'ready' | 'failed'>('idle');
  const [desktopAuthProbeVersion, setDesktopAuthProbeVersion] = useState('');
  const [desktopAuthProbeChanged, setDesktopAuthProbeChanged] = useState<boolean | null>(null);
  const [desktopAuthTaskFingerprint, setDesktopAuthTaskFingerprint] = useState('');
  const [desktopAuthTaskFingerprintComparison, setDesktopAuthTaskFingerprintComparison] = useState<TaskFingerprintComparison>(null);
  const [desktopAuthTaskFingerprintCursorState, setDesktopAuthTaskFingerprintCursorState] = useState<'cleared' | 'failed' | null>(null);
  const [desktopAuthProbeFailureCode, setDesktopAuthProbeFailureCode] = useState<ManagedProbeErrorCode | null>(null);
  const desktopAuthProbeGeneration = useRef(0);
  const desktopAuthProbeVersionScope = useRef('');
  const [desktopConfigCheckState, setDesktopConfigCheckState] = useState<'idle' | 'checking' | 'ready' | 'failed'>('idle');
  const [desktopConfigCheckSummary, setDesktopConfigCheckSummary] = useState('');
  const [desktopConnectionCheckSummary, setDesktopConnectionCheckSummary] = useState('');
  const [cliCheckText, setCliCheckText] = useState('');
  const [cliCheckResult, setCliCheckResult] = useState<McpCheckResult | null>(null);
  const [cliCheckCopyState, setCliCheckCopyState] = useState<'copied' | 'failed' | ''>('');
  const [cliCheckResultInvalid, setCliCheckResultInvalid] = useState(false);
  const desktopConfigCheckGeneration = useRef(0);
  const desktopLaunchAvailable = desktopLaunchState === 'ready';
  const [setupPaths, setSetupPaths] = useState(() => ({ projectId, target, ...readCurrentMcpSetupPaths(projectId, target) }));
  const setupPathsMatch = setupPaths.projectId === projectId && setupPaths.target === target;
  const backupPath = setupPathsMatch ? setupPaths.backupPath ?? '' : '';
  const rememberBackupPath = setupPathsMatch && setupPaths.rememberBackupPath === true;
  const desktopConfigPath = setupPathsMatch ? setupPaths.desktopConfigPath : '';
  const connectionLogPath = setupPathsMatch ? setupPaths.connectionLogPath : '';
  function updateSetupPath(field: 'backupPath' | 'desktopConfigPath' | 'connectionLogPath', value: string) {
    setSetupPaths(current => {
      const base = current.projectId === projectId && current.target === target
        ? current : { projectId, target, ...emptyMcpSetupPaths() };
      return { ...base, [field]: value };
    });
  }
  function setRememberBackupPath(value: boolean) {
    setSetupPaths(current => {
      const base = current.projectId === projectId && current.target === target
        ? current : { projectId, target, ...emptyMcpSetupPaths() };
      return { ...base, backupPath: value ? base.backupPath : '', rememberBackupPath: value };
    });
  }
  const setBackupPath = (value: string) => updateSetupPath('backupPath', value);
  const setDesktopConfigPath = (value: string) => updateSetupPath('desktopConfigPath', value);
  const setConnectionLogPath = (value: string) => updateSetupPath('connectionLogPath', value);
  const [inboxPath, setInboxPath] = useState('');
  const backupPathInput = useRef<HTMLInputElement>(null);
  const inboxPathInput = useRef<HTMLInputElement>(null);
  const [clientId, setClientId] = useState('');
  const [clientRegistryPath, setClientRegistryPath] = useState('');
  const [clientToken, setClientToken] = useState('');
  const [clientTokenEnvironment, setClientTokenEnvironment] = useState('THREADPACK_CLIENT_TOKEN');
  const [confirmedMemoryFacts, setConfirmedMemoryFacts] = useState<Array<Pick<ProjectMemoryFact, 'id' | 'topic' | 'category'>>>([]);
  const [confirmedMemoryTasks, setConfirmedMemoryTasks] = useState<Array<Pick<ProjectMemoryFact, 'id' | 'topic' | 'taskState'>>>([]);
  const [expectedConfirmedFactId, setExpectedConfirmedFactId] = useState('');
  const [expectedTaskId, setExpectedTaskId] = useState('');
  const [requireOwnedTaskClaim, setRequireOwnedTaskClaim] = useState(false);
  const [embedClientToken, setEmbedClientToken] = useState(false);
  const [authenticateClient, setAuthenticateClient] = useState(false);
  const [allowCandidates, setAllowCandidates] = useState(false);
  const [allowTaskCoordination, setAllowTaskCoordination] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const desktopCommandEdited = useRef(false);
  const mounted = useRef(false);
  const copyPending = useRef(false);
  const copyGeneration = useRef(0);
  const resetCopyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (targetSelection.projectId !== projectId) {
      setTargetSelection({ projectId, target });
      return;
    }
    try {
      if (typeof window !== 'undefined') writeMcpSetupClientTarget(window.localStorage, projectId, target);
    } catch {
    }
  }, [projectId, target, targetSelection.projectId]);
  useEffect(() => {
    if (setupPaths.projectId !== projectId || setupPaths.target !== target) {
      setSetupPaths({ projectId, target, ...readCurrentMcpSetupPaths(projectId, target) });
      return;
    }
    try {
      if (typeof window !== 'undefined') writeMcpSetupPaths(window.localStorage, projectId, target, setupPaths);
    } catch {
    }
  }, [projectId, setupPaths, target]);
  const command = launchMode === 'desktop' ? desktopCommand : cliCommand;
  const authenticated = authenticateClient || allowCandidates || allowTaskCoordination;
  const resolvedClientId = clientId.trim() || target;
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
  const launchArgs = useMemo(() => launchMode === 'desktop' ? [...desktopArgsPrefix, ...args.slice(1)] : args,
    [args, desktopArgsPrefix, launchMode]);
  const tokenEnvironment = authenticated && embedClientToken ? clientTokenEnvironment.trim() : '';
  const launchEnvironment = useMemo(() => ({
    ...(launchMode === 'desktop' ? desktopEnvironment : {}),
    ...(tokenEnvironment && clientToken ? { [tokenEnvironment]: clientToken } : {}),
  }), [clientToken, desktopEnvironment, launchMode, tokenEnvironment]);
  const configuration = useMemo(() => target === 'codex'
    ? codexConfiguration(command.trim() || 'threadpack', launchArgs, launchEnvironment)
    : jsonConfiguration(command.trim() || 'threadpack', launchArgs, launchEnvironment),
  [command, launchArgs, launchEnvironment, target]);
  const jsonMcpMergeEntry = useMemo(() => {
    if (target === 'codex') return '';
    try {
      const parsed = JSON.parse(configuration) as { mcpServers?: Record<string, unknown> };
      const entry = parsed.mcpServers?.threadpack;
      return entry === undefined ? '' : JSON.stringify({ threadpack: entry }, null, 2);
    } catch {
      return '';
    }
  }, [configuration, target]);
  const authReady = !authenticated || (/^[a-z0-9][a-z0-9._-]{0,63}$/.test(resolvedClientId)
      && !!clientRegistryPath.trim() && /^THREADPACK_[A-Z0-9_]{1,54}$/.test(clientTokenEnvironment.trim())
      && (!embedClientToken || /^[A-Za-z0-9_-]{43}$/.test(clientToken)));
  const ready = (launchMode === 'cli' || desktopLaunchState === 'ready')
    && !!command.trim() && !!backupPath.trim() && authReady;
  useEffect(() => {
    setCliCheckText('');
    setCliCheckResult(null);
    setCliCheckResultInvalid(false);
  }, [configuration]);
  const workbuddySafetyConfirmed = workbuddySafetyConfirmedProjectId === projectId;
  const exportReady = ready && (target !== 'workbuddy' || workbuddySafetyConfirmed);
  const desktopAuthProbeContext = JSON.stringify([projectId, launchMode, backupPath, authenticated, resolvedClientId,
    clientRegistryPath, clientTokenEnvironment, allowCandidates, allowTaskCoordination, expectedConfirmedFactId, expectedTaskId, requireOwnedTaskClaim]);
  const desktopAuthProbeContextRef = useRef(desktopAuthProbeContext);
  desktopAuthProbeContextRef.current = desktopAuthProbeContext;
  const copyContext = JSON.stringify([projectId, launchMode, exportReady, configuration]);
  const copyContextRef = useRef(copyContext);
  copyContextRef.current = copyContext;
  const desktopConfigCheckContext = JSON.stringify([copyContext, projectId, launchMode, target, authenticated, backupPath.trim(),
    desktopConfigPath.trim(), connectionLogPath.trim()]);
  const desktopConfigCheckContextRef = useRef(desktopConfigCheckContext);
  desktopConfigCheckContextRef.current = desktopConfigCheckContext;

  useEffect(() => {
    setWorkbuddySafetyConfirmedProjectId('');
  }, [projectId]);

  useEffect(() => {
    if (!managedMcpProbeAvailable || !authenticated) {
      setConfirmedMemoryFacts([]);
      setConfirmedMemoryTasks([]);
      setExpectedConfirmedFactId('');
      setExpectedTaskId('');
      setRequireOwnedTaskClaim(false);
      return;
    }
    let active = true;
    setConfirmedMemoryFacts([]);
    setConfirmedMemoryTasks([]);
    setExpectedConfirmedFactId('');
    setExpectedTaskId('');
    void listProjectMemory(projectId).then(facts => {
      if (!active) return;
      const confirmed = facts.filter(fact => fact.status === 'confirmed' && fact.confirmationTrust === 'authenticated'
        && !!fact.confirmationEventId && fact.conflictsWith.length === 0)
        .map(({ id, topic, category }) => ({ id, topic, category }));
      const tasks = facts.filter(fact => fact.category === 'task' && fact.status === 'confirmed'
        && fact.confirmationTrust === 'authenticated' && !!fact.confirmationEventId && fact.conflictsWith.length === 0
        && !['done', 'blocked'].includes(fact.taskState ?? 'unclear'))
        .map(({ id, topic, taskState }) => ({ id, topic, taskState }));
      setConfirmedMemoryFacts(confirmed);
      setConfirmedMemoryTasks(tasks);
      setExpectedConfirmedFactId(current => confirmed.some(fact => fact.id === current) ? current : '');
      setExpectedTaskId(current => tasks.some(task => task.id === current) ? current : '');
      setRequireOwnedTaskClaim(current => tasks.some(task => task.id === expectedTaskId) ? current : false);
    }).catch(() => { if (active) { setConfirmedMemoryFacts([]); setConfirmedMemoryTasks([]); } });
    return () => { active = false; };
  }, [authenticated, managedMcpProbeAvailable, projectId, reloadKey]);

  useEffect(() => {
    const getAvailability = launchConfigurationHost?.getManagedMcpProbeAvailability;
    if (typeof getAvailability !== 'function') {
      setManagedMcpProbeAvailable(false);
      return;
    }
    let active = true;
    void getAvailability.call(launchConfigurationHost).then(result => {
      if (active) setManagedMcpProbeAvailable(result.status === 'available' && result.managedMcpProbeAvailable === true);
    }).catch(() => { if (active) setManagedMcpProbeAvailable(false); });
    return () => { active = false; };
  }, [launchConfigurationHost]);

  useEffect(() => {
    if (!launchConfigurationHost || typeof getLaunchConfiguration !== 'function') {
      setDesktopLaunchState('unavailable');
      setLaunchMode('cli');
      return;
    }

    let active = true;
    void Promise.resolve()
      .then(() => getLaunchConfiguration.call(launchConfigurationHost))
      .then(configuration => {
        if (!active) return;
        if (!isMcpLaunchConfiguration(configuration)) {
          setDesktopLaunchState('unavailable');
          setLaunchMode('cli');
          return;
        }
        setDesktopArgsPrefix([...configuration.argsPrefix]);
        setDesktopEnvironment({ ...configuration.env });
        if (!desktopCommandEdited.current) setDesktopCommand(configuration.command);
        setDesktopLaunchState('ready');
      })
      .catch(() => {
        if (active) {
          setDesktopLaunchState('unavailable');
          setLaunchMode('cli');
        }
      });
    return () => {
      active = false;
    };
  }, [getLaunchConfiguration, launchConfigurationHost]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      ++desktopProbeGeneration.current;
      ++desktopConfigCheckGeneration.current;
      copyPending.current = false;
      ++copyGeneration.current;
      if (resetCopyTimer.current !== null) clearTimeout(resetCopyTimer.current);
    };
  }, []);
  useEffect(() => {
    ++copyGeneration.current;
    copyPending.current = false;
    if (resetCopyTimer.current !== null) clearTimeout(resetCopyTimer.current);
    resetCopyTimer.current = null;
    setCopyState('idle');
  }, [copyContext]);
  useEffect(() => {
    ++desktopAuthProbeGeneration.current;
    ++desktopProbeGeneration.current;
    ++desktopConfigCheckGeneration.current;
    setDesktopProbeState('idle');
    setDesktopProbeVersion('');
    setDesktopAuthProbeState('idle');
    setDesktopAuthProbeVersion('');
    setDesktopAuthProbeChanged(null);
    setDesktopAuthTaskFingerprint('');
    setDesktopAuthTaskFingerprintComparison(null);
    setDesktopAuthTaskFingerprintCursorState(null);
    setDesktopAuthProbeFailureCode(null);
    setDesktopConfigCheckState('idle');
    setDesktopConfigCheckSummary('');
    setDesktopConnectionCheckSummary('');
  }, [allowCandidates, allowTaskCoordination, authenticated, backupPath, clientId, clientRegistryPath, connectionLogPath, desktopConfigPath,
    clientTokenEnvironment, copyContext, expectedConfirmedFactId, expectedTaskId, requireOwnedTaskClaim, launchMode, projectId, target]);

  async function probeDesktopConnection() {
    if (!ready || launchMode !== 'desktop' || authenticated || desktopProbeState === 'checking') return;
    const probe = launchConfigurationHost?.probeDesktopMcp;
    if (typeof probe !== 'function') { setDesktopProbeState('failed'); return; }
    const generation = ++desktopProbeGeneration.current;
    const context = copyContext;
    const isCurrent = () => mounted.current && desktopProbeGeneration.current === generation && copyContextRef.current === context;
    setDesktopProbeState('checking');
    setDesktopProbeVersion('');
    try {
      const receipt = await probe.call(launchConfigurationHost, backupPath.trim(), projectId);
      if (!isCurrent()) return;
      if (!receipt || receipt.status !== 'ready' || receipt.projectId !== projectId || !/^[a-f0-9]{64}$/.test(receipt.sourceVersion)
        || receipt.readOnly !== true || receipt.externalClientIdentityVerified !== false) throw new Error();
      setDesktopProbeVersion(receipt.sourceVersion);
      setDesktopProbeState('ready');
    } catch {
      if (isCurrent()) setDesktopProbeState('failed');
    }
  }

  async function probeManagedClient() {
    if (!ready || !authenticated || desktopAuthProbeState === 'checking') return;
    const probe = launchConfigurationHost?.probeManagedMcpClient;
    if (typeof probe !== 'function') { setDesktopAuthProbeState('failed'); return; }
    const context = desktopAuthProbeContext;
    const generation = ++desktopAuthProbeGeneration.current;
    const probeScope = projectId + '\0' + resolvedClientId;
    const previousSourceVersion = desktopAuthProbeVersionScope.current === probeScope && desktopAuthProbeVersion
      ? desktopAuthProbeVersion : readManagedProbeBaseline(projectId, resolvedClientId);
    const confirmedFactId = confirmedMemoryFacts.some(fact => fact.id === expectedConfirmedFactId)
      ? expectedConfirmedFactId : undefined;
    const taskId = confirmedMemoryTasks.some(task => task.id === expectedTaskId) ? expectedTaskId : undefined;
    setDesktopAuthProbeState('checking');
    setDesktopAuthProbeVersion('');
    setDesktopAuthProbeChanged(null);
    setDesktopAuthTaskFingerprint('');
    setDesktopAuthTaskFingerprintComparison(null);
    setDesktopAuthTaskFingerprintCursorState(null);
    setDesktopAuthProbeFailureCode(null);
    try {
      const receipt = await probe.call(launchConfigurationHost, backupPath.trim(), projectId, resolvedClientId,
        clientRegistryPath.trim(), clientTokenEnvironment.trim(), allowCandidates, allowTaskCoordination,
        previousSourceVersion, confirmedFactId, taskId, Boolean(taskId && requireOwnedTaskClaim));
      if (!mounted.current || desktopAuthProbeGeneration.current !== generation || desktopAuthProbeContextRef.current !== context) return;
      if (!receipt || receipt.status !== 'ready' || receipt.projectId !== projectId
        || !/^[a-f0-9]{64}$/.test(receipt.sourceVersion)
        || (previousSourceVersion ? typeof receipt.sourceChanged !== 'boolean' : receipt.sourceChanged !== null)
        || receipt.expectedConfirmed !== (confirmedFactId ? true : null)
        || receipt.expectedTaskAvailable !== (taskId ? true : null)
        || !isTaskFingerprintReceipt(receipt.expectedTaskFingerprints)
        || !taskId && receipt.expectedTaskFingerprints !== null
        || receipt.permissions?.candidateUpdates !== allowCandidates || receipt.permissions?.taskCoordination !== allowTaskCoordination
        || receipt.localClientPrincipalAuthenticated !== true || receipt.externalClientIdentityVerified !== false) throw new Error();
      setDesktopAuthProbeVersion(receipt.sourceVersion);
      setDesktopAuthProbeChanged(receipt.sourceChanged);
      setDesktopAuthTaskFingerprint(receipt.expectedTaskFingerprints?.messageFingerprint.slice(0, 12) ?? '');
      if (taskId) {
        const previousTaskFingerprints = readManagedTaskFingerprint(projectId, resolvedClientId, taskId);
        const currentTaskFingerprints = receipt.expectedTaskFingerprints;
        setDesktopAuthTaskFingerprintComparison(previousTaskFingerprints === undefined ? 'first'
          : taskFingerprintCursorsMatch(previousTaskFingerprints, currentTaskFingerprints) ? 'same' : 'changed');
        saveManagedTaskFingerprint(projectId, resolvedClientId, taskId, currentTaskFingerprints);
      } else setDesktopAuthTaskFingerprintComparison(null);
      desktopAuthProbeVersionScope.current = probeScope;
      saveManagedProbeBaseline(projectId, resolvedClientId, receipt.sourceVersion);
      setDesktopAuthProbeState('ready');
    } catch (value) {
      if (mounted.current && desktopAuthProbeGeneration.current === generation && desktopAuthProbeContextRef.current === context) {
        setDesktopAuthProbeFailureCode(managedProbeErrorCode(value));
        setDesktopAuthProbeState('failed');
      }
    }
  }

  async function checkDesktopClientConfiguration() {
    if (!ready || launchMode !== 'desktop' || authenticated || desktopConfigCheckState === 'checking') return;
    const check = launchConfigurationHost?.checkMcpClientConfig;
    if (typeof check !== 'function') { setDesktopConfigCheckState('failed'); return; }
    const context = desktopConfigCheckContext;
    const generation = ++desktopConfigCheckGeneration.current;
    const isCurrent = () => mounted.current && desktopConfigCheckGeneration.current === generation
      && desktopConfigCheckContextRef.current === context;
    setDesktopConfigCheckState('checking');
    setDesktopConfigCheckSummary('');
    setDesktopConnectionCheckSummary('');
    try {
      const receipt = await check.call(launchConfigurationHost, backupPath.trim(), projectId,
        desktopConfigPath.trim() || undefined, connectionLogPath.trim() || undefined);
      if (!isCurrent()) return;
      if (receipt.status === 'cancelled') { setDesktopConfigCheckState('idle'); return; }
      if (receipt.status !== 'ready' || !['json', 'toml', 'unknown'].includes(receipt.format ?? '')
        || typeof receipt.state !== 'string' || typeof receipt.entryState !== 'string'
        || typeof receipt.readyForCurrentProcess !== 'boolean' || !receipt.connectionLog
        || !['disabled', 'new', 'ready'].includes(receipt.connectionLog.state)
        || !Number.isSafeInteger(receipt.connectionLog.bytes) || receipt.connectionLog.bytes < 0) throw new Error();
      setDesktopConfigCheckSummary(`${receipt.format} · ${receipt.state} · ${receipt.entryState} · ${receipt.readyForCurrentProcess ? 'ready' : 'not ready'}`);
      const observation = receipt.connectionLog.observation;
      if (connectionLogPath.trim()) {
        setDesktopConnectionCheckSummary(observation
          ? t.mcpSetupConnectionLogObserved
            .replace('{client}', [observation.clientName, observation.clientVersion].filter(Boolean).join(' ') || t.mcpSetupConnectionUnknown)
            .replace('{methods}', observation.methods.join(', ') || t.mcpSetupConnectionNone)
            .replace('{tools}', observation.toolNames.join(', ') || t.mcpSetupConnectionNone)
            .replace('{lastSeen}', new Date(observation.lastObservedAt).toLocaleString())
          : t.mcpSetupConnectionLogNotObserved);
      }
      setDesktopConfigCheckState('ready');
    } catch {
      if (isCurrent()) setDesktopConfigCheckState('failed');
    }
  }

  function forgetManagedTaskFingerprint() {
    if (!expectedTaskId) return;
    try {
      localStorage.removeItem(managedTaskFingerprintKey(projectId, resolvedClientId, expectedTaskId));
      setDesktopAuthTaskFingerprint('');
      setDesktopAuthTaskFingerprintComparison(null);
      setDesktopAuthTaskFingerprintCursorState('cleared');
    } catch {
      setDesktopAuthTaskFingerprintCursorState('failed');
    }
  }

  async function copyConfiguration(text = configuration) {
    if (!exportReady || !text || copyPending.current) return;
    if (resetCopyTimer.current !== null) clearTimeout(resetCopyTimer.current);
    resetCopyTimer.current = null;
    const operation = ++copyGeneration.current;
    const context = copyContext;
    const isCurrent = () => mounted.current && operation === copyGeneration.current && context === copyContextRef.current;
    copyPending.current = true;
    setCopyState('pending');
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(text);
      if (!isCurrent()) return;
      setCopyState('success');
      resetCopyTimer.current = setTimeout(() => {
        if (!isCurrent()) return;
        resetCopyTimer.current = null;
        setCopyState('idle');
      }, 1800);
    } catch {
      if (isCurrent()) setCopyState('error');
    } finally {
      if (isCurrent()) copyPending.current = false;
    }
  }

  function reviewCliCheckResult() {
    const result = parseMcpCheckResult(cliCheckText);
    if (!result) {
      setCliCheckResult(null);
      setCliCheckResultInvalid(true);
      return;
    }
    setCliCheckResult(result);
    setCliCheckCopyState('');
    setCliCheckText('');
    setCliCheckResultInvalid(false);
  }

  function clearCliCheckResult() {
    setCliCheckResult(null);
    setCliCheckCopyState('');
    setCliCheckText('');
    setCliCheckResultInvalid(false);
  }

  async function copyCliCheckResult() {
    if (!cliCheckResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(cliCheckResult, null, 2));
      setCliCheckCopyState('copied');
    } catch {
      setCliCheckCopyState('failed');
    }
  }

  function downloadConfiguration() {
    if (!exportReady) return;
    const codex = target === 'codex';
    const blob = new Blob([configuration], { type: codex ? 'application/toml;charset=utf-8' : 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `threadpack-${target}-mcp.${codex ? 'toml' : 'json'}`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <details className="mcp-setup-guide">
    <summary>{t.mcpSetupTitle}</summary>
    <div className="mcp-setup-content">
      <p>{t.mcpSetupIntro}</p>
      {target === 'workbuddy' && <>
        <p className="mcp-setup-note mcp-setup-security-warning" role="note">{t.mcpSetupWorkBuddySafetyWarning}</p>
        <p className="mcp-setup-note mcp-setup-workbuddy-security-guide">{t.mcpSetupWorkBuddySecurityGuide} <a href="https://www.workbuddy.ai/docs/ide/User-guide/Security-Center" target="_blank" rel="noreferrer">{t.mcpSetupWorkBuddySecurityGuideLink}</a></p>
        <p className="mcp-setup-note mcp-setup-workbuddy-config-location">{t.mcpSetupWorkBuddyConfigLocation} <a href="https://www.workbuddy.ai/docs/enterprise/222639541654876160" target="_blank" rel="noreferrer">{t.mcpSetupWorkBuddyMcpDocsLink}</a></p>
        <label className="mcp-setup-workbuddy-confirmation"><input type="checkbox" checked={workbuddySafetyConfirmed}
          onChange={event => setWorkbuddySafetyConfirmedProjectId(event.target.checked ? projectId : '')} />{t.mcpSetupWorkBuddySafetyConfirm}</label>
      </>}
      {target !== 'codex' && <p className="mcp-setup-note mcp-setup-json-merge-notice">{t.mcpSetupJsonMergeNotice}</p>}
      {target === 'codex' && <p className="mcp-setup-note mcp-setup-toml-merge-notice">{t.mcpSetupTomlMergeNotice}</p>}
      <section className="mcp-setup-steps" aria-labelledby="mcp-setup-steps-heading">
        <h3 id="mcp-setup-steps-heading">{t.mcpSetupStepsHeading}</h3>
        <ol>
          <li>{launchMode === 'desktop' ? t.mcpSetupStepDesktop : t.mcpSetupStepInstall}</li>
          <li>{t.mcpSetupStepPaths}</li>
          <li>{t.mcpSetupStepApply}</li>
          <li>{t.mcpSetupStepCheck}</li>
        </ol>
      </section>
      <div className="mcp-setup-fields">
        <label><span>{t.mcpSetupLaunchMode}</span><select value={launchMode} onChange={event => {
          const mode = event.target.value as LaunchMode;
          selectLaunchMode(mode);
        }}>
          <option value="cli">{t.mcpSetupLaunchCli}</option>
          {(desktopLaunchAvailable || (desktopLaunchState === 'loading' && typeof getLaunchConfiguration === 'function'))
            && <option value="desktop">{t.mcpSetupLaunchDesktop}</option>}
        </select></label>
        <label><span>{t.mcpSetupClient}</span><select value={target} onChange={event => {
          setTarget(event.target.value as ClientTarget);
          setWorkbuddySafetyConfirmedProjectId('');
        }}>
          <option value="codex">Codex · config.toml</option>
          <option value="claude-code">Claude Code · .mcp.json</option>
          <option value="workbuddy">WorkBuddy · mcp.json</option>
          <option value="generic">Generic · mcpServers JSON</option>
        </select></label>
        <label><span>{launchMode === 'desktop' ? t.mcpSetupDesktopCommand : t.mcpSetupCommand}</span><input value={command} onChange={event => {
          if (launchMode === 'desktop') {
            desktopCommandEdited.current = true;
            setDesktopCommand(event.target.value);
          } else setCliCommand(event.target.value);
        }} autoComplete="off" /></label>
        <label><span>{t.mcpSetupBackup}</span><input ref={backupPathInput} value={backupPath} onChange={event => setBackupPath(event.target.value)} placeholder={t.mcpSetupBackupPlaceholder} autoComplete="off" /></label>
        <label><span>{t.mcpSetupInbox}</span><input ref={inboxPathInput} value={inboxPath} onChange={event => setInboxPath(event.target.value)} placeholder={t.mcpSetupInboxPlaceholder} autoComplete="off" /></label>
        <label><span>{t.mcpSetupConnectionLog}</span><input value={connectionLogPath} onChange={event => setConnectionLogPath(event.target.value)} placeholder={t.mcpSetupConnectionLogPlaceholder} autoComplete="off" /></label>
      </div>
      <fieldset className="mcp-setup-permissions">
        <label><input type="checkbox" checked={rememberBackupPath} onChange={event => setRememberBackupPath(event.target.checked)} />{t.mcpSetupRememberBackupPath}</label>
      </fieldset>
      <p className="mcp-setup-note">{t.mcpSetupPathNote} <code>{projectId}</code></p>
      <p className="mcp-setup-note">{t.mcpSetupSavedPathsNote}</p>
      <fieldset className="mcp-setup-permissions">
        <legend>{t.mcpSetupIdentity}</legend>
        <label><input type="checkbox" checked={authenticateClient} onChange={event => setAuthenticateClient(event.target.checked)} />{t.mcpSetupUseIdentity}</label>
      </fieldset>
      {authenticated && <div className="mcp-setup-fields">
        <label><span>{t.mcpSetupClientId}</span><input value={clientId} onChange={event => setClientId(event.target.value)} placeholder={target} autoComplete="off" /></label>
        <label><span>{t.mcpSetupRegistry}</span><input value={clientRegistryPath} onChange={event => setClientRegistryPath(event.target.value)} placeholder={t.mcpSetupRegistryPlaceholder} autoComplete="off" /></label>
        <label><span>{t.mcpSetupTokenEnv}</span><input value={clientTokenEnvironment} onChange={event => setClientTokenEnvironment(event.target.value)} autoComplete="off" /></label>
        <label><input type="checkbox" checked={embedClientToken} onChange={event => setEmbedClientToken(event.target.checked)} />{t.mcpSetupEmbedToken}</label>
        {embedClientToken && <label><span>{t.mcpSetupToken}</span><input type="password" value={clientToken} onChange={event => setClientToken(event.target.value)} autoComplete="new-password" /></label>}
        <p className="mcp-setup-note">{t.mcpSetupTokenWarning}</p>
      </div>}
      <fieldset className="mcp-setup-permissions">
        <legend>{t.mcpSetupPermissions}</legend>
        <label><input type="checkbox" checked={allowCandidates} onChange={event => setAllowCandidates(event.target.checked)} />{t.mcpSetupCandidatePermission}</label>
        <label><input type="checkbox" checked={allowTaskCoordination} onChange={event => setAllowTaskCoordination(event.target.checked)} />{t.mcpSetupTaskPermission}</label>
      </fieldset>
      {(allowCandidates || allowTaskCoordination) && <p className="mcp-setup-note">{t.mcpSetupWriteWarning}</p>}
      {typeof getLaunchConfiguration === 'function' && desktopLaunchState === 'unavailable'
        && <p className="mcp-setup-note">{t.mcpSetupLaunchUnavailable}</p>}
      <label className="mcp-setup-output-label"><span>{t.mcpSetupSnippet}</span><textarea aria-label={t.mcpSetupSnippet} aria-busy={launchMode === 'desktop' && desktopLaunchState === 'loading'} readOnly value={launchMode === 'desktop' && desktopLaunchState !== 'ready' ? '' : exportReady ? configuration : target === 'workbuddy' && ready ? t.mcpSetupWorkBuddyConfirmRequired : authenticated && !authReady ? t.mcpSetupFillAuth : launchMode === 'desktop' ? t.mcpSetupFillDesktopPaths : t.mcpSetupFillPaths} rows={target === 'codex' ? 5 : 9} /></label>
      <button className="button secondary small" data-state={copyState} aria-busy={copyState === 'pending'} disabled={!exportReady || copyState === 'pending'} onClick={() => void copyConfiguration()}><Copy size={13} />{copyState === 'pending' ? t.copying : copyState === 'success' ? t.mcpSetupCopied : copyState === 'error' ? t.copyFailed : t.mcpSetupCopy}</button>
      {target !== 'codex' && <button className="button secondary small" data-action="copy-json-merge-entry" data-state={copyState}
        aria-busy={copyState === 'pending'} disabled={!exportReady || !jsonMcpMergeEntry || copyState === 'pending'}
        onClick={() => void copyConfiguration(jsonMcpMergeEntry)}><Copy size={13} />{copyState === 'pending' ? t.copying
          : copyState === 'success' ? t.mcpSetupCopied : copyState === 'error' ? t.copyFailed : t.mcpSetupJsonCopyMergeEntry}</button>}
      <button className="button secondary small" data-action="download-mcp-config" disabled={!exportReady} onClick={downloadConfiguration}><Download size={13} />{t.mcpSetupDownload}</button>
      <label className="mcp-setup-output-label"><span>{t.mcpCheckResultLabel}</span><textarea aria-label={t.mcpCheckResultLabel}
        maxLength={64 * 1024} value={cliCheckText}
        onChange={event => { setCliCheckText(event.target.value); setCliCheckResult(null); setCliCheckResultInvalid(false); }}
        placeholder={t.mcpCheckResultPlaceholder} rows={5} /></label>
      <div className="mcp-check-result-actions">
        <button className="button secondary small" type="button" disabled={!cliCheckText.trim()} onClick={reviewCliCheckResult}>{t.mcpCheckReviewResult}</button>
        <button className="button secondary small" type="button" disabled={!cliCheckResult && !cliCheckText} onClick={clearCliCheckResult}>{t.mcpCheckClearResult}</button>
      </div>
      <p className="mcp-setup-note">{t.mcpCheckResultPrivacy}</p>
      {cliCheckResultInvalid && <p className="mcp-setup-note" role="alert">{t.mcpCheckResultInvalid}</p>}
      {cliCheckResult && <div className="mcp-check-result-summary" aria-live="polite" role={cliCheckResult.status === 'ready' ? 'status' : 'alert'}>
        <strong>{cliCheckResult.status === 'ready' ? t.mcpCheckResultReady : t.mcpCheckResultFailed.replace('{code}', cliCheckResult.code)}</strong>
        {cliCheckResult.status === 'failed' && <p>{t[mcpCheckFailureHelpKeys[cliCheckResult.code] ?? 'mcpCheckFailureGeneric']}</p>}
        {cliCheckResult.status === 'failed' && cliCheckResult.code === 'CLIENT_AUTHENTICATION_FAILED' && onOpenCredentialManager
          && <button type="button" className="button secondary small" onClick={onOpenCredentialManager}>{t.mcpCheckOpenCredentialManager}</button>}
        {cliCheckResult.status === 'failed' && mcpCheckRecoveryField(cliCheckResult.code) === 'backup'
          && <button type="button" className="button secondary small" onClick={() => backupPathInput.current?.focus()}>{t.mcpCheckOpenBackupPath}</button>}
        {cliCheckResult.status === 'failed' && mcpCheckRecoveryField(cliCheckResult.code) === 'inbox'
          && <button type="button" className="button secondary small" onClick={() => inboxPathInput.current?.focus()}>{t.mcpCheckOpenInboxPath}</button>}
        {cliCheckResult.status === 'ready' && <>
          {cliCheckResult.serverVersion && <p>{t.mcpCheckResultVersion.replace('{version}', cliCheckResult.serverVersion)}</p>}
          <p>{t.mcpCheckResultBackup.replace('{sessions}', String(cliCheckResult.sessions)).replace('{facts}', String(cliCheckResult.facts))}</p>
          <p>{t.mcpCheckResultInbox.replace('{state}', cliCheckResult.inboxState === 'valid' ? t.mcpCheckInboxValid : t.mcpCheckInboxAbsent)
            .replace('{records}', String(cliCheckResult.inboxRecords))}</p>
          <p>{t.mcpCheckResultAccess.replace('{candidates}', cliCheckResult.candidateUpdates ? t.on : t.off)
            .replace('{tasks}', cliCheckResult.taskCoordination ? t.on : t.off)}</p>
          <p>{t.mcpCheckLocalPrincipal.replace('{status}', cliCheckResult.localPrincipalStatus === 'authenticated'
            ? t.mcpCheckPrincipalAuthenticated : cliCheckResult.localPrincipalStatus === 'not-configured'
              ? t.mcpCheckPrincipalNotConfigured : t.mcpCheckPrincipalNotReported)}</p>
          <p>{t.mcpCheckLocalIdentityBoundary}</p>
          <p>{t.mcpCheckResultTools} {cliCheckResult.tools.length ? cliCheckResult.tools.join(', ') : t.mcpCheckNoKnownTools}</p>
        </>}
        <p>{t.mcpCheckResultNotConnected}</p>
        <button type="button" className="button secondary small" onClick={() => void copyCliCheckResult()}>{t.mcpCheckCopyRedactedSummary}</button>
        {cliCheckCopyState && <small role="status">{cliCheckCopyState === 'copied' ? t.mcpCheckSummaryCopied : t.mcpCheckSummaryCopyFailed}</small>}
      </div>}
      {launchMode === 'desktop' && <><button className="button secondary small" data-action="probe-desktop-mcp" data-state={desktopProbeState} aria-busy={desktopProbeState === 'checking'} disabled={!ready || authenticated || desktopProbeState === 'checking'} onClick={() => void probeDesktopConnection()}>{desktopProbeState === 'checking' ? t.mcpSetupDesktopProbeChecking : t.mcpSetupDesktopProbe}</button>
        {desktopProbeState === 'ready' && <p className="mcp-desktop-probe-status" role="status">{t.mcpSetupDesktopProbeReady.replace('{version}', desktopProbeVersion.slice(0, 16))}</p>}
        {desktopProbeState === 'failed' && <p className="mcp-desktop-probe-status" role="status">{t.mcpSetupDesktopProbeFailed}</p>}
        <label><span>{t.mcpSetupDesktopConfigPath}</span><input value={desktopConfigPath} onChange={event => setDesktopConfigPath(event.target.value)} placeholder={t.mcpSetupDesktopConfigPathPlaceholder} autoComplete="off" /></label>
        <button className="button secondary small" data-action="check-mcp-client-config" data-state={desktopConfigCheckState} aria-busy={desktopConfigCheckState === 'checking'} disabled={!ready || authenticated || desktopConfigCheckState === 'checking'} onClick={() => void checkDesktopClientConfiguration()}>{desktopConfigCheckState === 'checking' ? t.mcpSetupDesktopConfigChecking : t.mcpSetupDesktopConfigCheck}</button>
        {desktopConfigCheckState === 'ready' && <p className="mcp-desktop-probe-status" role="status">{t.mcpSetupDesktopConfigReady.replace('{summary}', desktopConfigCheckSummary)}</p>}
        {desktopConfigCheckState === 'ready' && connectionLogPath.trim() && <p className="mcp-desktop-probe-status mcp-connection-log-status" role="status">{desktopConnectionCheckSummary}</p>}
        {desktopConfigCheckState === 'failed' && <p className="mcp-desktop-probe-status" role="status">{t.mcpSetupDesktopConfigFailed}</p>}
        </>}
      {authenticated && managedMcpProbeAvailable && typeof launchConfigurationHost?.probeManagedMcpClient === 'function' && <>
        <label><span>{t.mcpSetupExpectedConfirmedFact}</span><select value={expectedConfirmedFactId}
          onChange={event => setExpectedConfirmedFactId(event.target.value)}>
          <option value="">{t.mcpSetupNoFactAssertion}</option>
          {confirmedMemoryFacts.map(fact => <option key={fact.id} value={fact.id}>{fact.category} · {fact.topic}</option>)}
        </select></label>
        <label><span>{t.mcpSetupExpectedTask}</span><select value={expectedTaskId}
          onChange={event => { setExpectedTaskId(event.target.value); if (!event.target.value) setRequireOwnedTaskClaim(false); }}>
          <option value="">{t.mcpSetupNoTaskAssertion}</option>
          {confirmedMemoryTasks.map(task => <option key={task.id} value={task.id}>task · {task.topic} · {task.taskState ?? 'unclear'}</option>)}
        </select></label>
        <label><input type="checkbox" checked={requireOwnedTaskClaim} disabled={!expectedTaskId}
          onChange={event => setRequireOwnedTaskClaim(event.target.checked)} /> {t.mcpSetupRequireOwnedTaskClaim}</label>
        {expectedTaskId && <button className="button secondary small" data-action="forget-task-anchor-cursor"
          disabled={!ready || desktopAuthProbeState === 'checking'} onClick={forgetManagedTaskFingerprint}>{t.mcpSetupTaskFingerprintForget}</button>}
        {desktopAuthTaskFingerprintCursorState && <p className="mcp-desktop-probe-status mcp-task-cursor-status" role="status">{desktopAuthTaskFingerprintCursorState === 'cleared'
          ? t.mcpSetupTaskFingerprintForgotten : t.mcpSetupTaskFingerprintForgetFailed}</p>}
        <button className="button secondary small" data-action="probe-managed-mcp-client" data-state={desktopAuthProbeState}
          aria-busy={desktopAuthProbeState === 'checking'} disabled={!ready || desktopAuthProbeState === 'checking'}
          onClick={() => void probeManagedClient()}>{desktopAuthProbeState === 'checking' ? t.mcpSetupDesktopAuthProbeChecking : t.mcpSetupDesktopAuthProbe}</button>
        {desktopAuthProbeState === 'ready' && <p className="mcp-desktop-probe-status" role="status">{t.mcpSetupDesktopAuthProbeReady
          .replace('{version}', desktopAuthProbeVersion.slice(0, 16))
          .replace('{change}', desktopAuthProbeChanged === null ? t.mcpSetupSnapshotInitial
            : desktopAuthProbeChanged ? t.mcpSetupSnapshotAdvanced : t.mcpSetupSnapshotUnchanged)
          .replace('{fact}', expectedConfirmedFactId ? t.mcpSetupFactPresent : t.mcpSetupFactNotRequested)
          .replace('{task}', expectedTaskId
            ? (requireOwnedTaskClaim ? t.mcpSetupTaskClaimOwned : t.mcpSetupTaskPresent)
              + ' · ' + (desktopAuthTaskFingerprint
                ? t.mcpSetupTaskFingerprint.replace('{fingerprint}', desktopAuthTaskFingerprint) : t.mcpSetupTaskNoAnchor)
              + (desktopAuthTaskFingerprintComparison === 'first' ? ' · ' + t.mcpSetupTaskFingerprintFirst
                : desktopAuthTaskFingerprintComparison === 'same' ? ' · ' + t.mcpSetupTaskFingerprintSame
                  : desktopAuthTaskFingerprintComparison === 'changed' ? ' · ' + t.mcpSetupTaskFingerprintChanged : '')
            : t.mcpSetupTaskNotRequested)}</p>}
        {desktopAuthProbeState === 'failed' && <p className="mcp-desktop-probe-status" role="status">{desktopAuthProbeFailureCode
          ? t.mcpSetupDesktopAuthProbeFailedCode.replace('{code}', desktopAuthProbeFailureCode)
          : t.mcpSetupDesktopAuthProbeFailed}</p>}
      </>}
      <p className="mcp-setup-note"><ExternalLink size={12} /> {t.mcpSetupUnverified}</p>
      <McpConnectionLogPanel t={t} lang={lang} />
    </div>
  </details>;
}
