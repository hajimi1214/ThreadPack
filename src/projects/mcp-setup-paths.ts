export interface McpSetupPaths {
  desktopConfigPath: string;
  connectionLogPath: string;
}

export interface McpSetupPathStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const storagePrefix = 'threadpack.mcp-setup-paths.v1:';
const maxStoredPathLength = 32_767;

export function emptyMcpSetupPaths(): McpSetupPaths {
  return { desktopConfigPath: '', connectionLogPath: '' };
}

function storedPath(value: unknown): string {
  return typeof value === 'string' && value.length <= maxStoredPathLength && !value.includes('\0') ? value : '';
}

function keyForProject(projectId: string, clientTarget: string): string {
  return storagePrefix + encodeURIComponent(projectId) + ':' + encodeURIComponent(clientTarget);
}

export function readMcpSetupPaths(storage: McpSetupPathStorage, projectId: string, clientTarget: string): McpSetupPaths {
  if (!projectId || !clientTarget) return emptyMcpSetupPaths();
  try {
    const value = storage.getItem(keyForProject(projectId, clientTarget));
    if (!value) return emptyMcpSetupPaths();
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyMcpSetupPaths();
    const record = parsed as Record<string, unknown>;
    return { desktopConfigPath: storedPath(record.desktopConfigPath), connectionLogPath: storedPath(record.connectionLogPath) };
  } catch {
    return emptyMcpSetupPaths();
  }
}

export function writeMcpSetupPaths(storage: McpSetupPathStorage, projectId: string, clientTarget: string, paths: McpSetupPaths): void {
  if (!projectId || !clientTarget) return;
  const value = { desktopConfigPath: storedPath(paths.desktopConfigPath), connectionLogPath: storedPath(paths.connectionLogPath) };
  const key = keyForProject(projectId, clientTarget);
  try {
    if (!value.desktopConfigPath && !value.connectionLogPath) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
  }
}
