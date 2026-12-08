const crypto = require('node:crypto');

const APP_URL = 'threadpack://app/index.html';
const MANAGEMENT_CAPABILITY_CHANNEL = 'threadpack:management:get-capability';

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
  return Object.freeze({ status: 'unavailable', reason: 'management-adapter-not-implemented' });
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

module.exports = {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
  isAllowedAppUrl,
  unavailableManagementCapability,
};
