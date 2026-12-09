export type McpClientOperation = 'issue' | 'list' | 'rotate' | 'revoke';
export type McpCommandShell = 'powershell' | 'posix';

export interface McpClientCommandInput {
  operation: McpClientOperation;
  shell: McpCommandShell;
  executable: string;
  prefixArgs?: readonly string[];
  registryPath: string;
  clientId: string;
  projectId: string;
  allowCandidateUpdates: boolean;
  allowTaskCoordination: boolean;
}

export type McpClientCommandError = 'missing-command' | 'missing-registry' | 'invalid-client-id'
  | 'invalid-project-id' | 'unsupported-input' | 'registry-is-directory';

export type McpClientCommandResult = {
  ok: true;
  executable: string;
  args: string[];
  argvJson: string;
  shellText: string | null;
  shellFallback: boolean;
} | { ok: false; reason: McpClientCommandError };

const CLIENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const UNSUPPORTED_INPUT = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
// PowerShell can hand .cmd/.bat shims to cmd.exe, which parses arguments again.
// Use a conservative text format; preserve other valid inputs only in argv JSON.
const POWERSHELL_TEXT = /^[\p{L}\p{N} _.:/\\=-]+$/u;
const OPERATIONS: readonly string[] = ['issue', 'list', 'rotate', 'revoke'];
const SHELLS: readonly string[] = ['powershell', 'posix'];

export function isValidMcpBundlePath(value: string): boolean {
  return value.length > 0 && value.length <= 4096 && !!value.trim()
    && !value.trimStart().startsWith('-') && !UNSUPPORTED_INPUT.test(value);
}

function posixArgument(value: string): string {
  return `'${value.replaceAll("'", "'\"'\"'")}'`;
}

export function renderMcpShellCommand(executable: string, args: readonly string[], shell: McpCommandShell) {
  const values = [executable, ...args];
  const shellFallback = shell === 'powershell' && !values.every(value => POWERSHELL_TEXT.test(value));
  const shellText = shellFallback ? null : shell === 'powershell'
    ? `& ${values.map(value => `'${value}'`).join(' ')}`
    : values.map(posixArgument).join(' ');
  return { shellText, shellFallback };
}

export function buildMcpClientCommand(input: McpClientCommandInput): McpClientCommandResult {
  const { executable, registryPath, clientId, projectId } = input;
  const prefixArgs = input.prefixArgs ?? [];
  if (!executable.trim()) return { ok: false, reason: 'missing-command' };
  if (!registryPath.trim()) return { ok: false, reason: 'missing-registry' };
  if (!OPERATIONS.includes(input.operation) || !SHELLS.includes(input.shell)
    || (prefixArgs.length > 0 && (prefixArgs.length !== 1 || !isValidMcpBundlePath(prefixArgs[0])))
    || [executable, registryPath, clientId, projectId, ...prefixArgs]
      .some(value => value.length > 4096 || UNSUPPORTED_INPUT.test(value))) {
    return { ok: false, reason: 'unsupported-input' };
  }
  if (!PROJECT_ID.test(projectId)) return { ok: false, reason: 'invalid-project-id' };
  if (input.operation !== 'list' && !CLIENT_ID.test(clientId)) return { ok: false, reason: 'invalid-client-id' };
  if (/[\\/]$/u.test(registryPath)) return { ok: false, reason: 'registry-is-directory' };

  const args = [...prefixArgs, 'mcp-client', input.operation, `--registry=${registryPath}`, '--project-id', projectId];
  if (input.operation !== 'list') args.push('--id', clientId);
  if (input.operation === 'issue') {
    if (input.allowCandidateUpdates) args.push('--allow-candidate-updates');
    if (input.allowTaskCoordination) args.push('--allow-task-coordination');
  }
  const { shellText, shellFallback } = renderMcpShellCommand(executable, args, input.shell);
  return { ok: true, executable, args, argvJson: JSON.stringify({ executable, args }, null, 2), shellText, shellFallback };
}
