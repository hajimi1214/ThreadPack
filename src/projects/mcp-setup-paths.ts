export interface McpSetupPaths {
  backupPath?: string;
  desktopConfigPath: string;
  connectionLogPath: string;
  rememberBackupPath?: boolean;
}

export interface McpSetupPathStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}

const storagePrefix = 'threadpack.mcp-setup-paths.v1:';
const clientTargetStoragePrefix = 'threadpack.mcp-setup-target.v1:';
const launchModeStoragePrefix = 'threadpack.mcp-setup-launch-mode.v1:';
const taskFingerprintStoragePrefix = encodeURIComponent('threadpack:mcp-task-anchor:v1') + ':';
const probeBaselineStoragePrefix = 'threadpack:mcp-probe:v1:';
const maxStoredPathLength = 32_767;
const clientTargets = new Set(['codex', 'claude-code', 'workbuddy', 'generic']);

export type McpSetupClientTarget = 'codex' | 'claude-code' | 'workbuddy' | 'generic';
export type McpSetupLaunchMode = 'cli' | 'desktop';

export function emptyMcpSetupPaths(): McpSetupPaths {
  return { backupPath: '', desktopConfigPath: '', connectionLogPath: '', rememberBackupPath: false };
}

function storedPath(value: unknown): string {
  return typeof value === 'string' && value.length <= maxStoredPathLength && !value.includes('\0') ? value : '';
}

function keyForProject(projectId: string, clientTarget: string): string {
  return storagePrefix + encodeURIComponent(projectId) + ':' + encodeURIComponent(clientTarget);
}

function targetKeyForProject(projectId: string): string {
  return clientTargetStoragePrefix + encodeURIComponent(projectId);
}

function launchModeKeyForProject(projectId: string, clientTarget: string): string {
  return launchModeStoragePrefix + encodeURIComponent(projectId) + ':' + encodeURIComponent(clientTarget);
}

export function managedTaskFingerprintKey(projectId: string, clientId: string, taskId: string): string {
  return taskFingerprintStoragePrefix + [projectId, clientId, taskId].map(encodeURIComponent).join(':');
}

export function managedProbeBaselineKey(projectId: string, clientId: string): string {
  return probeBaselineStoragePrefix + projectId + ':' + clientId;
}

export function readMcpSetupClientTarget(storage: McpSetupPathStorage, projectId: string): McpSetupClientTarget | undefined {
  if (!projectId) return undefined;
  try {
    const value = storage.getItem(targetKeyForProject(projectId));
    return value && clientTargets.has(value) ? value as McpSetupClientTarget : undefined;
  } catch {
    return undefined;
  }
}

export function writeMcpSetupClientTarget(storage: McpSetupPathStorage, projectId: string, target: McpSetupClientTarget): void {
  if (!projectId || !clientTargets.has(target)) return;
  try { storage.setItem(targetKeyForProject(projectId), target); }
  catch { }
}

export function readMcpSetupLaunchMode(storage: McpSetupPathStorage, projectId: string, clientTarget: string): McpSetupLaunchMode | undefined {
  if (!projectId || !clientTarget) return undefined;
  try {
    const value = storage.getItem(launchModeKeyForProject(projectId, clientTarget));
    return value === 'cli' || value === 'desktop' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function writeMcpSetupLaunchMode(storage: McpSetupPathStorage, projectId: string, clientTarget: string, launchMode: McpSetupLaunchMode): void {
  if (!projectId || !clientTarget) return;
  try { storage.setItem(launchModeKeyForProject(projectId, clientTarget), launchMode); }
  catch { }
}

export function clearMcpSetupProjectPreferences(storage: McpSetupPathStorage, projectId: string): void {
  if (!projectId) return;
  for (const clientTarget of clientTargets) {
    try { storage.removeItem(keyForProject(projectId, clientTarget)); }
    catch { }
    try { storage.removeItem(launchModeKeyForProject(projectId, clientTarget)); }
    catch { }
  }
  try { storage.removeItem(targetKeyForProject(projectId)); }
  catch { }
  const taskPrefix = taskFingerprintStoragePrefix + encodeURIComponent(projectId) + ':';
  const projectKeys: string[] = [];
  try {
    for (let index = 0; index < (storage.length ?? 0); index++) {
      const key = storage.key?.(index);
      if (key && (key.startsWith(taskPrefix) || (key.startsWith(probeBaselineStoragePrefix)
        && key.slice(probeBaselineStoragePrefix.length, key.lastIndexOf(':')) === projectId))) projectKeys.push(key);
    }
  } catch {
  }
  for (const key of projectKeys) {
    try { storage.removeItem(key); }
    catch { }
  }
}

export function readMcpSetupPaths(storage: McpSetupPathStorage, projectId: string, clientTarget: string): McpSetupPaths {
  if (!projectId || !clientTarget) return emptyMcpSetupPaths();
  try {
    const value = storage.getItem(keyForProject(projectId, clientTarget));
    if (!value) return emptyMcpSetupPaths();
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyMcpSetupPaths();
    const record = parsed as Record<string, unknown>;
    const rememberBackupPath = record.rememberBackupPath === true;
    return {
      backupPath: rememberBackupPath ? storedPath(record.backupPath) : '',
      desktopConfigPath: storedPath(record.desktopConfigPath),
      connectionLogPath: storedPath(record.connectionLogPath),
      rememberBackupPath,
    };
  } catch {
    return emptyMcpSetupPaths();
  }
}

export function writeMcpSetupPaths(storage: McpSetupPathStorage, projectId: string, clientTarget: string, paths: McpSetupPaths): void {
  if (!projectId || !clientTarget) return;
  const value = {
    desktopConfigPath: storedPath(paths.desktopConfigPath),
    connectionLogPath: storedPath(paths.connectionLogPath),
    ...(paths.rememberBackupPath ? { rememberBackupPath: true, backupPath: storedPath(paths.backupPath) } : {}),
  };
  const key = keyForProject(projectId, clientTarget);
  try {
    if (!value.desktopConfigPath && !value.connectionLogPath && !paths.rememberBackupPath) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
  }
}
