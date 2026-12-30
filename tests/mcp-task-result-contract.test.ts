import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { hasValidTaskRevisionBinding, isCurrentProjectTaskRevision, isProjectTaskOpenForCoordination,
  projectTaskResultArguments } from '../cli/mcp-server.ts';

test('task-result submissions use the review-only task category and reject unsupported fields', () => {
  const input = {
    idempotencyKey: 'result-1', sessionId: 'session-1', sessionVersion: 2, messageId: 'message-1',
    evidenceQuote: 'The task remains active.', taskId: 'task-1', claimId: 'claim-1', taskState: 'in-progress',
    taskRevision: 4, topic: 'Restore', statement: 'Continue the restore.',
  };
  assert.deepEqual(projectTaskResultArguments(input), { ...input, category: 'task' });
  assert.equal(projectTaskResultArguments({ ...input, taskState: 'unclear' }), undefined);
  assert.equal(projectTaskResultArguments({ ...input, taskRevision: undefined }), undefined);
  assert.equal(projectTaskResultArguments({ ...input, client: 'spoofed-client' }), undefined);
  assert.equal(projectTaskResultArguments({ ...input, claimId: undefined }), undefined);
});

test('task-result submissions can bind to the current revision and detect stale context', () => {
  assert.equal(isCurrentProjectTaskRevision(4, 4), true);
  assert.equal(isCurrentProjectTaskRevision(1, undefined), true);
  assert.equal(isCurrentProjectTaskRevision(3, 4), false);
  assert.equal(isCurrentProjectTaskRevision(4.5, 4), false);
  assert.equal(isCurrentProjectTaskRevision(0, 4), false);
});

test('linked task updates require a revision whenever they cite a claim', () => {
  assert.equal(hasValidTaskRevisionBinding('', '', undefined), true);
  assert.equal(hasValidTaskRevisionBinding('task-1', 'claim-1', 4), true);
  assert.equal(hasValidTaskRevisionBinding('task-1', 'claim-1', undefined), false);
  assert.equal(hasValidTaskRevisionBinding('task-1', '', 4), false);
  assert.equal(hasValidTaskRevisionBinding('', 'claim-1', 4), false);
});

test('task-result coordination rejects terminal tasks but keeps legacy and active states available', () => {
  assert.equal(isProjectTaskOpenForCoordination(undefined), true);
  assert.equal(isProjectTaskOpenForCoordination('not-started'), true);
  assert.equal(isProjectTaskOpenForCoordination('in-progress'), true);
  assert.equal(isProjectTaskOpenForCoordination('unclear'), true);
  assert.equal(isProjectTaskOpenForCoordination('done'), false);
  assert.equal(isProjectTaskOpenForCoordination('blocked'), false);
  assert.equal(isProjectTaskOpenForCoordination('invalid'), false);
});

test('MCP task list optionally includes terminal history without making it claimable', async () => {
  const testRoot = process.env.THREADPACK_TASK_REVISION_TEST_ROOT || tmpdir();
  const folder = await mkdtemp(join(testRoot, 'threadpack-task-revision-rpc-'));
  const backupPath = join(folder, 'project.jsonl');
  const task = { id: 'task-revision-rpc', category: 'task', topic: 'Revision contract',
    statement: 'Use the exact revision returned by task context.', taskState: 'in-progress', revision: 7,
    origin: 'user', status: 'confirmed', evidence: [], conflictsWith: [], createdAt: 1, updatedAt: 1 };
  const fingerprint = createHash('sha256').update(JSON.stringify(task), 'utf8').digest('hex');
  const terminalTask = { ...task, id: 'task-terminal-rpc', topic: 'Completed contract', taskState: 'done', revision: 3 };
  const terminalFingerprint = createHash('sha256').update(JSON.stringify(terminalTask), 'utf8').digest('hex');
  const blockedTask = { ...task, id: 'task-blocked-rpc', topic: 'Blocked contract', taskState: 'blocked', revision: 5 };
  const blockedFingerprint = createHash('sha256').update(JSON.stringify(blockedTask), 'utf8').digest('hex');
  const claimCreatedAt = Date.now();
  const makeClaim = (claimId: string, taskId: string) => ({
    id: 'claim-event-' + claimId, projectId: 'task-revision-rpc-project', claimId, taskId, client: 'codex-local',
    idempotencyKey: 'claim-key-' + claimId, action: 'claimed', createdAt: claimCreatedAt, leaseSeconds: 300,
    expiresAt: claimCreatedAt + 300_000,
  });
  const terminalClaim = makeClaim('terminal-lease', terminalTask.id);
  const blockedClaim = makeClaim('blocked-lease', blockedTask.id);
  const separator = String.fromCharCode(10);
  const backup = [
    { type: 'threadpack_project', version: 7, projectId: 'task-revision-rpc-project', createdAt: 1,
      project: { name: 'Task revision RPC', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
      sessionCount: 0, revisionCount: 0, factCount: 3, updateCount: 0, claimCount: 2 },
    { type: 'memory', fingerprint, data: task },
    { type: 'memory', fingerprint: terminalFingerprint, data: terminalTask },
    { type: 'memory', fingerprint: blockedFingerprint, data: blockedTask },
    ...[terminalClaim, blockedClaim].map(event => ({ type: 'claim',
      fingerprint: createHash('sha256').update(JSON.stringify(event), 'utf8').digest('hex'), data: event })),
  ].map(record => JSON.stringify(record)).join(separator) + separator;
  try {
    await writeFile(backupPath, backup, 'utf8');
    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'threadpack_project_tasks', arguments: {} } },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'threadpack_project_tasks', arguments: { includeTerminal: true } } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'threadpack_project_tasks', arguments: { includeTerminal: 'yes' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'threadpack_project_task_context', arguments: { taskId: task.id } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'threadpack_project_task_context', arguments: { taskId: terminalTask.id } } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'threadpack_project_task_context', arguments: { taskId: terminalTask.id, includeTerminal: true } } },
      { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'threadpack_project_task_context', arguments: { taskId: blockedTask.id, includeTerminal: true } } },
    ].map(request => JSON.stringify(request)).join(separator) + separator;
    const moduleUrl = pathToFileURL(resolve('cli/mcp-server.ts')).href;
    const script = 'import { runMcpServer } from ' + JSON.stringify(moduleUrl)
      + '; await runMcpServer(["--backup", ' + JSON.stringify(backupPath) + ', "--read-only"], "test");';
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: process.cwd(), encoding: 'utf8', input: requests, timeout: 20_000, env: process.env,
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const responses = result.stdout.trim().split(separator).map(line => JSON.parse(line) as {
      error?: { message: string };
      result?: { content?: { text: string }[]; structuredContent?: { filtersApplied?: Record<string, unknown>; tasks?: { id: string; revision?: number; taskRevision?: number;
        taskState?: string; continuationEligible?: boolean; activeClaim?: unknown }[];
        task?: { id: string; revision?: number; taskRevision?: number; taskState?: string };
        activeClaim?: unknown;
        taskResultHistoryOmittedCount?: number;
        continuation?: { readOnly?: boolean; terminal?: boolean; claimRequiredForResult?: boolean; claimable?: boolean; resultSubmissionAllowed?: boolean } } };
    });
    assert.equal(responses.length, 7, result.stdout + result.stderr);
    assert.equal(responses[0]?.error, undefined, result.stdout + result.stderr);
    assert.equal(responses[1]?.error, undefined, result.stdout + result.stderr);
    assert.ok(responses[2]?.error);
    assert.ok(responses[4]?.error);
    assert.equal(responses[5]?.error, undefined, result.stdout + result.stderr);
    assert.equal(responses[6]?.error, undefined, result.stdout + result.stderr);
    const listedTask = responses[0]?.result?.structuredContent?.tasks?.find(candidate => candidate.id === task.id);
    const defaultTasks = responses[0]?.result?.structuredContent?.tasks ?? [];
    const terminalTasksResponse = responses[1]?.result?.structuredContent;
    const terminalTasks = terminalTasksResponse?.tasks ?? [];
    const completed = terminalTasks.find(candidate => candidate.id === terminalTask.id);
    const blocked = terminalTasks.find(candidate => candidate.id === blockedTask.id);
    const contextTask = responses[3]?.result?.structuredContent?.task;
    assert.deepEqual(defaultTasks.map(candidate => candidate.id), [task.id]);
    assert.equal(listedTask?.continuationEligible, true);
    assert.equal(terminalTasksResponse?.filtersApplied?.includeTerminal, true);
    assert.deepEqual(terminalTasks.map(candidate => candidate.id).sort(), [task.id, terminalTask.id, blockedTask.id].sort());
    assert.equal(completed?.taskState, 'done');
    assert.equal(completed?.continuationEligible, false);
    assert.equal(completed?.activeClaim, null);
    assert.equal(blocked?.taskState, 'blocked');
    assert.equal(blocked?.continuationEligible, false);
    assert.equal(blocked?.activeClaim, null);
    assert.equal(listedTask?.revision, 7);
    assert.equal(listedTask?.taskRevision, 7);
    assert.equal(contextTask?.revision, 7);
    assert.equal(contextTask?.taskRevision, 7);
    assert.equal(responses[3]?.result?.structuredContent?.taskResultHistoryOmittedCount, 0);
    const doneHistory = responses[5]?.result?.structuredContent;
    assert.equal(doneHistory?.task?.id, terminalTask.id);
    assert.equal(doneHistory?.task?.taskState, 'done');
    assert.equal(doneHistory?.activeClaim, null);
    assert.deepEqual(doneHistory?.continuation, { readOnly: true, terminal: true, claimRequiredForResult: false,
      claimable: false, resultSubmissionAllowed: false, externalClientIdentityVerified: false });
    assert.equal(doneHistory?.taskResultHistoryOmittedCount, 0);
    assert.match(responses[5]?.result?.content?.[0]?.text ?? '', /cannot be claimed or receive another result/);
    const blockedHistory = responses[6]?.result?.structuredContent;
    assert.equal(blockedHistory?.task?.id, blockedTask.id);
    assert.equal(blockedHistory?.task?.taskState, 'blocked');
    assert.equal(blockedHistory?.activeClaim, null);
    assert.equal(blockedHistory?.continuation?.claimable, false);
    assert.equal(blockedHistory?.continuation?.resultSubmissionAllowed, false);
    assert.equal(blockedHistory?.taskResultHistoryOmittedCount, 0);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
