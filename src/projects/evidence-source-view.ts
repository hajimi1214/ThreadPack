import { sha256Fingerprint } from '../handoff-draft';
import { indexEvidenceMessages } from './evidence-binding';
import type { MemoryEvidence } from './memory-types';
import { getProjectSession } from './store';
import type { ProjectSessionContent } from './store';

export interface EvidenceSourceSnapshot {
  sessionId: string;
  version: number;
  sourceName: string;
  messageId: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  timestamp?: string;
  content: string;
  quoteRange?: { start: number; end: number };
  revisionFingerprintMatched: boolean;
}

export type EvidenceSessionReader = (projectId: string, sessionId: string, version: number) => Promise<ProjectSessionContent>;

const unavailable = () => new Error('The saved evidence source is unavailable.');
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Return a JavaScript string range only when the exact excerpt occurs once. */
export function uniqueExactQuoteRange(content: string, quote: string): { start: number; end: number } | undefined {
  if (!quote) return undefined;
  const start = content.indexOf(quote);
  if (start < 0 || content.indexOf(quote, start + 1) >= 0) return undefined;
  return { start, end: start + quote.length };
}

/** Read the cited local revision only. An unavailable historical version must never become a latest-version lookup. */
export async function loadEvidenceSource(projectId: string, evidence: MemoryEvidence,
  readSession: EvidenceSessionReader = getProjectSession): Promise<EvidenceSourceSnapshot> {
  const { kind, projectId: evidenceProjectId, sessionId, version, messageId, revisionFingerprint } = evidence;
  if (!nonempty(projectId) || kind !== 'conversation' || !nonempty(sessionId) || !nonempty(messageId)
    || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1
    || evidenceProjectId !== undefined && evidenceProjectId !== projectId) throw unavailable();

  let saved: ProjectSessionContent;
  try { saved = await readSession(projectId, sessionId, version); }
  catch { throw unavailable(); }
  if (!saved?.summary || saved.summary.projectId !== projectId || saved.summary.id !== sessionId
    || saved.version !== version || typeof saved.content !== 'string' || typeof saved.sourceName !== 'string') throw unavailable();

  // The database's own integrity check does not replace the fingerprint retained by this citation.
  const revisionFingerprintMatched = revisionFingerprint !== undefined;
  if (revisionFingerprintMatched && (typeof revisionFingerprint !== 'string'
    || await sha256Fingerprint(saved.content) !== revisionFingerprint)) throw unavailable();

  let messages: ReturnType<typeof indexEvidenceMessages>;
  try { messages = indexEvidenceMessages(saved.content); }
  catch { throw unavailable(); }
  const message = messages.get(messageId);
  if (!message) throw unavailable();

  return {
    sessionId, version, sourceName: saved.sourceName, messageId,
    role: message.role as EvidenceSourceSnapshot['role'],
    ...(message.timestamp === undefined ? {} : { timestamp: message.timestamp }),
    content: message.content, quoteRange: uniqueExactQuoteRange(message.content, evidence.quote), revisionFingerprintMatched,
  };
}
