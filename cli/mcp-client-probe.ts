import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';

const CLIENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const TOKEN_ENVIRONMENT = /^THREADPACK_[A-Z0-9_]{1,54}$/;
const VERSION = /^[a-f0-9]{64}$/;
const MAX_PROBE_STDERR_BYTES = 4 * 1024;

export interface McpClientProbeOptions {
  launcherPath: string;
  credentialPath: string;
  registryPath: string;
  backupPath: string;
  projectId: string;
  clientId: string;
  clientTokenEnvironment: string;
  allowCandidateUpdates?: boolean;
  allowTaskCoordination?: boolean;
  previousSourceVersion?: string;
  requireSourceChange: boolean;
  expectedConfirmedFactId?: string;
  expectedTaskId?: string;
  requireOwnedTaskClaim?: boolean;
  timeoutMs: number;
}

export interface McpClientProbeReceipt {
  status: 'ready';
  transport: 'stdio';
  projectId: string;
  candidateUpdates: boolean;
  taskCoordination: boolean;
  sourceVersion: string;
  previousSourceVersion: string | null;
  sourceChanged: boolean | null;
  expectedConfirmedFactId: string | null;
  expectedConfirmed: boolean | null;
  expectedTaskAvailable: boolean | null;
  expectedTaskFingerprints: { messageFingerprint: string; revisionFingerprint: string; quoteFingerprint: string } | null;
  localClientPrincipalAuthenticated: true;
  externalClientIdentityVerified: false;
}

class ProbeError extends Error {
  constructor(readonly code: string, message: string) { super(code + ': '+ message); }
}

const fail = (code: string, message: string): never => { throw new ProbeError(code, message); };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function validateOptions(options: McpClientProbeOptions): void {
  if (process.platform !== 'win32') fail('TP-MCP-PROBE-ARGUMENTS', 'Windows PowerShell launcher probing is unavailable on this platform.');
  if (!options.launcherPath || !options.credentialPath || !options.registryPath || !options.backupPath) fail('TP-MCP-PROBE-ARGUMENTS', 'Required probe paths are missing.');
  if (options.allowCandidateUpdates !== undefined && typeof options.allowCandidateUpdates !== 'boolean'
    || options.allowTaskCoordination !== undefined && typeof options.allowTaskCoordination !== 'boolean') fail('TP-MCP-PROBE-ARGUMENTS', 'The expected client permissions are invalid.');
  if (!PROJECT_ID.test(options.projectId)) fail('TP-MCP-PROBE-ARGUMENTS', 'The project ID is invalid.');
  if (!CLIENT_ID.test(options.clientId)) fail('TP-MCP-PROBE-ARGUMENTS', 'The client ID is invalid.');
  if (!TOKEN_ENVIRONMENT.test(options.clientTokenEnvironment)) fail('TP-MCP-PROBE-ARGUMENTS', 'The token environment is invalid.');
  if (options.previousSourceVersion !== undefined && !VERSION.test(options.previousSourceVersion)) fail('TP-MCP-PROBE-ARGUMENTS', 'The previous source version is invalid.');
  if (options.expectedConfirmedFactId !== undefined && (options.expectedConfirmedFactId.length < 1 || options.expectedConfirmedFactId.length > 200)) fail('TP-MCP-PROBE-ARGUMENTS', 'The expected fact ID is invalid.');
  if (options.expectedTaskId !== undefined && (options.expectedTaskId.length < 1 || options.expectedTaskId.length > 200
    || /[\u0000-\u001f\u007f]/.test(options.expectedTaskId))) fail('TP-MCP-PROBE-ARGUMENTS', 'The expected task ID is invalid.');
  if (options.requireOwnedTaskClaim !== undefined && typeof options.requireOwnedTaskClaim !== 'boolean'
    || options.requireOwnedTaskClaim === true && !options.expectedTaskId) fail('TP-MCP-PROBE-ARGUMENTS', 'An expected task ID is required to assert claim ownership.');
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 5_000 || options.timeoutMs > 60_000) fail('TP-MCP-PROBE-ARGUMENTS', 'The timeout must be between 5000 and 60000 milliseconds.');
}

function terminate(child: ReturnType<typeof spawn>): void {
  if (child.exitCode !== null || child.killed) return;
  if (process.platform === 'win32' && child.pid) {
    try { execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); return; } catch { }
  }
  try { child.kill('SIGKILL'); } catch { }
}

export function isMcpProbeRegistryAclFailure(stderr: string, overflowed = false): boolean {
  return !overflowed && /The MCP client registry (?:is invalid or cannot be accessed securely|ACL is too broad or incomplete|ancestor directory is too broad or unstable)/i.test(stderr);
}

async function nextLine(iterator: AsyncIterator<string>, timeoutMs: number, onClosedWithoutResponse: () => void): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      iterator.next().then(value => ({ kind: 'line' as const, value })),
      new Promise<{ kind: 'timeout' }>(resolveTimeout => { timer = setTimeout(() => resolveTimeout({ kind: 'timeout' }), timeoutMs); }),
    ]);
    if (result.kind === 'timeout') fail('TP-MCP-PROBE-PROTOCOL', 'The MCP response timed out.');
    const lineResult = result as { kind: 'line'; value: IteratorResult<string> };
    if (lineResult.value.done || typeof lineResult.value.value !== 'string') {
      onClosedWithoutResponse();
      fail('TP-MCP-PROBE-PROTOCOL', 'The MCP process closed before the response.');
    }
    return lineResult.value.value;
  } finally { if (timer) clearTimeout(timer); }
}

async function readResponse(iterator: AsyncIterator<string>, id: number, timeoutMs: number, onClosedWithoutResponse: () => void): Promise<Record<string, unknown>> {
  const line = await nextLine(iterator, timeoutMs, onClosedWithoutResponse);
  let value: unknown;
  try { value = JSON.parse(line) as unknown; } catch { fail('TP-MCP-PROBE-PROTOCOL', 'The MCP response was not valid JSON.'); }
  if (!isRecord(value)) throw new ProbeError('TP-MCP-PROBE-PROTOCOL', 'The MCP response did not contain an object.');
  const response = value;
  if (response.jsonrpc !== '2.0' || response.id !== id) throw new ProbeError('TP-MCP-PROBE-PROTOCOL', 'The MCP response did not match the request.');
  if (Object.hasOwn(response, 'error')) throw new ProbeError('TP-MCP-PROBE-SNAPSHOT', 'The MCP server rejected the read-only project snapshot request.');
  if (!isRecord(response.result)) throw new ProbeError('TP-MCP-PROBE-PROTOCOL', 'The MCP response did not contain a result.');
  return response.result;
}

function writeRequest(child: ReturnType<typeof spawn>, request: Record<string, unknown>): void {
  const stdin = child.stdin;
  if (!stdin) throw new ProbeError('TP-MCP-PROBE-LAUNCHER', 'The authenticated MCP launcher is not writable.');
  if (!stdin.writable) throw new ProbeError('TP-MCP-PROBE-LAUNCHER', 'The authenticated MCP launcher is not writable.');
  try { stdin.write(JSON.stringify(request) + '\n'); } catch { fail('TP-MCP-PROBE-LAUNCHER', 'The authenticated MCP launcher could not receive the probe request.'); }
}

function factsContainConfirmed(value: unknown, factId: string): boolean {
  if (!isRecord(value) || !Array.isArray(value.facts)) return false;
  return value.facts.some(fact => isRecord(fact) && fact.id === factId && fact.status === 'confirmed');
}

export interface TaskContinuationFingerprints {
  messageFingerprint: string;
  revisionFingerprint: string;
  quoteFingerprint: string;
}

export function inspectExpectedTaskContinuation(value: unknown, taskId: string, sourceVersion: string,
  requireOwnedClaim = false, now = Date.now()): { fingerprints: TaskContinuationFingerprints | null } | null {
  if (!isRecord(value) || !isRecord(value.structuredContent)) return null;
  const packet = value.structuredContent;
  const taskMatches = packet.sourceVersion === sourceVersion && isRecord(packet.task) && packet.task.id === taskId && packet.task.category === 'task'
    && packet.task.status === 'confirmed' && ['not-started', 'in-progress', 'unclear'].includes(packet.task.taskState as string)
    && isRecord(packet.continuation)
    && packet.continuation.readOnly === true && packet.continuation.claimRequiredForResult === true
    && packet.continuation.externalClientIdentityVerified === false
    && (!requireOwnedClaim || isRecord(packet.activeClaim) && packet.activeClaim.matchesConfiguredClientId === true
      && typeof packet.activeClaim.expiresAt === 'number' && Number.isSafeInteger(packet.activeClaim.expiresAt)
      && packet.activeClaim.expiresAt > now);
  if (!taskMatches) return null;
  if (packet.source === null) return { fingerprints: null };
  if (!isRecord(packet.source)) return null;
  const messageFingerprint = packet.source.messageFingerprint;
  const revisionFingerprint = packet.source.revisionFingerprint;
  const quoteFingerprint = packet.source.quoteFingerprint;
  if (![messageFingerprint, revisionFingerprint, quoteFingerprint].every(item => typeof item === 'string' && VERSION.test(item))) return null;
  return { fingerprints: { messageFingerprint: messageFingerprint as string,
    revisionFingerprint: revisionFingerprint as string, quoteFingerprint: quoteFingerprint as string } };
}

export function hasExpectedTaskContinuation(value: unknown, taskId: string, sourceVersion: string, requireOwnedClaim = false, now = Date.now()): boolean {
  return inspectExpectedTaskContinuation(value, taskId, sourceVersion, requireOwnedClaim, now) !== null;
}

function readToolNames(value: unknown): Set<string> {
  if (!isRecord(value)) throw new ProbeError('TP-MCP-PROBE-PROTOCOL', 'The MCP tool list was invalid.');
  const tools = value.tools;
  if (!Array.isArray(tools)) throw new ProbeError('TP-MCP-PROBE-PROTOCOL', 'The MCP tool list was invalid.');
  const names = new Set<string>();
  for (const tool of tools) {
    if (!isRecord(tool) || typeof tool.name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name) || names.has(tool.name)) {
      fail('TP-MCP-PROBE-PROTOCOL', 'The MCP tool list contained an invalid or duplicate tool name.');
    }
    names.add(tool.name);
  }
  return names;
}

export async function runMcpClientProbe(options: McpClientProbeOptions): Promise<McpClientProbeReceipt> {
  validateOptions(options);
  const powershellPath = resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const child = spawn(powershellPath, [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', options.launcherPath, options.credentialPath,
    'mcp', '--backup', options.backupPath, '--project-id', options.projectId, '--client-id', options.clientId,
    '--client-registry', options.registryPath, '--client-token-env', options.clientTokenEnvironment,
    ...(options.allowCandidateUpdates ? ['--allow-candidate-updates'] : []),
    ...(options.allowTaskCoordination ? ['--allow-task-coordination'] : []),
  ], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  const iterator = lines[Symbol.asyncIterator]();
  const stderrChunks: Buffer[] = [];
  let stderrBytes = 0;
  let stderrOverflowed = false;
  child.stderr.on('data', (chunk: Buffer | string) => {
    if (stderrOverflowed) return;
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (stderrBytes + bytes.length > MAX_PROBE_STDERR_BYTES) {
      stderrOverflowed = true;
      stderrChunks.length = 0;
      return;
    }
    stderrChunks.push(Buffer.from(bytes));
    stderrBytes += bytes.length;
  });
  const failIfRegistryAclRejected = () => {
    const stderr = stderrOverflowed ? '' : Buffer.concat(stderrChunks, stderrBytes).toString('utf8');
    if (isMcpProbeRegistryAclFailure(stderr, stderrOverflowed)) {
      fail('TP-MCP-PROBE-REGISTRY', 'The local MCP client registry failed its Windows permission check.');
    }
  };
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    writeRequest(child, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2024-11-05', clientInfo: { name: 'threadpack-probe', version: '1' }, capabilities: {},
    } });
    await readResponse(iterator, 1, options.timeoutMs, failIfRegistryAclRejected);
    writeRequest(child, { jsonrpc: '2.0', method: 'notifications/initialized' });
    writeRequest(child, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const toolNames = readToolNames(await readResponse(iterator, 2, options.timeoutMs, failIfRegistryAclRejected));
    if (options.expectedTaskId && !toolNames.has('threadpack_project_task_context')) {
      fail('TP-MCP-PROBE-CONTINUATION', 'The MCP client did not expose the task continuation read tool.');
    }
    const candidateUpdates = toolNames.has('threadpack_project_submit_update');
    const taskCoordination = toolNames.has('threadpack_project_claim_task');
    if (candidateUpdates !== (options.allowCandidateUpdates ?? false) || taskCoordination !== (options.allowTaskCoordination ?? false)) {
      fail('TP-MCP-PROBE-PERMISSIONS', 'The MCP launcher exposed permissions that did not match the requested client configuration.');
    }
    const arguments_: Record<string, unknown> = { budget: 1000 };
    if (options.expectedConfirmedFactId) arguments_.filters = { factId: options.expectedConfirmedFactId };
    writeRequest(child, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: arguments_ } });
    const result = await readResponse(iterator, 3, options.timeoutMs, failIfRegistryAclRejected);
    const structured = result.structuredContent;
    if (!isRecord(structured)) throw new ProbeError('TP-MCP-PROBE-SNAPSHOT', 'The shared project snapshot result was invalid.');
    const snapshot = structured;
    if (typeof snapshot.sourceVersion !== 'string' || !VERSION.test(snapshot.sourceVersion)) throw new ProbeError('TP-MCP-PROBE-SNAPSHOT', 'The shared project snapshot has no valid source version.');
    if (snapshot.localClientPrincipalAuthenticated !== true) throw new ProbeError('TP-MCP-PROBE-LAUNCHER', 'The local MCP principal was not authenticated.');
    const previous = options.previousSourceVersion ?? null;
    const sourceChanged = previous === null ? null : snapshot.sourceVersion !== previous;
    if (options.requireSourceChange && (sourceChanged !== true)) fail('TP-MCP-PROBE-CONTINUATION', 'The shared project snapshot did not advance.');
    const expectedConfirmed = options.expectedConfirmedFactId ? factsContainConfirmed(structured, options.expectedConfirmedFactId) : null;
    if (options.expectedConfirmedFactId && expectedConfirmed !== true) fail('TP-MCP-PROBE-CONTINUATION', 'The expected project fact is not confirmed in the shared snapshot.');
    let expectedTaskAvailable: boolean | null = null;
    let expectedTaskFingerprints: TaskContinuationFingerprints | null = null;
    let taskResult: Record<string, unknown> | undefined;
    if (options.expectedTaskId) {
      writeRequest(child, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: {
        name: 'threadpack_project_task_context', arguments: { taskId: options.expectedTaskId },
      } });
      taskResult = await readResponse(iterator, 4, options.timeoutMs, failIfRegistryAclRejected);
      const taskContinuation = inspectExpectedTaskContinuation(taskResult, options.expectedTaskId, snapshot.sourceVersion, options.requireOwnedTaskClaim === true);
      expectedTaskAvailable = taskContinuation !== null;
      expectedTaskFingerprints = taskContinuation?.fingerprints ?? null;
      if (taskContinuation === null) {
        fail('TP-MCP-PROBE-CONTINUATION', options.requireOwnedTaskClaim
          ? 'The expected task is not claimed by this configured MCP client.'
          : 'The expected unfinished project task is unavailable for continuation.');
      }
    }
    child.stdin.end();
    await new Promise<void>((resolveClose, rejectClose) => {
      const timer = setTimeout(() => { closeTimer = timer; rejectClose(new ProbeError('TP-MCP-PROBE-PROTOCOL', 'The MCP launcher did not close after the read-only probe.')); }, options.timeoutMs);
      child.once('close', code => { clearTimeout(timer); if (code === 0) resolveClose(); else rejectClose(new ProbeError('TP-MCP-PROBE-LAUNCHER', 'The authenticated MCP launcher exited unsuccessfully.')); });
    });
    if (options.requireOwnedTaskClaim && options.expectedTaskId
      && !inspectExpectedTaskContinuation(taskResult, options.expectedTaskId, snapshot.sourceVersion, true)) {
      fail('TP-MCP-PROBE-CONTINUATION', 'The task claim expired before the read-only probe completed.');
    }
    return { status: 'ready', transport: 'stdio', projectId: options.projectId, candidateUpdates, taskCoordination, sourceVersion: snapshot.sourceVersion,
      previousSourceVersion: previous, sourceChanged, expectedConfirmedFactId: options.expectedConfirmedFactId ?? null, expectedConfirmed,
      expectedTaskAvailable,
      expectedTaskFingerprints,
      localClientPrincipalAuthenticated: true, externalClientIdentityVerified: false };
  } catch (cause) {
    if (cause instanceof ProbeError) throw cause;
    throw new ProbeError('TP-MCP-PROBE-LAUNCHER', 'The authenticated MCP launcher could not complete the probe.');
  } finally {
    if (closeTimer) clearTimeout(closeTimer);
    lines.close();
    terminate(child);
  }
}
