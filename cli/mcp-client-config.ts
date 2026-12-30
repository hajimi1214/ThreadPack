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
  format: 'json' | 'toml';
  state: 'arguments-match' | 'arguments-mismatch' | 'invalid' | 'unsupported';
  commandPresent: boolean;
  embeddedToken: boolean;
  embeddedTokenMatchesCurrentProcess: boolean | null;
};

export function isMcpClientConfigReady(
  assessment: McpClientConfigAssessment, securityState: 'protected' | 'exposed' | 'missing', requiresAuthenticatedClient: boolean,
  authenticatedClient: boolean,
): boolean {
  if (securityState !== 'protected' || assessment.state !== 'arguments-match') return false;
  if (requiresAuthenticatedClient && !authenticatedClient) return false;
  return !assessment.embeddedToken || assessment.embeddedTokenMatchesCurrentProcess === true;
}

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

function parseJsonc(content: string): unknown {
  let withoutComments = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < content.length; index++) {
    const character = content[index];
    const next = content[index + 1];
    if (inString) {
      withoutComments += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      withoutComments += character;
      continue;
    }
    if (character === '/' && next === '/') {
      withoutComments += '  ';
      index += 2;
      while (index < content.length && content[index] !== '\r' && content[index] !== '\n') {
        withoutComments += ' ';
        index++;
      }
      if (index < content.length) withoutComments += content[index];
      continue;
    }
    if (character === '/' && next === '*') {
      withoutComments += '  ';
      index += 2;
      let closed = false;
      while (index < content.length) {
        if (content[index] === '*' && content[index + 1] === '/') {
          withoutComments += '  ';
          index++;
          closed = true;
          break;
        }
        withoutComments += content[index] === '\r' || content[index] === '\n' ? content[index] : ' ';
        index++;
      }
      if (!closed) throw new Error('Unterminated JSONC block comment.');
      continue;
    }
    withoutComments += character;
  }

  let withoutTrailingCommas = '';
  inString = false;
  escaped = false;
  for (let index = 0; index < withoutComments.length; index++) {
    const character = withoutComments[index];
    if (inString) {
      withoutTrailingCommas += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      withoutTrailingCommas += character;
      continue;
    }
    if (character === ',') {
      let nextIndex = index + 1;
      while (nextIndex < withoutComments.length && /\s/.test(withoutComments[nextIndex])) nextIndex++;
      if (withoutComments[nextIndex] === '}' || withoutComments[nextIndex] === ']') continue;
    }
    withoutTrailingCommas += character;
  }
  return JSON.parse(withoutTrailingCommas) as unknown;
}

export function assessJsonMcpClientConfig(content: string, expected: McpClientConfigExpectation): McpClientConfigAssessment {
  let parsed: unknown;
  try { parsed = parseJsonc(content.replace(/^\uFEFF/, '')); }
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

function stripTomlComment(line: string): string {
  let quoted = false;
  let escaped = false;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (quoted && escaped) { escaped = false; continue; }
    if (quoted && character === '\\') { escaped = true; continue; }
    if (character === '"') { quoted = !quoted; continue; }
    if (!quoted && character === '#') return line.slice(0, index).trimEnd();
  }
  return line;
}

function parseTomlString(value: string): string | undefined {
  if (!value.startsWith('"') || !value.endsWith('"')) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'string' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function assessCodexTomlMcpClientConfig(content: string, expected: McpClientConfigExpectation): McpClientConfigAssessment {
  let section = '';
  let mainTableSeen = false;
  let envTableSeen = false;
  let command: string | undefined;
  let args: string[] | undefined;
  let enabled: boolean | undefined;
  const env: Record<string, string> = Object.create(null) as Record<string, string>;

  for (const rawLine of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;
    const table = line.match(/^\[([A-Za-z0-9_.-]+)\]$/);
    if (table) {
      section = table[1];
      if (section === 'mcp_servers.threadpack') {
        if (mainTableSeen) return { format: 'toml', state: 'invalid', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
        mainTableSeen = true;
      } else if (section === 'mcp_servers.threadpack.env') {
        if (envTableSeen) return { format: 'toml', state: 'invalid', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
        envTableSeen = true;
      }
      continue;
    }
    if (section !== 'mcp_servers.threadpack' && section !== 'mcp_servers.threadpack.env') continue;

    const assignment = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.*?)\s*$/);
    if (!assignment) return { format: 'toml', state: 'unsupported', commandPresent: Boolean(command), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
    const [, key, value] = assignment;
    if (section === 'mcp_servers.threadpack.env') {
      const parsed = parseTomlString(value);
      if (parsed === undefined || Object.hasOwn(env, key)) {
        return { format: 'toml', state: 'invalid', commandPresent: Boolean(command), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
      }
      env[key] = parsed;
      continue;
    }

    if (key === 'command' && command === undefined) {
      command = parseTomlString(value);
      if (command === undefined) return { format: 'toml', state: 'invalid', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
      continue;
    }
    if (key === 'args' && args === undefined) {
      try {
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed) || parsed.some(argument => typeof argument !== 'string')) throw new Error();
        args = parsed as string[];
      } catch {
        return { format: 'toml', state: 'unsupported', commandPresent: Boolean(command), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
      }
      continue;
    }
    if (key === 'enabled' && enabled === undefined && (value === 'true' || value === 'false')) {
      enabled = value === 'true';
      continue;
    }
    return { format: 'toml', state: 'unsupported', commandPresent: Boolean(command), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  }

  if (!mainTableSeen) return { format: 'toml', state: 'unsupported', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  if (enabled === false) return { format: 'toml', state: 'arguments-mismatch', commandPresent: Boolean(command), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  if (command === undefined || args === undefined) {
    return { format: 'toml', state: 'invalid', commandPresent: Boolean(command), embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  }

  const normalized = assessJsonMcpClientConfig(JSON.stringify({
    mcpServers: { threadpack: { command, args, ...(envTableSeen ? { env } : {}) } },
  }), expected);
  return { ...normalized, format: 'toml' };
}
