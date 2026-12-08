const crypto = require('node:crypto');

const APP_URL = 'threadpack://app/index.html';
const MANAGEMENT_CAPABILITY_CHANNEL = 'threadpack:management:get-capability';
const MANAGEMENT_REGISTRY_CHANNEL = 'threadpack:management:select-client-registry';
const MANAGEMENT_REVOKE_CLIENT_CHANNEL = 'threadpack:management:revoke-client';
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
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

function unavailableManagementCapability() {
  return Object.freeze({ status: 'unavailable', reason: 'credential-lifecycle-not-implemented' });
}

function createManagementCapabilityHandler(trustedWebContents) {
  return (event, ...args) => {
    if (
      args.length > 0
      || event?.sender !== trustedWebContents
      || event.senderFrame !== trustedWebContents.mainFrame
      || event.senderFrame?.url !== APP_URL
    ) throw new Error('Unauthorized management capability request');

    return unavailableManagementCapability();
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

module.exports = {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  MANAGEMENT_REGISTRY_CHANNEL,
  MANAGEMENT_REVOKE_CLIENT_CHANNEL,
  assertTrustedManagementRegistryRequest,
  assertTrustedProjectClientRevokeRequest,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
  isExactProjectId,
  isAllowedAppUrl,
  unavailableManagementCapability,
};
