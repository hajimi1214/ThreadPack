import { renderMcpShellCommand } from './mcp-client-command';
import type { McpCommandShell } from './mcp-client-command';

export function buildMcpCheckCommand(executable: string, configuredArgs: readonly string[], shell: McpCommandShell) {
  const args = configuredArgs[0] === 'mcp'
    ? ['mcp', '--check', ...configuredArgs.slice(1)]
    : [...configuredArgs, '--check'];
  const { shellText, shellFallback } = renderMcpShellCommand(executable, args, shell);
  return { args, argvJson: JSON.stringify({ executable, args }, null, 2), shellText, shellFallback };
}
