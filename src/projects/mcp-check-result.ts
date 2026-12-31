const knownTools = new Set([
  'threadpack_project_claim_history', 'threadpack_project_claim_task', 'threadpack_project_context',
  'threadpack_project_submit_task_result', 'threadpack_project_submit_update', 'threadpack_project_task_context',
  'threadpack_project_tasks', 'threadpack_project_update_history', 'threadpack_project_update_status',
]);
const failureCodes = new Set([
  'FILE_NOT_FOUND', 'BACKUP_NOT_FOUND', 'FILE_ACCESS_DENIED', 'PROJECT_SCOPE_MISMATCH', 'CLIENT_AUTHENTICATION_FAILED',
  'INVALID_UPDATE_INBOX', 'INVALID_PROJECT_BACKUP', 'MISSING_BACKUP_ARGUMENT', 'CHECK_FAILED',
]);

export type McpCheckResult =
  | { status: 'ready'; serverVersion: string | null; sessions: number; facts: number; inboxState: 'absent' | 'valid';
      inboxRecords: number; candidateUpdates: boolean; taskCoordination: boolean;
      localPrincipalStatus: 'authenticated' | 'not-configured' | 'not-reported'; tools: string[] }
  | { status: 'failed'; code: string };

export function mcpCheckRecoveryField(code: string): 'backup' | 'inbox' | null {
  if (code === 'BACKUP_NOT_FOUND') return 'backup';
  if (code === 'INVALID_UPDATE_INBOX') return 'inbox';
  if (code === 'PROJECT_SCOPE_MISMATCH' || code === 'INVALID_PROJECT_BACKUP' || code === 'MISSING_BACKUP_ARGUMENT') return 'backup';
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000;
}

export function parseMcpCheckResult(text: string): McpCheckResult | null {
  if (!text.trim() || text.length > 64 * 1024) return null;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return null; }
  if (!isRecord(value) || value.transport !== 'stdio') return null;
  if (value.status === 'failed') {
    const diagnostic = value.diagnostic;
    const code = isRecord(diagnostic) && typeof diagnostic.code === 'string' && failureCodes.has(diagnostic.code)
      ? diagnostic.code : 'CHECK_FAILED';
    return { status: 'failed', code };
  }
  if (value.status !== 'ready' || !isRecord(value.backup) || value.backup.valid !== true
    || !isCount(value.backup.sessions) || !isCount(value.backup.facts)
    || !isRecord(value.inbox) || !['absent', 'valid'].includes(String(value.inbox.state))
    || !isCount(value.inbox.records) || !isRecord(value.access)
    || typeof value.access.candidateUpdates !== 'boolean' || typeof value.access.taskCoordination !== 'boolean'
    || !Array.isArray(value.tools) || value.tools.length > 32) return null;

  const serverVersion = typeof value.serverVersion === 'string' && /^[A-Za-z0-9.+_-]{1,64}$/.test(value.serverVersion)
    ? value.serverVersion : null;
  const localPrincipalStatus = typeof value.access.localClientPrincipalAuthenticated === 'boolean'
    ? value.access.localClientPrincipalAuthenticated ? 'authenticated' : 'not-configured' : 'not-reported';
  const tools = [...new Set(value.tools.filter((tool): tool is string => typeof tool === 'string' && knownTools.has(tool)))];
  return {
    status: 'ready', serverVersion, sessions: value.backup.sessions, facts: value.backup.facts,
    inboxState: value.inbox.state as 'absent' | 'valid', inboxRecords: value.inbox.records,
    candidateUpdates: value.access.candidateUpdates, taskCoordination: value.access.taskCoordination,
    localPrincipalStatus, tools,
  };
}
