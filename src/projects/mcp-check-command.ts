import { renderMcpShellCommand } from './mcp-client-command';
import type { McpCommandShell } from './mcp-client-command';

export function buildMcpCheckCommand(executable: string, configuredArgs: readonly string[], shell: McpCommandShell,
  prefixArgs: readonly string[] = []) {
  const args = [...prefixArgs, ...configuredArgs];
  if (configuredArgs[0] === 'mcp') args.splice(prefixArgs.length + 1, 0, '--check');
  else args.push('--check');
  const { shellText, shellFallback } = renderMcpShellCommand(executable, args, shell);
  return { args, argvJson: JSON.stringify({ executable, args }, null, 2), shellText, shellFallback };
}
