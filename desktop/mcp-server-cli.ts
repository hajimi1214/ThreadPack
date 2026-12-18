import { runMcpServer } from '../cli/mcp-server';

declare const __THREADPACK_VERSION__: string;

void runMcpServer(process.argv.slice(2), __THREADPACK_VERSION__).catch(failure => {
  const message = failure instanceof Error ? failure.message : 'ThreadPack MCP server failed to start.';
  process.stderr.write('ThreadPack: ' + message + '\n');
  process.exitCode = 1;
});
