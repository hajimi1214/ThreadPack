import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseInput } from '../../../../../src/core/parser.ts';
import { parseAISuggestionResponse } from '../../../../../src/projects/memory-ai.ts';
import {
  bindNewConversationEvidence, indexEvidenceMessages, prepareEvidenceRevision,
} from '../../../../../src/projects/evidence-binding.ts';
import type { Message } from '../../../../../src/core/types.ts';

const scriptPath = fileURLToPath(import.meta.url);
const outputPath = scriptPath.replace(/\.mts$/, '.json');
const panelPath = fileURLToPath(new URL('../../../../../src/projects/ProjectMemoryPanel.tsx', import.meta.url));
const panelBytes = readFileSync(panelPath);
const panel = panelBytes.toString('utf8');
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const helperMarker = 'function safeEvidenceMessages(content: string): Message[] {';
const helperStart = panel.indexOf(helperMarker);
const helperEndMatch = /\r?\n}\r?\n/.exec(panel.slice(helperStart));
const helperEnd = helperEndMatch ? helperStart + helperEndMatch.index + helperEndMatch[0].trimEnd().length : -1;
assert.ok(helperStart >= 0 && helperEnd > helperStart);
const helperSource = panel.slice(helperStart, helperEnd);
assert.ok(helperSource.includes('indexEvidenceMessages(content)'));
// Execute the actual private production helper body after erasing its two
// TypeScript-only annotations. No React component or browser is started.
const helperJavascript = helperSource
  .replace(helperMarker, 'function safeEvidenceMessages(content) {')
  .replace(" as Message['role']", '');
const fixedHelper = new Function('indexEvidenceMessages', `${helperJavascript}; return safeEvidenceMessages;`)(indexEvidenceMessages) as (content: string) => Message[];

const projectId = 'synthetic-restored-project';
const sessionId = 'selector-031';
const marker = `SYNTHETIC_AI_SOURCE:${sessionId}`;
const content = JSON.stringify({ id: 'selector-message', role: 'user', content: marker }) + '\n';
const revision = await prepareEvidenceRevision({ projectId, sessionId, version: 1,
  fingerprint: digest(content), content,
  sourceIdentity: { platform: 'generic', sourceName: `${sessionId}.jsonl`, sourceId: sessionId } });
const checkPath = async (path: string, messages: Message[]) => {
  const source = { sessionId, version: 1, title: 'Shared extraction conversation',
    messageId: messages[0]!.id, role: messages[0]!.role, content: messages[0]!.content };
  const response = { choices: [{ message: { content: JSON.stringify({ facts: [{
    category: 'constraint', topic: 'Synthetic selector provider',
    statement: 'Only deliberately selected saved evidence is submitted by this synthetic test.',
    status: 'confirmed', evidence: [{ sessionId, version: 1, messageId: source.messageId, quote: marker }],
  }] }) } }] };
  const proposals = parseAISuggestionResponse(response, [source]);
  let bindingStatus: string | null = null;
  let bindingError: string | null = null;
  try {
    const bound = await bindNewConversationEvidence({ id: 'diagnostic-evidence', kind: 'conversation',
      reference: '', quote: proposals[0]!.evidence[0]!.quote, projectId, sourceProjectId: projectId,
      sessionId, version: 1, messageId: source.messageId, recordedAt: 1, verification: 'source-matched' }, revision);
    bindingStatus = bound.bindingStatus;
  } catch (value) { bindingError = (value as Error).message; }
  return { path, chosenMessageId: source.messageId, rawIndexedIds: [...revision.messages.keys()],
    proposalCount: proposals.length, claimedStatusRemoved: !Object.hasOwn(proposals[0]!, 'status'),
    bindingStatus, bindingError };
};
const oldArchive = parseInput(content, 'threadpack-session.jsonl');
const before = await checkPath('previous general-importer helper', oldArchive.conversations[0]!.messages);
const after = await checkPath('fixed actual private production helper', fixedHelper(content));
assert.equal(before.chosenMessageId, 'message-1');
assert.equal(before.bindingError, 'The selected evidence message is unavailable in that saved version.');
assert.equal(after.chosenMessageId, 'selector-message');
assert.equal(after.bindingStatus, 'source_matched');
assert.equal(after.bindingError, null);
assert.equal(after.claimedStatusRemoved, true);

const timestamp = '2026-01-06T12:00:00.000Z';
const wrapped = [
  { type: 'threadpack_session', version: 2, title: 'Synthetic branches', source: 'ThreadPack',
    branches: [{ id: 'branch-1', headMessageId: 'raw-first', messageIds: ['raw-first'] }], activeBranchId: 'branch-1' },
  { type: 'threadpack_message', message: { id: 'raw-first', role: 'user', timestamp, content: ' first source ' } },
  { type: 'threadpack_event', event: { type: 'synthetic', content: 'retained event' } },
  { type: 'threadpack_message', message: { id: 'raw-history', role: 'assistant', content: 'historical source' } },
].map(record => JSON.stringify(record)).join('\n') + '\n';
const wrappedMessages = fixedHelper(wrapped);
assert.deepEqual(wrappedMessages.map(message => message.id), ['raw-first', 'raw-history']);
assert.deepEqual(wrappedMessages.map(message => message.content), [' first source ', 'historical source']);
assert.equal(wrappedMessages[0]!.timestamp, timestamp);
const canonical = JSON.stringify({ id: 'message-1', role: 'user', content: 'canonical source' }) + '\n';
assert.equal(fixedHelper(canonical)[0]!.id, 'message-1');

const result = {
  kind: 'synthetic pure-function diagnosis and focused helper regression',
  executedAt: new Date().toISOString(),
  command: 'E:\\node\\node.exe --import tsx docs/release/evidence/ultimate-stage8/ai-session-selector-20261207/failure-diagnosis-run-1.mts',
  browserExecuted: false, storeExecuted: false, providerCalled: false,
  sourceIdentity: { panelSha256: digest(panelBytes), helperSha256: digest(helperSource), scriptSha256: digest(readFileSync(scriptPath)) },
  before, after,
  additionalAssertions: { wrappedAllHistoryIdsAndOrderPreserved: true, wrappedEventExcluded: true,
    exactContentAndTimestampPreserved: true, canonicalIdPreserved: true },
  limit: 'Uses the actual private helper body with TypeScript-only annotations erased, plus shared parser/response/binding functions. Does not execute React, IndexedDB, store transactions, HTTP or a browser. The original browser run remains failed; final runtime needs a new production build and the existing spec rerun with its original raw-ID fixture.',
};
writeFileSync(outputPath, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(result, null, 2));
