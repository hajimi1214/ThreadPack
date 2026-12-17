import type { Change, CleanOptions, CleanStats, HandoffSummary, IntegrityReport, Message, OutputLanguage, RecentSelectionMode, Role } from '../core';

export interface ConversationInfo { id: string; title: string; source: string; messageCount: number }
export interface ParseInfo {
  archiveId: number;
  format: string;
  warnings: string[];
  sourceBytes: number;
  integrity?: IntegrityReport;
  conversations: ConversationInfo[];
}
export interface CleanSummary {
  conversation: ConversationInfo;
  stats: CleanStats;
  warnings: string[];
  revision: number;
  changedMessageCount: number;
}
export interface PreviewMessage {
  message: Message;
  index: number;
  bytes: number;
  changes: Change[];
  shortened: boolean;
}
export interface QueryResult { items: PreviewMessage[]; total: number; page: number; pageCount: number }
export interface ExportResult { buffer: ArrayBuffer; filename: string; mimeType: string }
export interface ExportSourceSessionResult extends ExportResult {
  platform: import('../core').SourcePlatform;
  sourceId?: string;
  format: string;
  messageCount: number;
  sourceBytes: number;
}
export interface ExcerptExportResult extends ExportResult { messageCount: number }
export interface SnippetPreview {
  id: string; language: string; messageIndex: number; fenceIndex: number;
  lines: number; characters: number; preview: string; shortened: boolean;
}
export interface SnippetFilters { query?: string; language?: string }
export interface SnippetQueryResult {
  items: SnippetPreview[]; total: number; allTotal: number; page: number; pageCount: number;
  languages: { language: string; count: number }[];
}
export interface SnippetArchiveResult extends ExportResult { snippetCount: number }
export interface ContextBundleResult extends ExportResult {
  fileCount: number;
  snippetCount: number;
  handoffIncluded: boolean;
}
export interface CopyMessageResult { text: string }
export interface MessageReviewExcerpt { text: string; shortened: boolean; imageHidden: boolean }
export interface CompareMessageResult { original: MessageReviewExcerpt; cleaned: MessageReviewExcerpt; changes: Change[] }
export interface HandoffNotes { goal: string; decisions: string; constraints: string; nextSteps: string }
export interface HandoffResult { text: string; summary: HandoffSummary }
export interface PinNumbersResult { pinnedMessages: { number: number; fingerprint: string }[] }
export interface PinIdsResult { pinnedIds: string[] }
export interface ImportProgress { loaded: number; total: number }
interface RequestBase { id: number }
interface Selection { archiveId: number; conversationId: string }
interface RevisionSelection extends Selection { revision: number }
export interface ParseRequest extends RequestBase {
  type: 'parse'; archiveId: number; keepArchiveId: number | null;
  text?: string; filename?: string; file?: File;
}
export interface ParseProjectSessionRequest extends RequestBase {
  type: 'parse-project-session'; archiveId: number; keepArchiveId: number | null; text: string;
}
export interface PinNumbersRequest extends RequestBase, Selection { type: 'pin-numbers'; pinnedIds: string[] }
export interface PinIdsRequest extends RequestBase, Selection { type: 'pin-ids'; pinnedMessages: { number: number; fingerprint: string }[] }
export interface CleanRequest extends RequestBase, Selection { type: 'clean'; options: CleanOptions }
export interface PreviewFilters {
  mode: 'cleaned' | 'original'; query: string; role: 'all' | Role;
  changedOnly: boolean; pinnedOnly: boolean; pinnedIds: string[];
}
export interface QueryRequest extends RequestBase, RevisionSelection, PreviewFilters {
  type: 'query'; page: number; pageSize: 30;
}
export interface ExportRequest extends RequestBase, RevisionSelection { type: 'export'; format: 'markdown' | 'jsonl' | 'report'; language?: OutputLanguage }
export interface ExportSourceSessionRequest extends RequestBase, Selection { type: 'export-source-session' }
export interface ExportExcerptRequest extends RequestBase, RevisionSelection, PreviewFilters { type: 'export-excerpt'; format: 'markdown' | 'jsonl'; language?: OutputLanguage }
export interface CopyMessageRequest extends RequestBase, RevisionSelection { type: 'copy-message'; messageId: string; mode: 'cleaned' | 'original' }
export interface CompareMessageRequest extends RequestBase, RevisionSelection { type: 'compare-message'; messageId: string }
export interface QuerySnippetsRequest extends RequestBase, RevisionSelection, SnippetFilters { type: 'query-snippets'; page: number; pageSize: 20 }
export interface ExportSnippetsRequest extends RequestBase, RevisionSelection, SnippetFilters { type: 'export-snippets' }
export interface CopySnippetRequest extends RequestBase, RevisionSelection { type: 'copy-snippet'; snippetId: string }
export interface ExportSnippetRequest extends RequestBase, RevisionSelection { type: 'export-snippet'; snippetId: string }
export interface HandoffRequest extends RequestBase, RevisionSelection {
  type: 'handoff'; notes: HandoffNotes; pinnedIds: string[];
  projectContext?: string;
  recentCount: number; recentMode?: RecentSelectionMode; language?: OutputLanguage; maxCharacters: number;
}
export interface ExportBundleRequest extends RequestBase, RevisionSelection {
  type: 'export-bundle';
  notes?: HandoffNotes;
  pinnedIds?: string[];
  recentCount?: number;
  recentMode?: RecentSelectionMode;
  language?: OutputLanguage;
  maxCharacters?: number;
}
export interface ClearRequest extends RequestBase { type: 'clear' }
export type WorkerRequest = ParseRequest | ParseProjectSessionRequest | PinNumbersRequest | PinIdsRequest | CleanRequest | QueryRequest | ExportRequest | ExportSourceSessionRequest | ExportExcerptRequest | CopyMessageRequest | CompareMessageRequest | QuerySnippetsRequest | ExportSnippetsRequest | CopySnippetRequest | ExportSnippetRequest | HandoffRequest | ExportBundleRequest | ClearRequest;
export type WorkerResult = ParseInfo | PinNumbersResult | PinIdsResult | CleanSummary | QueryResult | SnippetQueryResult | SnippetArchiveResult | ContextBundleResult | ExportResult | ExportSourceSessionResult | ExcerptExportResult | CopyMessageResult | CompareMessageResult | HandoffResult | null;
export type WorkerResponse = { id: number; data: WorkerResult } | { id: number; error: string } | { id: number; progress: ImportProgress };
export interface WorkerResultMap { parse: ParseInfo; 'parse-project-session': ParseInfo; 'pin-numbers': PinNumbersResult; 'pin-ids': PinIdsResult; clean: CleanSummary; query: QueryResult; export: ExportResult; 'export-source-session': ExportSourceSessionResult; 'export-excerpt': ExcerptExportResult; 'copy-message': CopyMessageResult; 'compare-message': CompareMessageResult; 'query-snippets': SnippetQueryResult; 'export-snippets': SnippetArchiveResult; 'copy-snippet': CopyMessageResult; 'export-snippet': ExportResult; handoff: HandoffResult; 'export-bundle': ContextBundleResult; clear: null }
