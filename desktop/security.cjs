const crypto = require('node:crypto');

const APP_URL = 'threadpack://app/index.html';
const MANAGEMENT_CAPABILITY_CHANNEL = 'threadpack:management:get-capability';
const MANAGEMENT_REGISTRY_CHANNEL = 'threadpack:management:select-client-registry';
const MANAGEMENT_REVOKE_CLIENT_CHANNEL = 'threadpack:management:revoke-client';
const MANAGEMENT_ISSUE_CLIENT_CHANNEL = 'threadpack:management:issue-client';
const MANAGEMENT_ROTATE_CLIENT_CHANNEL = 'threadpack:management:rotate-client';
const MANAGEMENT_UPDATE_CLIENT_PERMISSIONS_CHANNEL = 'threadpack:management:update-client-permissions';
const MANAGEMENT_LOCALE_CHANNEL = 'threadpack:management:set-locale';
const MANAGEMENT_LOCALES = new Set(['en', 'zh', 'ja', 'fr', 'es']);
const EXTERNAL_WINDOW_URLS = new Set([
  'https://github.com/hajimi1214/ThreadPack/releases',
  'https://hajimi1214.github.io/ThreadPack/import-guide.html',
]);
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const CLIENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const CLIENT_HANDLE = /^[A-Za-z0-9_-]{43}$/;

function isExactProjectId(value) {
  return typeof value === 'string' && PROJECT_ID.test(value) && !/[\r\n\u2028\u2029]$/.test(value);
}

function isAllowedAppUrl(value) {
  try {
    const url = new URL(value);
    return url.href === APP_URL && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

function createExternalWindowOpenHandler(openExternal) {
  return (details) => {
    const url = typeof details?.url === 'string' ? details.url : '';
    if (EXTERNAL_WINDOW_URLS.has(url)) {
      try { void Promise.resolve(openExternal(url)).catch(() => {}); } catch {}
    }
    return { action: 'deny' };
  };
}

function contentSecurityPolicy(html) {
  const scriptHashes = [...html.matchAll(/<script(?=[\s>])([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((match) => !/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1]))
    .map((match) => `sha256-${crypto.createHash('sha256').update(match[2], 'utf8').digest('base64')}`);
  const scriptSources = ["'self'", ...scriptHashes.map((hash) => `'${hash}'`), 'blob:'].join(' ');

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

function createManagementCapabilityHandler(trustedWebContents, nativeSecretDeliveryAvailable = false) {
  return (event, ...args) => {
    if (
      args.length > 0
      || event?.sender !== trustedWebContents
      || event.senderFrame !== trustedWebContents.mainFrame
      || event.senderFrame?.url !== APP_URL
    ) throw new Error('Unauthorized management capability request');

    return Object.freeze({
      status: 'available',
      nativeSecretDeliveryAvailable: nativeSecretDeliveryAvailable === true,
      runtimeValidated: false,
    });
  };
}

function assertTrustedManagementRegistryRequest(event, trustedWebContents, args) {
  if (
    !Array.isArray(args)
    || args.length !== 1
    || !isExactProjectId(args[0])
    || event?.sender !== trustedWebContents
    || event.senderFrame !== trustedWebContents.mainFrame
    || event.senderFrame?.url !== APP_URL
  ) throw new Error('Unauthorized management registry request');
}

function assertTrustedProjectClientRevokeRequest(event, trustedWebContents, args) {
  if (
    !Array.isArray(args)
    || args.length !== 2
    || !isExactProjectId(args[0])
    || typeof args[1] !== 'string'
    || !CLIENT_HANDLE.test(args[1])
    || event?.sender !== trustedWebContents
    || event.senderFrame !== trustedWebContents.mainFrame
    || event.senderFrame?.url !== APP_URL
  ) throw new Error('Unauthorized management revoke request');
}

function assertTrustedProjectClientIssueRequest(event, trustedWebContents, args) {
  if (
    !Array.isArray(args)
    || args.length !== 4
    || !isExactProjectId(args[0])
    || typeof args[1] !== 'string'
    || !CLIENT_ID.test(args[1])
    || typeof args[2] !== 'boolean'
    || typeof args[3] !== 'boolean'
    || event?.sender !== trustedWebContents
    || event.senderFrame !== trustedWebContents.mainFrame
    || event.senderFrame?.url !== APP_URL
  ) throw new Error('Unauthorized management issue request');
}

function assertTrustedProjectClientRotateRequest(event, trustedWebContents, args) {
  if (
    !Array.isArray(args)
    || args.length !== 2
    || !isExactProjectId(args[0])
    || typeof args[1] !== 'string'
    || !CLIENT_HANDLE.test(args[1])
    || event?.sender !== trustedWebContents
    || event.senderFrame !== trustedWebContents.mainFrame
    || event.senderFrame?.url !== APP_URL
  ) throw new Error('Unauthorized management rotate request');
}

function assertTrustedProjectClientPermissionsRequest(event, trustedWebContents, args) {
  if (
    !Array.isArray(args)
    || args.length !== 4
    || !isExactProjectId(args[0])
    || typeof args[1] !== 'string'
    || !CLIENT_HANDLE.test(args[1])
    || typeof args[2] !== 'boolean'
    || typeof args[3] !== 'boolean'
    || event?.sender !== trustedWebContents
    || event.senderFrame !== trustedWebContents.mainFrame
    || event.senderFrame?.url !== APP_URL
  ) throw new Error('Unauthorized management permission update request');
}

function assertTrustedManagementLocaleRequest(event, trustedWebContents, args) {
  if (!Array.isArray(args) || args.length !== 1 || !MANAGEMENT_LOCALES.has(args[0])
    || event?.sender !== trustedWebContents || event.senderFrame !== trustedWebContents.mainFrame
    || event.senderFrame?.url !== APP_URL) throw new Error('Unauthorized management locale request');
}

module.exports = {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  MANAGEMENT_ISSUE_CLIENT_CHANNEL,
  MANAGEMENT_REGISTRY_CHANNEL,
  MANAGEMENT_REVOKE_CLIENT_CHANNEL,
  MANAGEMENT_ROTATE_CLIENT_CHANNEL,
  MANAGEMENT_UPDATE_CLIENT_PERMISSIONS_CHANNEL,
  MANAGEMENT_LOCALE_CHANNEL,
  assertTrustedManagementRegistryRequest,
  assertTrustedProjectClientIssueRequest,
  assertTrustedProjectClientRevokeRequest,
  assertTrustedProjectClientRotateRequest,
  assertTrustedProjectClientPermissionsRequest,
  assertTrustedManagementLocaleRequest,
  contentSecurityPolicy,
  createExternalWindowOpenHandler,
  createManagementCapabilityHandler,
  isExactProjectId,
  isAllowedAppUrl,
};
