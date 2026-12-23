const crypto = require('node:crypto');
const path = require('node:path');

const APP_URL = 'threadpack://app/index.html';
const MANAGEMENT_CHANNELS = Object.freeze({
  capability: 'threadpack:management:capability',
  locale: 'threadpack:management:locale',
  registry: 'threadpack:management:registry',
  issue: 'threadpack:management:issue',
  rotate: 'threadpack:management:rotate',
  permissions: 'threadpack:management:permissions',
  revoke: 'threadpack:management:revoke',
});
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const CLIENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const HANDLE = /^[A-Za-z0-9_-]{43}$/;
const LOCALES = new Set(['en', 'zh', 'ja', 'fr', 'es']);
const MCP_BACKUP_PATH = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

function matchesExact(pattern, value) {
  return typeof value === 'string' && pattern.exec(value)?.[0] === value;
}

function assertTrustedRequest(event, trustedWebContents, args, channel) {
  if (!Array.isArray(args) || event?.sender !== trustedWebContents
    || event.senderFrame !== trustedWebContents.mainFrame || event.senderFrame?.url !== APP_URL) {
    throw new Error(`Unauthorized ${channel} request`);
  }
}

function assertTrustedProjectRequest(event, webContents, args, channel, count, handleIndex, clientIndex) {
  assertTrustedRequest(event, webContents, args, channel);
  if (args.length !== count || !matchesExact(PROJECT_ID, args[0])
    || handleIndex !== undefined && !matchesExact(HANDLE, args[handleIndex])
    || clientIndex !== undefined && !matchesExact(CLIENT_ID, args[clientIndex])) {
    throw new Error(`Unauthorized ${channel} request`);
  }
}

function assertTrustedManagementRequest(event, webContents, args) {
  assertTrustedRequest(event, webContents, args, 'management capability');
  if (args.length !== 0) throw new Error('Unauthorized management capability request');
}

function assertTrustedLocaleRequest(event, webContents, args) {
  assertTrustedRequest(event, webContents, args, 'management locale');
  if (args.length !== 1 || !LOCALES.has(args[0])) throw new Error('Unauthorized management locale request');
}

function assertTrustedRegistryRequest(event, webContents, args) {
  assertTrustedProjectRequest(event, webContents, args, 'registry', 1);
}

function assertTrustedIssueRequest(event, webContents, args) {
  assertTrustedProjectRequest(event, webContents, args, 'issue', 5, 1, 2);
  if (typeof args[3] !== 'boolean' || typeof args[4] !== 'boolean') throw new Error('Unauthorized issue request');
}

function assertTrustedHandleRequest(event, webContents, args, channel) {
  assertTrustedProjectRequest(event, webContents, args, channel, 2, 1);
}

function assertTrustedPermissionsRequest(event, webContents, args) {
  assertTrustedProjectRequest(event, webContents, args, 'permissions', 4, 1);
  if (typeof args[2] !== 'boolean' || typeof args[3] !== 'boolean') throw new Error('Unauthorized permissions request');
}

function assertTrustedMcpProbeRequest(event, webContents, args) {
  assertTrustedRequest(event, webContents, args, 'MCP probe');
  if (args.length !== 2 || typeof args[0] !== 'string' || !path.isAbsolute(args[0])
    || args[0].length > 32_768 || args[0].includes('\0')
    || !matchesExact(MCP_BACKUP_PATH, args[1])) throw new Error('Unauthorized MCP probe request');
}

function assertTrustedMcpConfigCheckRequest(event, webContents, args) {
  assertTrustedRequest(event, webContents, args, 'MCP client configuration check');
  const validOptionalPath = value => value === null || typeof value === 'string' && path.isAbsolute(value)
    && value.length <= 32_768 && !value.includes('\0');
  if ((args.length < 2 || args.length > 4) || typeof args[0] !== 'string' || !path.isAbsolute(args[0])
    || args[0].length > 32_768 || args[0].includes('\0') || !matchesExact(MCP_BACKUP_PATH, args[1])
    || args.length >= 3 && !validOptionalPath(args[2])
    || args.length === 4 && !validOptionalPath(args[3])) {
    throw new Error('Unauthorized MCP client configuration check request');
  }
}

function assertTrustedMcpAuthProbeRequest(event, webContents, args) {
  assertTrustedMcpProbeRequest(event, webContents, args.slice(0, 2));
  if (args.length !== 11) throw new Error('Unauthorized authenticated MCP probe request');
  const [, , clientId, registryPath, tokenEnvironment, candidateUpdates, taskCoordination, previousSourceVersion, expectedConfirmedFactId, expectedTaskId, requireOwnedTaskClaim] = args;
  if (typeof clientId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(clientId)
    || typeof registryPath !== 'string' || !path.isAbsolute(registryPath)
    || registryPath.length > 32_768 || registryPath.includes('\0')
    || typeof tokenEnvironment !== 'string' || !/^THREADPACK_[A-Z0-9_]{1,54}$/.test(tokenEnvironment)
    || typeof candidateUpdates !== 'boolean' || typeof taskCoordination !== 'boolean'
    || typeof requireOwnedTaskClaim !== 'boolean' || requireOwnedTaskClaim && expectedTaskId === null
    || previousSourceVersion !== null && (typeof previousSourceVersion !== 'string' || !/^[a-f0-9]{64}$/.test(previousSourceVersion))
    || expectedConfirmedFactId !== null && (typeof expectedConfirmedFactId !== 'string' || expectedConfirmedFactId.length < 1
      || expectedConfirmedFactId.length > 200 || /[\u0000-\u001f\u007f]/.test(expectedConfirmedFactId))
    || expectedTaskId !== null && (typeof expectedTaskId !== 'string' || expectedTaskId.length < 1
      || expectedTaskId.length > 200 || /[\u0000-\u001f\u007f]/.test(expectedTaskId))) {
    throw new Error('Unauthorized authenticated MCP probe request');
  }
}

function createManagementCapabilityHandler(webContents, nativeSecretDeliveryAvailable) {
  return (event, ...args) => {
    assertTrustedManagementRequest(event, webContents, args);
    return Object.freeze({ status: 'available', nativeSecretDeliveryAvailable: nativeSecretDeliveryAvailable === true, runtimeValidated: false });
  };
}

function isAllowedAppUrl(value) {
  try {
    const url = new URL(value);
    return url.href === APP_URL && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

function contentSecurityPolicy(html) {
  const scriptHashes = [...html.matchAll(/<script(?=[\s>])([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => !/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1]))
    .map(match => `sha256-${crypto.createHash('sha256').update(match[2], 'utf8').digest('base64')}`);
  const scriptSources = ["'self'", ...scriptHashes.map(hash => `'${hash}'`), 'blob:'].join(' ');

  return [
    "default-src 'none'",
    `script-src ${scriptSources}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

module.exports = {
  APP_URL,
  MANAGEMENT_CHANNELS,
  assertTrustedHandleRequest,
  assertTrustedIssueRequest,
  assertTrustedLocaleRequest,
  assertTrustedMcpProbeRequest,
  assertTrustedMcpConfigCheckRequest,
  assertTrustedMcpAuthProbeRequest,
  assertTrustedPermissionsRequest,
  assertTrustedRegistryRequest,
  createManagementCapabilityHandler,
  contentSecurityPolicy,
  isAllowedAppUrl,
};
