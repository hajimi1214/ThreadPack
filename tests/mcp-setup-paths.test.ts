import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyMcpSetupPaths, readMcpSetupPaths, writeMcpSetupPaths } from '../src/projects/mcp-setup-paths';

function memoryStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
}

test('MCP setup paths persist per project and clear when both values are removed', () => {
  const storage = memoryStorage();
  const paths = { desktopConfigPath: 'C:\\Users\\local\\Codex\\config.toml', connectionLogPath: 'D:\\ThreadPack\\mcp.jsonl' };

  writeMcpSetupPaths(storage, 'project:one', paths);

  assert.deepEqual(readMcpSetupPaths(storage, 'project:one'), paths);
  assert.deepEqual(readMcpSetupPaths(storage, 'project:two'), emptyMcpSetupPaths());
  assert.deepEqual(Object.keys(JSON.parse([...storage.entries.values()][0]!)).sort(), ['connectionLogPath', 'desktopConfigPath']);

  writeMcpSetupPaths(storage, 'project:one', emptyMcpSetupPaths());
  assert.deepEqual(readMcpSetupPaths(storage, 'project:one'), emptyMcpSetupPaths());
  assert.equal(storage.entries.size, 0);
});

test('MCP setup paths ignore malformed and oversized local values', () => {
  const storage = memoryStorage();
  writeMcpSetupPaths(storage, 'project', { desktopConfigPath: 'C:\\config.toml', connectionLogPath: '' });
  const key = [...storage.entries.keys()][0]!;
  storage.setItem(key, JSON.stringify({ desktopConfigPath: 'x'.repeat(32_768), connectionLogPath: 'D:\\logs\\mcp.jsonl' + String.fromCharCode(0) + 'bad', token: 'never read' }));

  assert.deepEqual(readMcpSetupPaths(storage, 'project'), emptyMcpSetupPaths());
  storage.setItem(key, '{invalid');
  assert.deepEqual(readMcpSetupPaths(storage, 'project'), emptyMcpSetupPaths());
});
