import assert from 'node:assert/strict';
import test from 'node:test';
import { clearMcpSetupProjectPreferences, emptyMcpSetupPaths, managedProbeBaselineKey, managedTaskFingerprintKey, readMcpSetupClientTarget, readMcpSetupLaunchMode, readMcpSetupPaths, writeMcpSetupClientTarget, writeMcpSetupLaunchMode, writeMcpSetupPaths } from '../src/projects/mcp-setup-paths';

function memoryStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    get length() { return entries.size; },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
}

test('MCP setup paths persist per project and client and clear when both values are removed', () => {
  const storage = memoryStorage();
  const paths = { desktopConfigPath: 'C:\\Users\\local\\Codex\\config.toml', connectionLogPath: 'D:\\ThreadPack\\mcp.jsonl' };

  writeMcpSetupPaths(storage, 'project:one', 'codex', paths);
  const workbuddyPaths = { desktopConfigPath: 'C:\\Users\\local\\WorkBuddy\\mcp.json', connectionLogPath: '' };
  writeMcpSetupPaths(storage, 'project:one', 'workbuddy', workbuddyPaths);

  assert.deepEqual(readMcpSetupPaths(storage, 'project:one', 'codex'), { ...emptyMcpSetupPaths(), ...paths });
  assert.deepEqual(readMcpSetupPaths(storage, 'project:one', 'workbuddy'), { ...emptyMcpSetupPaths(), ...workbuddyPaths });
  assert.deepEqual(readMcpSetupPaths(storage, 'project:two', 'codex'), emptyMcpSetupPaths());
  assert.deepEqual(Object.keys(JSON.parse([...storage.entries.values()][0]!)).sort(), ['connectionLogPath', 'desktopConfigPath']);

  writeMcpSetupPaths(storage, 'project:one', 'codex', emptyMcpSetupPaths());
  assert.deepEqual(readMcpSetupPaths(storage, 'project:one', 'codex'), emptyMcpSetupPaths());
  assert.deepEqual(readMcpSetupPaths(storage, 'project:one', 'workbuddy'), { ...emptyMcpSetupPaths(), ...workbuddyPaths });
  writeMcpSetupPaths(storage, 'project:one', 'workbuddy', emptyMcpSetupPaths());
  assert.equal(storage.entries.size, 0);
});

test('MCP setup remembers the selected client target per project and ignores unknown values', () => {
  const storage = memoryStorage();

  assert.equal(readMcpSetupClientTarget(storage, 'project:one'), undefined);
  writeMcpSetupClientTarget(storage, 'project:one', 'workbuddy');
  writeMcpSetupClientTarget(storage, 'project:two', 'claude-code');

  assert.equal(readMcpSetupClientTarget(storage, 'project:one'), 'workbuddy');
  assert.equal(readMcpSetupClientTarget(storage, 'project:two'), 'claude-code');
  const firstProjectKey = [...storage.entries.keys()].find(key => key.endsWith(encodeURIComponent('project:one')));
  assert.ok(firstProjectKey);
  storage.setItem(firstProjectKey!, 'unknown-client');
  assert.equal(readMcpSetupClientTarget(storage, 'project:one'), undefined);
});

test('MCP launch mode persists per project and client and ignores invalid values', () => {
  const storage = memoryStorage();
  assert.equal(readMcpSetupLaunchMode(storage, 'project:one', 'codex'), undefined);
  writeMcpSetupLaunchMode(storage, 'project:one', 'workbuddy', 'cli');
  writeMcpSetupLaunchMode(storage, 'project:one', 'codex', 'desktop');
  writeMcpSetupLaunchMode(storage, 'project:two', 'workbuddy', 'desktop');

  assert.equal(readMcpSetupLaunchMode(storage, 'project:one', 'workbuddy'), 'cli');
  assert.equal(readMcpSetupLaunchMode(storage, 'project:one', 'codex'), 'desktop');
  assert.equal(readMcpSetupLaunchMode(storage, 'project:two', 'workbuddy'), 'desktop');
  storage.setItem('threadpack.mcp-setup-launch-mode.v1:project%3Atwo:workbuddy', 'unknown');
  assert.equal(readMcpSetupLaunchMode(storage, 'project:two', 'workbuddy'), undefined);
});

test('deleting one project clears only its saved MCP setup preferences', () => {
  const storage = memoryStorage();
  writeMcpSetupClientTarget(storage, 'project:one', 'workbuddy');
  writeMcpSetupClientTarget(storage, 'project:two', 'claude-code');
  writeMcpSetupLaunchMode(storage, 'project:one', 'workbuddy', 'cli');
  writeMcpSetupLaunchMode(storage, 'project:two', 'claude-code', 'desktop');
  writeMcpSetupPaths(storage, 'project:one', 'workbuddy', {
    desktopConfigPath: 'C:\\Private\\workbuddy.json', connectionLogPath: 'C:\\Private\\events.jsonl',
    backupPath: 'C:\\Private\\backup.jsonl', rememberBackupPath: true,
  });
  writeMcpSetupPaths(storage, 'project:two', 'claude-code', { desktopConfigPath: '', connectionLogPath: '' });
  storage.setItem(managedTaskFingerprintKey('project:one', 'client-a', 'task-one'), 'private-task-cursor');
  storage.setItem(managedTaskFingerprintKey('project:two', 'client-b', 'task-two'), 'other-task-cursor');
  storage.setItem('threadpack:mcp-probe:v1:project:one:client-a', 'private-probe-baseline');
  storage.setItem('threadpack:mcp-probe:v1:project:two:client-b', 'other-probe-baseline');

  clearMcpSetupProjectPreferences(storage, 'project:one');

  assert.equal(readMcpSetupClientTarget(storage, 'project:one'), undefined);
  assert.equal(readMcpSetupLaunchMode(storage, 'project:one', 'workbuddy'), undefined);
  assert.deepEqual(readMcpSetupPaths(storage, 'project:one', 'workbuddy'), emptyMcpSetupPaths());
  assert.equal(readMcpSetupClientTarget(storage, 'project:two'), 'claude-code');
  assert.equal(readMcpSetupLaunchMode(storage, 'project:two', 'claude-code'), 'desktop');
  assert.deepEqual(readMcpSetupPaths(storage, 'project:two', 'claude-code'), {
    ...emptyMcpSetupPaths(), desktopConfigPath: '', connectionLogPath: '',
  });
  assert.equal(storage.getItem(managedTaskFingerprintKey('project:one', 'client-a', 'task-one')), null);
  assert.equal(storage.getItem('threadpack:mcp-probe:v1:project:one:client-a'), null);
  assert.equal(storage.getItem(managedTaskFingerprintKey('project:two', 'client-b', 'task-two')), 'other-task-cursor');
  assert.equal(storage.getItem('threadpack:mcp-probe:v1:project:two:client-b'), 'other-probe-baseline');
});

test('MCP cleanup uses production key encoding and preserves prefix-neighbor projects', () => {
  const storage = memoryStorage();
  const projectIds = ['project', 'project:one', 'project:one:two', 'project%3Aone'];
  for (const projectId of projectIds) {
    storage.setItem(managedTaskFingerprintKey(projectId, 'client-a', 'task:one'), 'task cursor');
    storage.setItem(managedProbeBaselineKey(projectId, 'client-a'), 'probe baseline');
  }
  assert.equal(managedTaskFingerprintKey('project:one', 'client-a', 'task:one'),
    'threadpack%3Amcp-task-anchor%3Av1:project%3Aone:client-a:task%3Aone');
  assert.equal(managedProbeBaselineKey('project:one', 'client-a'), 'threadpack:mcp-probe:v1:project:one:client-a');

  for (const deletedProjectId of projectIds) {
    clearMcpSetupProjectPreferences(storage, deletedProjectId);
    assert.equal(storage.getItem(managedTaskFingerprintKey(deletedProjectId, 'client-a', 'task:one')), null);
    assert.equal(storage.getItem(managedProbeBaselineKey(deletedProjectId, 'client-a')), null);
    for (const remainingProjectId of projectIds.slice(projectIds.indexOf(deletedProjectId) + 1)) {
      assert.equal(storage.getItem(managedTaskFingerprintKey(remainingProjectId, 'client-a', 'task:one')), 'task cursor');
      assert.equal(storage.getItem(managedProbeBaselineKey(remainingProjectId, 'client-a')), 'probe baseline');
    }
  }
});

test('MCP setup preference cleanup tolerates unavailable local storage', () => {
  const unavailableStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => { throw new Error('storage unavailable'); },
  };

  assert.doesNotThrow(() => clearMcpSetupProjectPreferences(unavailableStorage, 'project'));
});

test('MCP setup backup path is persisted only after explicit opt-in', () => {
  const storage = memoryStorage();
  const backupPath = 'D:' + String.fromCharCode(92) + 'ThreadPack' + String.fromCharCode(92) + 'project-backup.jsonl';
  const paths = { ...emptyMcpSetupPaths(), backupPath, rememberBackupPath: false };

  writeMcpSetupPaths(storage, 'project', 'codex', paths);
  assert.deepEqual(readMcpSetupPaths(storage, 'project', 'codex'), emptyMcpSetupPaths());
  assert.equal(storage.entries.size, 0);

  const optedInPaths = { ...paths, rememberBackupPath: true };
  writeMcpSetupPaths(storage, 'project', 'codex', optedInPaths);
  assert.deepEqual(readMcpSetupPaths(storage, 'project', 'codex'), optedInPaths);
  assert.equal(JSON.parse([...storage.entries.values()][0]!).backupPath, backupPath);

  writeMcpSetupPaths(storage, 'project', 'codex', paths);
  assert.deepEqual(readMcpSetupPaths(storage, 'project', 'codex'), emptyMcpSetupPaths());
  assert.equal(storage.entries.size, 0);
});

test('MCP setup paths ignore malformed and oversized local values', () => {
  const storage = memoryStorage();
  writeMcpSetupPaths(storage, 'project', 'codex', { desktopConfigPath: 'C:\\config.toml', connectionLogPath: '' });
  const key = [...storage.entries.keys()][0]!;
  storage.setItem(key, JSON.stringify({ desktopConfigPath: 'x'.repeat(32_768), connectionLogPath: 'D:\\logs\\mcp.jsonl' + String.fromCharCode(0) + 'bad', token: 'never read' }));

  assert.deepEqual(readMcpSetupPaths(storage, 'project', 'codex'), emptyMcpSetupPaths());
  storage.setItem(key, '{invalid');
  assert.deepEqual(readMcpSetupPaths(storage, 'project', 'codex'), emptyMcpSetupPaths());
});
