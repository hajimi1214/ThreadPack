import { runMcpServer } from '../cli/mcp-server';
import { runMcpClientCommand } from '../cli/mcp-client-registry';

declare const __THREADPACK_VERSION__: string;

async function runPackagedMcpCommand(): Promise<void> {
  const arguments_ = process.argv[2] === 'mcp' ? process.argv.slice(3) : process.argv.slice(2);
  if (arguments_[0] === 'mcp-client') {
    if (arguments_[1] !== 'probe') throw new Error('The packaged MCP entry only supports the read-only client probe command.');
    await runMcpClientCommand(arguments_.slice(1));
    return;
  }
  await runMcpServer(arguments_, __THREADPACK_VERSION__);
}

void runPackagedMcpCommand().catch(failure => {
  const message = failure instanceof Error ? failure.message : 'ThreadPack MCP server failed to start.';
  process.stderr.write('ThreadPack: ' + message + '\n');
  process.exitCode = 1;
});
