import { Buffer } from 'node:buffer';
import type { ProjectMemoryProjectionIndex } from '../src/projects/memory-types';

export const BOUNDED_CONTEXT_DEFAULT_BYTES = 24_576;
export const BOUNDED_CONTEXT_MIN_BYTES = 4_096;
export const BOUNDED_CONTEXT_MAX_BYTES = 262_144;
export const BOUNDED_CONTEXT_DEFAULT_PAGE_SIZE = 100;
export const BOUNDED_CONTEXT_MAX_PAGE_SIZE = 500;

export interface McpBoundedSnapshot {
  projectId: string;
  projectionVersion: 1;
  stateKey: string;
  sourceVersion: string;
}

export interface McpBoundedResponseBudget {
  limitBytes: number;
  usedBytes: number;
  unit: 'utf-8-bytes';
  scope: 'jsonrpc-response-line-including-lf';
}

export type McpBoundedErrorCode = 'INVALID_ARGUMENT' | 'BUDGET_TOO_SMALL' | 'SNAPSHOT_CHANGED' | 'INDEX_ROW_TOO_LARGE';

export interface McpBoundedResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent: Record<string, unknown>;
  isError: boolean;
}

const fixedMessages: Record<McpBoundedErrorCode, string> = {
  INVALID_ARGUMENT: 'The bounded context request is invalid.',
  BUDGET_TOO_SMALL: 'Increase maxBytes to fit the required bounded response.',
  SNAPSHOT_CHANGED: 'The project snapshot changed. Restart the bounded read with a new context snapshot.',
  INDEX_ROW_TOO_LARGE: 'A complete projection index row does not fit this response budget. Increase maxBytes.',
};

export function isSafeBoundedRequestId(value: unknown): value is number | string {
  return typeof value === 'number' ? Number.isSafeInteger(value)
    : typeof value === 'string' && value.length <= 200;
}

export function isBoundedByteLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
    && value >= BOUNDED_CONTEXT_MIN_BYTES && value <= BOUNDED_CONTEXT_MAX_BYTES;
}

export function parseBoundedSnapshot(value: unknown): McpBoundedSnapshot | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const snapshot = value as Record<string, unknown>;
  if (Object.keys(snapshot).length !== 4
    || !Object.keys(snapshot).every(key => ['projectId', 'projectionVersion', 'stateKey', 'sourceVersion'].includes(key))
    || typeof snapshot.projectId !== 'string' || !snapshot.projectId || snapshot.projectId.length > 200
    || snapshot.projectionVersion !== 1
    || typeof snapshot.stateKey !== 'string' || !/^pm1-[a-f0-9]{32}$/.test(snapshot.stateKey)
    || typeof snapshot.sourceVersion !== 'string' || !/^[a-f0-9]{64}$/.test(snapshot.sourceVersion)) return undefined;
  return snapshot as unknown as McpBoundedSnapshot;
}

export function boundedSnapshotMatches(expected: McpBoundedSnapshot, actual: McpBoundedSnapshot): boolean {
  return expected.projectId === actual.projectId
    && expected.projectionVersion === actual.projectionVersion
    && expected.stateKey === actual.stateKey
    && expected.sourceVersion === actual.sourceVersion;
}

function responseBudget(limitBytes: number, usedBytes: number): McpBoundedResponseBudget {
  return { limitBytes: limitBytes, usedBytes, unit: 'utf-8-bytes', scope: 'jsonrpc-response-line-including-lf' };
}

function attachBudget(result: McpBoundedResult, budget: McpBoundedResponseBudget): McpBoundedResult {
  return { ...result, structuredContent: { ...result.structuredContent, responseBudget: budget } };
}

/** Serialize and count the complete JSON-RPC response line, including its final LF. */
export function serializeBoundedResponseLine(id: number | string | null, result: McpBoundedResult, maxBytes: number): string | undefined {
  if (!isBoundedByteLimit(maxBytes)) return undefined;
  let usedBytes = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    const budgeted = attachBudget(result, responseBudget(maxBytes, usedBytes));
    const line = `${JSON.stringify({ jsonrpc: '2.0', id, result: budgeted })}\n`;
    const nextUsedBytes = Buffer.byteLength(line, 'utf8');
    if (nextUsedBytes === usedBytes) return nextUsedBytes <= maxBytes ? line : undefined;
    usedBytes = nextUsedBytes;
  }
  return undefined;
}

/** Retry with strictly smaller body allowances; do not assume serialized size is monotone. */
export function findFittingBoundedResponseLine(
  id: number | string | null,
  maxBytes: number,
  build: (bodyCharacters: number) => McpBoundedResult | undefined,
): string | undefined {
  if (!isBoundedByteLimit(maxBytes)) return undefined;
  let bodyCharacters = Math.min(100_000, maxBytes);
  for (let attempt = 0; attempt < 9; attempt++) {
    const result = build(bodyCharacters);
    if (result === undefined) return undefined;
    const line = serializeBoundedResponseLine(id, result, maxBytes);
    if (line !== undefined) return line;
    if (bodyCharacters <= 1_000) break;
    bodyCharacters = Math.max(1_000, Math.floor(bodyCharacters / 2));
  }
  return undefined;
}

export function createBoundedErrorResult(code: McpBoundedErrorCode): McpBoundedResult {
  const message = fixedMessages[code];
  return {
    content: [{ type: 'text', text: message }],
    structuredContent: {
      code,
      ...(code === 'SNAPSHOT_CHANGED' ? { restartRequired: true } : {}),
    },
    isError: true,
  };
}

export function boundedProtocolErrorLine(id: unknown, message: 'Invalid JSON-RPC request.' | 'ThreadPack could not read the authorized project context.'
  | 'The project backup changed while this request was being prepared. Refresh it and retry.',
  maxBytes = BOUNDED_CONTEXT_DEFAULT_BYTES): string {
  const safeId = isSafeBoundedRequestId(id) ? id : null;
  const line = `${JSON.stringify({ jsonrpc: '2.0', id: safeId, error: { code: message === 'Invalid JSON-RPC request.' ? -32600 : -32000, message } })}\n`;
  // The fixed public error and any safe ID fit the minimum limit, even when all
  // 200 code units require six-byte JSON escapes. Still measure the final line.
  const limit = isBoundedByteLimit(maxBytes) ? maxBytes : BOUNDED_CONTEXT_DEFAULT_BYTES;
  if (Buffer.byteLength(line, 'utf8') <= limit) return line;
  return `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC request.' } })}\n`;
}

export function boundedToolErrorLine(id: number | string | null, code: McpBoundedErrorCode, maxBytes: number): string {
  return serializeBoundedResponseLine(id, createBoundedErrorResult(code), maxBytes)
    ?? serializeBoundedResponseLine(id, createBoundedErrorResult('BUDGET_TOO_SMALL'), BOUNDED_CONTEXT_MIN_BYTES)!;
}

export function boundedLineFits(line: string, maxBytes: number): boolean {
  return isBoundedByteLimit(maxBytes) && Buffer.byteLength(line, 'utf8') <= maxBytes;
}

export type ProjectionIndexEntry = { id: string; recordKey: string; status: ProjectMemoryProjectionIndex['facts'][string]['status'] };
