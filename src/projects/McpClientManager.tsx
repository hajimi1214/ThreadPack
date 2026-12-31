import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, RefreshCw, RotateCw, Trash2 } from 'lucide-react';
import type { TranslationKey } from '../i18n';
import type { Lang } from '../i18n';

interface ClientPermissions {
  readProject: true;
  candidateUpdates: boolean;
  taskCoordination: boolean;
}

interface ManagedClient {
  maskedId: string;
  projectId: string;
  permissions: ClientPermissions;
  createdAt: number;
  updatedAt: number;
  revokedAt: number | null;
  clientHandle: string;
}

interface ManagementResult {
  status: string;
  clients?: unknown[];
  client?: unknown;
  clientHandle?: string;
  registryHandle?: string;
  maskedId?: string;
  revokedAt?: number;
}

interface ManagementHost {
  getManagementCapability: () => Promise<{ status: string; nativeSecretDeliveryAvailable?: boolean }>;
  listProjectClients: (projectId: string) => Promise<ManagementResult>;
  issueProjectClient: (projectId: string, registryHandle: string, id: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<ManagementResult>;
  rotateProjectClient: (projectId: string, clientHandle: string) => Promise<ManagementResult>;
  updateProjectClientPermissions: (projectId: string, clientHandle: string, candidateUpdates: boolean, taskCoordination: boolean) => Promise<ManagementResult>;
  revokeProjectClient: (projectId: string, clientHandle: string) => Promise<ManagementResult>;
  setManagementLocale: (locale: Lang) => Promise<unknown>;
}

type RuntimeState = 'checking' | 'unavailable' | 'disabled' | 'ready';
type PermissionDraft = Pick<ClientPermissions, 'candidateUpdates' | 'taskCoordination'>;

interface Props {
  projectId: string;
  t: Record<TranslationKey, string>;
  lang: Lang;
  openRequest?: { projectId: string; requestId: number } | null;
  onOpenRequestHandled?: () => void;
}

function getManagementHost(): Partial<ManagementHost> | null {
  if (typeof window === 'undefined') return null;
  return (window as Window & { threadpackHost?: Partial<ManagementHost> }).threadpackHost ?? null;
}

function isMaskedId(value: unknown): value is string {
  return value === '••••' || typeof value === 'string'
    && value.length === 8 && value.slice(2, 6) === '••••';
}

function toManagedClient(value: unknown, projectId: string): ManagedClient | null {
  if (!value || typeof value !== 'object') return null;
  const client = value as Partial<ManagedClient>;
  const permissions = client.permissions;
  const createdAt = client.createdAt;
  const updatedAt = client.updatedAt;
  const revokedAt = client.revokedAt;
  if (!isMaskedId(client.maskedId) || client.projectId !== projectId
    || permissions?.readProject !== true
    || typeof permissions.candidateUpdates !== 'boolean'
    || typeof permissions.taskCoordination !== 'boolean'
    || typeof createdAt !== 'number' || !Number.isSafeInteger(createdAt)
    || typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt)
    || !(revokedAt === null || typeof revokedAt === 'number' && Number.isSafeInteger(revokedAt))
    || typeof client.clientHandle !== 'string' || !client.clientHandle) return null;
  return {
    maskedId: client.maskedId,
    projectId: client.projectId,
    permissions: {
      readProject: true,
      candidateUpdates: permissions.candidateUpdates,
      taskCoordination: permissions.taskCoordination,
    },
    createdAt,
    updatedAt,
    revokedAt,
    clientHandle: client.clientHandle,
  };
}

export default function McpClientManager({ projectId, t, lang, openRequest, onOpenRequestHandled }: Props) {
  const detailsElement = useRef<HTMLDetailsElement>(null);
  const handledOpenRequest = useRef(0);
  const [runtime, setRuntime] = useState<RuntimeState>('checking');
  const [canIssueSecrets, setCanIssueSecrets] = useState(false);
  const [registryHandle, setRegistryHandle] = useState<string | null>(null);
  const [clients, setClients] = useState<ManagedClient[]>([]);
  const [clientId, setClientId] = useState('workbuddy');
  const [candidateUpdates, setCandidateUpdates] = useState(false);
  const [taskCoordination, setTaskCoordination] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, PermissionDraft>>({});
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<TranslationKey | ''>('');

  useEffect(() => {
    let active = true;
    const host = getManagementHost();
    if (!host) {
      setRuntime('unavailable');
      return () => { active = false; };
    }
    if (typeof host.getManagementCapability !== 'function') {
      setRuntime('disabled');
      return () => { active = false; };
    }
    void (async () => {
      try {
        if (typeof host.setManagementLocale === 'function') await host.setManagementLocale(lang).catch(() => undefined);
        const capability = await host.getManagementCapability!();
        if (!active) return;
        if (capability.status !== 'available') {
          setRuntime('disabled');
          return;
        }
        setCanIssueSecrets(capability.nativeSecretDeliveryAvailable === true);
        setRuntime('ready');
      } catch {
        if (active) setRuntime('disabled');
      }
    })();
    return () => { active = false; };
  }, [lang]);

  useEffect(() => {
    if (!openRequest || openRequest.projectId !== projectId || openRequest.requestId <= handledOpenRequest.current) return;
    handledOpenRequest.current = openRequest.requestId;
    const details = detailsElement.current;
    if (details) {
      details.open = true;
      details.scrollIntoView({ behavior: 'smooth', block: 'center' });
      details.querySelector('summary')?.focus({ preventScroll: true });
    }
    onOpenRequestHandled?.();
  }, [onOpenRequestHandled, openRequest, projectId]);

  function requireReselection() {
    setRegistryHandle(null);
    setClients([]);
    setDrafts({});
    setClientId('');
    setMessage('mcpManagerRefreshRequired');
  }

  async function selectRegistry() {
    const host = getManagementHost();
    if (!host || typeof host.listProjectClients !== 'function' || busy) return;
    setBusy('registry');
    setRegistryHandle(null);
    setClients([]);
    setDrafts({});
    setMessage('');
    try {
      const result = await host.listProjectClients(projectId);
      if (result.status === 'cancelled') {
        setMessage('mcpManagerRegistryCancelled');
        return;
      }
      if (result.status !== 'selected' || !Array.isArray(result.clients)
        || typeof result.registryHandle !== 'string' || !result.registryHandle) {
        setMessage('mcpManagerRegistryFailed');
        return;
      }
      const listedClients = result.clients.map(client => toManagedClient(client, projectId));
      if (listedClients.some(client => client === null)) {
        setMessage('mcpManagerRegistryFailed');
        return;
      }
      setClients(listedClients as ManagedClient[]);
      setRegistryHandle(result.registryHandle);
      setMessage('mcpManagerRegistryLoaded');
    } catch {
      setMessage('mcpManagerRegistryFailed');
    } finally {
      setBusy('');
    }
  }

  async function issueClient() {
    const host = getManagementHost();
    const id = clientId.trim();
    if (!host || typeof host.issueProjectClient !== 'function' || !registryHandle
      || !canIssueSecrets || !id || busy) return;
    setBusy('issue');
    setMessage('');
    try {
      const result = await host.issueProjectClient(projectId, registryHandle, id, candidateUpdates, taskCoordination);
      if (result.status === 'OUTCOME_UNKNOWN') {
        requireReselection();
        return;
      }
      if (result.status === 'cancelled') {
        if (typeof result.registryHandle !== 'string' || !result.registryHandle) {
          requireReselection();
          return;
        }
        setRegistryHandle(result.registryHandle);
        setMessage('mcpManagerIssueCancelled');
        return;
      }
      const issuedClient = result.status === 'issued' ? toManagedClient(result.client, projectId) : null;
      if (!issuedClient || typeof result.registryHandle !== 'string' || !result.registryHandle) {
        requireReselection();
        return;
      }
      setRegistryHandle(result.registryHandle);
      setClients(current => [...current, issuedClient]);
      setClientId('');
      setMessage('mcpManagerIssued');
    } catch {
      requireReselection();
    } finally {
      setBusy('');
    }
  }

  function replaceClient(oldHandle: string, nextClient: ManagedClient) {
    setClients(current => current.map(client => client.clientHandle === oldHandle ? nextClient : client));
    setDrafts(current => {
      const next = { ...current };
      delete next[oldHandle];
      return next;
    });
  }

  function refreshClientHandle(oldHandle: string, nextHandle: unknown) {
    if (typeof nextHandle !== 'string' || !nextHandle) {
      requireReselection();
      return false;
    }
    const client = clients.find(item => item.clientHandle === oldHandle);
    if (!client) {
      requireReselection();
      return false;
    }
    replaceClient(oldHandle, { ...client, clientHandle: nextHandle });
    return true;
  }

  async function savePermissions(client: ManagedClient) {
    const host = getManagementHost();
    if (!host || typeof host.updateProjectClientPermissions !== 'function' || busy) return;
    const draft = drafts[client.clientHandle] ?? {
      candidateUpdates: client.permissions.candidateUpdates,
      taskCoordination: client.permissions.taskCoordination,
    };
    setBusy('permissions');
    setMessage('');
    try {
      const result = await host.updateProjectClientPermissions(projectId, client.clientHandle,
        draft.candidateUpdates, draft.taskCoordination);
      if (result.status === 'OUTCOME_UNKNOWN') {
        requireReselection();
        return;
      }
      if (result.status === 'cancelled') {
        if (refreshClientHandle(client.clientHandle, result.clientHandle)) setMessage('mcpManagerOperationCancelled');
        return;
      }
      const updatedClient = result.status === 'updated' ? toManagedClient(result.client, projectId) : null;
      if (!updatedClient) {
        requireReselection();
        return;
      }
      replaceClient(client.clientHandle, updatedClient);
      setMessage('mcpManagerPermissionsSaved');
    } catch {
      requireReselection();
    } finally {
      setBusy('');
    }
  }

  async function rotateClient(client: ManagedClient) {
    const host = getManagementHost();
    if (!host || typeof host.rotateProjectClient !== 'function' || busy || !canIssueSecrets) return;
    setBusy('rotate');
    setMessage('');
    try {
      const result = await host.rotateProjectClient(projectId, client.clientHandle);
      if (result.status === 'OUTCOME_UNKNOWN') {
        requireReselection();
        return;
      }
      if (result.status === 'cancelled') {
        if (refreshClientHandle(client.clientHandle, result.clientHandle)) setMessage('mcpManagerOperationCancelled');
        return;
      }
      const rotatedClient = result.status === 'rotated' ? toManagedClient(result.client, projectId) : null;
      if (!rotatedClient) {
        requireReselection();
        return;
      }
      replaceClient(client.clientHandle, rotatedClient);
      setMessage('mcpManagerRotated');
    } catch {
      requireReselection();
    } finally {
      setBusy('');
    }
  }

  async function revokeClient(client: ManagedClient) {
    const host = getManagementHost();
    if (!host || typeof host.revokeProjectClient !== 'function' || busy) return;
    setBusy('revoke');
    setMessage('');
    try {
      const result = await host.revokeProjectClient(projectId, client.clientHandle);
      if (result.status === 'OUTCOME_UNKNOWN') {
        requireReselection();
        return;
      }
      if (result.status === 'cancelled') {
        if (refreshClientHandle(client.clientHandle, result.clientHandle)) setMessage('mcpManagerOperationCancelled');
        return;
      }
      if (result.status !== 'revoked' || result.maskedId !== client.maskedId
        || !Number.isSafeInteger(result.revokedAt)) {
        requireReselection();
        return;
      }
      setClients(current => current.map(item => item.clientHandle === client.clientHandle
        ? { ...item, revokedAt: result.revokedAt! } : item));
      setMessage('mcpManagerRevoked');
    } catch {
      requireReselection();
    } finally {
      setBusy('');
    }
  }

  const working = !!busy;
  return <details ref={detailsElement} className="mcp-setup-guide mcp-client-manager">
    <summary>{t.mcpManagerTitle}</summary>
    <div className="mcp-setup-content">
      <p>{t.mcpManagerIntro}</p>
      <p className="mcp-setup-note mcp-setup-security-warning" role="note">{t.mcpManagerSecurityBoundary}</p>
      {runtime === 'checking' && <p role="status">{t.mcpManagerChecking}</p>}
      {runtime === 'unavailable' && <p role="status">{t.mcpManagerUnavailable}</p>}
      {runtime === 'disabled' && <p role="status">{t.mcpManagerCapabilityUnavailable}</p>}
      {runtime === 'ready' && <div className="mcp-setup-fields">
        <label><span>{t.mcpManagerClientId}</span><input autoComplete="off" maxLength={64}
          value={clientId} onChange={event => setClientId(event.target.value)} /></label>
        <p>{t.mcpManagerReadAccess}</p>
      </div>}
      {runtime === 'ready' && <fieldset className="mcp-setup-permissions" disabled={working || !registryHandle || !canIssueSecrets}>
        <legend>{t.mcpSetupPermissions}</legend>
        <label><input type="checkbox" checked={candidateUpdates} onChange={event => setCandidateUpdates(event.target.checked)} />
          <span>{t.mcpManagerCandidatePermission}</span></label>
        <label><input type="checkbox" checked={taskCoordination} onChange={event => setTaskCoordination(event.target.checked)} />
          <span>{t.mcpManagerTaskPermission}</span></label>
      </fieldset>}
      {runtime === 'ready' && !canIssueSecrets && <p>{t.mcpManagerNativeDeliveryUnavailable}</p>}
      {runtime === 'ready' && <div className="mcp-setup-fields">
        <button className="button secondary small" type="button" disabled={working}
          onClick={() => void selectRegistry()}><RefreshCw size={13} />{t.mcpManagerSelectRegistry}</button>
        <button className="button primary small" type="button" disabled={working || !registryHandle || !clientId.trim() || !canIssueSecrets}
          onClick={() => void issueClient()}><Check size={13} />{t.mcpManagerIssue}</button>
      </div>}
      {!!busy && <p role="status"><LoaderCircle size={13} />{t.mcpManagerWorking}</p>}
      {!!message && <p role="status" aria-live="polite">{t[message]}</p>}
      {runtime === 'ready' && registryHandle && clients.length === 0 && <p>{t.mcpManagerNoClients}</p>}
      {clients.map(client => {
        const draft = drafts[client.clientHandle] ?? {
          candidateUpdates: client.permissions.candidateUpdates,
          taskCoordination: client.permissions.taskCoordination,
        };
        const revoked = client.revokedAt !== null;
        const permissionsChanged = draft.candidateUpdates !== client.permissions.candidateUpdates
          || draft.taskCoordination !== client.permissions.taskCoordination;
        return <article className="project-update-item mcp-client-item" key={client.clientHandle}>
          <div><strong>{client.maskedId}</strong><small>{revoked ? t.mcpManagerClientRevoked : t.mcpManagerActive}</small>
            <fieldset className="mcp-setup-permissions" disabled={working || revoked}>
              <legend>{t.mcpSetupPermissions}</legend>
              <label><input type="checkbox" checked={draft.candidateUpdates} onChange={event => setDrafts(current => ({
                ...current, [client.clientHandle]: { ...draft, candidateUpdates: event.target.checked },
              }))} /><span>{t.mcpManagerCandidatePermission}</span></label>
              <label><input type="checkbox" checked={draft.taskCoordination} onChange={event => setDrafts(current => ({
                ...current, [client.clientHandle]: { ...draft, taskCoordination: event.target.checked },
              }))} /><span>{t.mcpManagerTaskPermission}</span></label>
            </fieldset>
          </div>
          <div>
            <button className="text-button" type="button" disabled={working || revoked || !permissionsChanged}
              onClick={() => void savePermissions(client)}>{t.mcpManagerSavePermissions}</button>
            <button className="text-button" type="button" disabled={working || revoked || !canIssueSecrets}
              onClick={() => void rotateClient(client)}><RotateCw size={12} />{t.mcpManagerRotate}</button>
            <button className="text-button danger-text" type="button" disabled={working || revoked}
              onClick={() => void revokeClient(client)}><Trash2 size={12} />{t.mcpManagerRevoke}</button>
          </div>
        </article>;
      })}
    </div>
  </details>;
}
