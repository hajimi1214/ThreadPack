import { createHash, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';

export interface McpClientConfigExpectation {
  backupPath: string;
  projectId: string;
  inboxPath?: string;
  connectionLogPath?: string;
  clientId?: string;
  clientRegistryPath?: string;
  clientTokenEnvironment?: string;
  clientToken?: string;
  allowCandidateUpdates: boolean;
  allowTaskCoordination: boolean;
}

export type McpClientConfigAssessment = {
  format: 'json';
  state: 'arguments-match' | 'arguments-mismatch' | 'invalid' | 'unsupported';
  commandPresent: boolean;
  embeddedToken: boolean;
  embeddedTokenMatchesCurrentProcess: boolean | null;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function sameSecret(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest();
  const rightDigest = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

function optionValue(args: string[], option: string): string | undefined | null {
  const indexes = args.flatMap((argument, index) => argument === option ? [index] : []);
  if (indexes.length > 1) return null;
  if (indexes.length === 0) return undefined;
  const value = args[indexes[0] + 1];
  return value && !value.startsWith('--') ? value : null;
}

function sameValue(actual: string | undefined | null, expected: string | undefined, path = false): boolean {
  if (actual === null || (actual === undefined) !== (expected === undefined)) return false;
  if (actual === undefined || expected === undefined) return true;
  if (!path) return actual === expected;
  const actualPath = resolve(actual);
  const expectedPath = resolve(expected);
  return process.platform === 'win32'
    ? actualPath.toLocaleLowerCase('en-US') === expectedPath.toLocaleLowerCase('en-US')
    : actualPath === expectedPath;
}

export function assessJsonMcpClientConfig(content: string, expected: McpClientConfigExpectation): McpClientConfigAssessment {
  let parsed: unknown;
  try { parsed = JSON.parse(content) as unknown; }
  catch { return { format: 'json', state: 'invalid', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null }; }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    return { format: 'json', state: 'unsupported', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  }

  const entry = parsed.mcpServers.threadpack;
  if (!isRecord(entry)) return { format: 'json', state: 'arguments-mismatch', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  const env = isRecord(entry.env) ? entry.env : {};
  const configuredToken = expected.clientTokenEnvironment ? env[expected.clientTokenEnvironment] : undefined;
  const embeddedToken = typeof configuredToken === 'string' && configuredToken.length > 0;
  const embeddedTokenMatchesCurrentProcess = embeddedToken && expected.clientToken !== undefined
    ? sameSecret(configuredToken as string, expected.clientToken) : null;
  if (entry.env !== undefined && !isRecord(entry.env)) {
    return { format: 'json', state: 'invalid', commandPresent: typeof entry.command === 'string' && Boolean(entry.command.trim()), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  }
  if (Object.values(env).some(value => typeof value !== 'string')) {
    return { format: 'json', state: 'invalid', commandPresent: typeof entry.command === 'string' && Boolean(entry.command.trim()), embeddedToken, embeddedTokenMatchesCurrentProcess };
  }
  const commandPresent = typeof entry.command === 'string' && Boolean(entry.command.trim());
  if (!commandPresent || !Array.isArray(entry.args)
    || entry.args.some(argument => typeof argument !== 'string')) {
    return { format: 'json', state: 'invalid', commandPresent, embeddedToken, embeddedTokenMatchesCurrentProcess };
  }

  const args = entry.args as string[];
  if (args[0] !== 'mcp') return { format: 'json', state: 'arguments-mismatch', commandPresent, embeddedToken, embeddedTokenMatchesCurrentProcess };
  const valueOptions = new Set(['--backup', '--project-id', '--inbox', '--connection-log', '--client-id', '--client-registry', '--client-token-env']);
  const booleanOptions = new Set(['--read-only', '--allow-candidate-updates', '--allow-task-coordination']);
  for (let index = 1; index < args.length; index++) {
    const argument = args[index];
    if (booleanOptions.has(argument)) continue;
    if (valueOptions.has(argument) && args[index + 1] && !args[index + 1].startsWith('--')) {
      index++;
      continue;
    }
    return { format: 'json', state: 'arguments-mismatch', commandPresent, embeddedToken, embeddedTokenMatchesCurrentProcess };
  }
  const optionExpectations: Array<[string, string | undefined, boolean]> = [
    ['--backup', expected.backupPath, true],
    ['--project-id', expected.projectId, false],
    ['--inbox', expected.inboxPath, true],
    ['--connection-log', expected.connectionLogPath, true],
    ['--client-id', expected.clientId, false],
    ['--client-registry', expected.clientRegistryPath, true],
    ['--client-token-env', expected.clientTokenEnvironment, false],
  ];
  if (optionExpectations.some(([option, value, path]) => !sameValue(optionValue(args, option), value, path))) {
    return { format: 'json', state: 'arguments-mismatch', commandPresent, embeddedToken, embeddedTokenMatchesCurrentProcess };
  }

  const flagExpectations: Array<[string, boolean]> = [
    ['--read-only', !expected.clientId],
    ['--allow-candidate-updates', expected.allowCandidateUpdates],
    ['--allow-task-coordination', expected.allowTaskCoordination],
  ];
  if (flagExpectations.some(([flag, enabled]) => args.filter(argument => argument === flag).length !== Number(enabled))) {
    return { format: 'json', state: 'arguments-mismatch', commandPresent, embeddedToken, embeddedTokenMatchesCurrentProcess };
  }

  return { format: 'json', state: 'arguments-match', commandPresent, embeddedToken, embeddedTokenMatchesCurrentProcess };
}
