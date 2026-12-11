import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Lang } from '../i18n';
import type { MemoryEvidence } from './memory-types';
import { loadEvidenceSource, uniqueExactQuoteRange } from './evidence-source-view';
import type { EvidenceSourceSnapshot } from './evidence-source-view';

export interface EvidenceSourceViewerLabels {
  open: string;
  close: string;
  loading: string;
  unavailable: string;
  retry: string;
  sourceHint: string;
  legacyHint: string;
  version: string;
  message: string;
  role: string;
  roles: Record<EvidenceSourceSnapshot['role'], string>;
  showMore: string;
  progress: string;
  timeUnavailable: string;
  repositoryChooseFile: string;
  repositoryClear: string;
  repositoryDisclaimer: string;
  repositoryUnsupportedType: string;
  repositoryTooLarge: string;
  repositoryInvalidText: string;
  repositoryReadFailed: string;
}

interface Props {
  projectId: string;
  evidence: MemoryEvidence;
  labels: EvidenceSourceViewerLabels;
  lang: Lang;
}

type SourceView =
  | { state: 'closed' | 'loading' | 'unavailable' }
  | { state: 'ready'; source: EvidenceSourceSnapshot; shown: number };

const SOURCE_CHUNK_CHARACTERS = 12_000;
const MAX_LOCAL_SOURCE_BYTES = 1024 * 1024;

export default function EvidenceSourceViewer(props: Props) {
  const { projectId, evidence } = props;
  // Remounting clears both visible content and outstanding requests when a citation changes project or source.
  const identity = JSON.stringify([projectId, evidence.id, evidence.kind, evidence.projectId, evidence.sessionId,
    evidence.version, evidence.messageId, evidence.revisionFingerprint, evidence.reference, evidence.quote, evidence.commit, evidence.command]);
  if (evidence.kind === 'repository' || evidence.kind === 'test') {
    return <LocalEvidenceSourceViewer key={identity} labels={props.labels} evidence={evidence} />;
  }
  if (evidence.kind !== 'conversation') return null;
  return <EvidenceSourceView key={identity} {...props} />;
}

function EvidenceSourceView({ projectId, evidence, labels, lang }: Props) {
  const [view, setView] = useState<SourceView>({ state: 'closed' });
  const requestSequence = useRef(0);
  const focusSourceOnReady = useRef(false);
  const sourceContent = useRef<HTMLPreElement>(null);
  const panelId = useId();
  useEffect(() => () => { ++requestSequence.current; }, []);
  useLayoutEffect(() => {
    if (view.state === 'ready' && focusSourceOnReady.current) {
      focusSourceOnReady.current = false;
      sourceContent.current?.focus();
    }
  }, [view.state]);

  async function openSource(retry = false) {
    if (retry) focusSourceOnReady.current = true;
    const request = ++requestSequence.current;
    setView({ state: 'loading' });
    try {
      const source = await loadEvidenceSource(projectId, evidence);
      if (request === requestSequence.current) setView({ state: 'ready', source,
        shown: Math.min(SOURCE_CHUNK_CHARACTERS, source.content.length) });
    } catch {
      if (request === requestSequence.current) setView({ state: 'unavailable' });
    }
  }

  function closeSource() {
    ++requestSequence.current;
    focusSourceOnReady.current = false;
    setView({ state: 'closed' });
  }

  const open = view.state !== 'closed';
  const timestamp = view.state === 'ready' && view.source.timestamp ? new Date(view.source.timestamp) : null;
  const validTimestamp = timestamp !== null && !Number.isNaN(timestamp.getTime());
  const timestampLabel = validTimestamp
    ? new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp!)
    : labels.timeUnavailable;

  return <div className="memory-evidence-source">
    <button type="button" className="text-button" aria-expanded={open} aria-controls={panelId}
      onClick={() => open ? closeSource() : void openSource()}>{open ? labels.close : labels.open}</button>
    {open && <div className="memory-evidence-source-panel" id={panelId} role="region" aria-label={labels.open}>
      {view.state === 'loading' && <p role="status">{labels.loading}</p>}
      {view.state === 'unavailable' && <>
        <p role="alert">{labels.unavailable}</p>
        <button type="button" className="text-button" onClick={() => void openSource(true)}>{labels.retry}</button>
      </>}
      {view.state === 'ready' && <>
        <p>{labels.sourceHint}</p>
        {!view.source.revisionFingerprintMatched && <p>{labels.legacyHint}</p>}
        <p>{view.source.sourceName}</p>
        <p>{labels.version.replace('{version}', String(view.source.version))}
          {' · '}{labels.message.replace('{messageId}', view.source.messageId)}
          {' · '}{labels.role}: {labels.roles[view.source.role]}</p>
        {view.source.timestamp && <p>{validTimestamp
          ? <time dateTime={timestamp!.toISOString()}>{timestampLabel}</time>
          : labels.timeUnavailable}</p>}
        <pre ref={sourceContent} className="memory-evidence-source-content" tabIndex={0}>{renderSourceExcerpt(view.source, view.shown)}</pre>
        <p aria-live="polite">{labels.progress.replace('{shown}', String(view.shown)).replace('{total}', String(view.source.content.length))}</p>
        {view.shown < view.source.content.length && <button type="button" className="text-button" onClick={() => {
          setView({ ...view, shown: Math.min(view.shown + SOURCE_CHUNK_CHARACTERS, view.source.content.length) });
        }}>{labels.showMore}</button>}
      </>}
    </div>}
  </div>;
}

function renderSourceExcerpt(source: EvidenceSourceSnapshot, shown: number) {
  return renderSourceContent(source.content, source.quoteRange, shown);
}

function renderSourceContent(content: string, quoteRange: { start: number; end: number } | undefined, shown: number) {
  if (!quoteRange || quoteRange.end > shown) return content.slice(0, shown);
  return <>{content.slice(0, quoteRange.start)}<mark>{content.slice(quoteRange.start, quoteRange.end)}</mark>
    {content.slice(quoteRange.end, shown)}</>;
}

type LocalSourceView =
  | { state: 'empty' | 'loading' }
  | { state: 'unavailable'; reason: 'unsupportedType' | 'tooLarge' | 'invalidText' | 'readFailed' }
  | { state: 'ready'; name: string; content: string; quoteRange?: { start: number; end: number }; shown: number };

function LocalEvidenceSourceViewer({ labels, evidence }: { labels: EvidenceSourceViewerLabels; evidence: MemoryEvidence }) {
  const [view, setView] = useState<LocalSourceView>({ state: 'empty' });
  const requestSequence = useRef(0);
  const retryFile = useRef<File | null>(null);
  useEffect(() => () => { ++requestSequence.current; }, []);

  async function selectFile(file: File | undefined) {
    if (!file) return;
    retryFile.current = file;
    const request = ++requestSequence.current;
    if (!file.type.startsWith('text/') && !/\.(txt|md|markdown|json|jsonl|yaml|yml|toml|xml|html|css|scss|js|jsx|ts|tsx|mjs|cjs|py|rs|go|java|c|h|cpp|hpp|sh|sql|log)$/i.test(file.name)) {
      setView({ state: 'unavailable', reason: 'unsupportedType' });
      return;
    }
    if (file.size > MAX_LOCAL_SOURCE_BYTES) {
      setView({ state: 'unavailable', reason: 'tooLarge' });
      return;
    }
    setView({ state: 'loading' });
    let bytes: ArrayBuffer;
    try {
      bytes = await file.arrayBuffer();
    } catch {
      if (request === requestSequence.current) setView({ state: 'unavailable', reason: 'readFailed' });
      return;
    }
    if (bytes.byteLength > MAX_LOCAL_SOURCE_BYTES) {
      if (request === requestSequence.current) setView({ state: 'unavailable', reason: 'tooLarge' });
      return;
    }
    let content: string;
    try {
      content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (cause) {
      if (request === requestSequence.current) setView({ state: 'unavailable',
        reason: cause instanceof TypeError ? 'invalidText' : 'readFailed' });
      return;
    }
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(content)) {
      if (request === requestSequence.current) setView({ state: 'unavailable', reason: 'invalidText' });
      return;
    }
    if (request === requestSequence.current) setView({ state: 'ready', name: file.name, content,
      quoteRange: uniqueExactQuoteRange(content, evidence.quote),
      shown: Math.min(SOURCE_CHUNK_CHARACTERS, content.length) });
  }

  const unavailableLabel = view.state === 'unavailable' ? {
    unsupportedType: labels.repositoryUnsupportedType,
    tooLarge: labels.repositoryTooLarge,
    invalidText: labels.repositoryInvalidText,
    readFailed: labels.repositoryReadFailed,
  }[view.reason] : '';

  return <div className="memory-evidence-source">
    <div className="memory-evidence-source-panel" aria-busy={view.state === 'loading'}>
      <p>{labels.repositoryDisclaimer}</p>
      <label>
        <span>{labels.repositoryChooseFile}</span>
        <input type="file" accept=".txt,.md,.markdown,.json,.jsonl,.yaml,.yml,.toml,.xml,.html,.css,.scss,.js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.rs,.go,.java,.c,.h,.cpp,.hpp,.sh,.sql,.log,text/plain" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void selectFile(file);
        }} />
      </label>
      {(view.state === 'loading' || view.state === 'ready') && <button type="button" className="text-button" onClick={() => {
        ++requestSequence.current;
        retryFile.current = null;
        setView({ state: 'empty' });
      }}>{labels.repositoryClear}</button>}
      {view.state === 'unavailable' && <p role="alert">{unavailableLabel}</p>}
      {view.state === 'unavailable' && view.reason === 'readFailed' && retryFile.current && <button type="button" className="text-button" onClick={() => void selectFile(retryFile.current ?? undefined)}>{labels.retry}</button>}
      {view.state === 'ready' && <>
        <p>{view.name}</p>
        <pre className="memory-evidence-source-content" tabIndex={0}>{renderSourceContent(view.content, view.quoteRange, view.shown)}</pre>
        <p aria-live="polite">{labels.progress.replace('{shown}', String(view.shown)).replace('{total}', String(view.content.length))}</p>
        {view.shown < view.content.length && <button type="button" className="text-button" onClick={() => {
          setView({ ...view, shown: Math.min(view.shown + SOURCE_CHUNK_CHARACTERS, view.content.length) });
        }}>{labels.showMore}</button>}
      </>}
    </div>
  </div>;
}
