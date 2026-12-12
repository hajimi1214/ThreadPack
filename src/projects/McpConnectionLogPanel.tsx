import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { TranslationKey } from '../i18n';
import type { Lang } from '../i18n';
import { parseMcpConnectionLogDetails, serializeMcpConnectionLogActivitySummary, MAX_MCP_CONNECTION_LOG_VIEW_BYTES } from './mcp-connection-log-view';
import type { McpConnectionLogEvent, McpConnectionLogEventCounts, McpConnectionLogRecentEvent, McpObservedActivity } from './mcp-connection-log-view';

interface Props {
  t: Record<TranslationKey, string>;
  lang: Lang;
}

type ViewState =
  | { state: 'idle' }
  | (McpObservedActivity & {
    filename: string;
    eventCounts: McpConnectionLogEventCounts;
    recentEvents: McpConnectionLogRecentEvent[];
    hasEarlierEvents: boolean;
    summaryJson: string;
  });

const activityLabels: Record<McpConnectionLogEvent, TranslationKey> = {
  server_started: 'mcpActivityServerStarted',
  client_initialize_received: 'mcpActivityInitializeReceived',
  client_initialized: 'mcpActivityClientInitialized',
  rpc_request: 'mcpActivityRequest',
  tool_call: 'mcpActivityToolCall',
  server_stopped: 'mcpActivityServerStopped',
};

const eventOrder: McpConnectionLogEvent[] = [
  'server_started', 'client_initialize_received', 'client_initialized', 'rpc_request', 'tool_call', 'server_stopped',
];

export default function McpConnectionLogPanel({ t, lang }: Props) {
  const [view, setView] = useState<ViewState>({ state: 'idle' });
  const [readState, setReadState] = useState<'reading' | 'invalid' | 'too-large' | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<'started' | 'failed' | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<'copied' | 'failed' | null>(null);
  const selectionVersion = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const retryFile = useRef<File | null>(null);
  const dateFormatter = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : lang, { dateStyle: 'medium', timeStyle: 'short' });

  async function readLogFile(file: File) {
    retryFile.current = file;
    if (!file) return;

    const currentVersion = ++selectionVersion.current;
    setView({ state: 'idle' });
    setDownloadFeedback(null);
    setCopyFeedback(null);
    if (file.size > MAX_MCP_CONNECTION_LOG_VIEW_BYTES) {
      setReadState('too-large');
      return;
    }

    setReadState('reading');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (selectionVersion.current !== currentVersion) return;
      const result = parseMcpConnectionLogDetails(bytes);
      if (selectionVersion.current === currentVersion) {
        setView({ ...result.activity, filename: file.name, eventCounts: result.eventCounts, recentEvents: result.recentEvents,
          hasEarlierEvents: result.hasEarlierEvents, summaryJson: serializeMcpConnectionLogActivitySummary(result) });
        setReadState(null);
      }
    } catch (error) {
      if (selectionVersion.current === currentVersion) setReadState(error instanceof Error && error.message === 'log-too-large' ? 'too-large' : 'invalid');
    }
  }

  function readLog(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void readLogFile(file);
  }

  function downloadSummary() {
    if (!('summaryJson' in view)) return;
    let objectUrl: string | undefined;
    let anchor: HTMLAnchorElement | undefined;
    try {
      objectUrl = URL.createObjectURL(new Blob([view.summaryJson], { type: 'application/json;charset=utf-8' }));
      anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = 'threadpack-mcp-activity-summary.json';
      document.body.append(anchor);
      anchor.click();
      setDownloadFeedback('started');
    } catch {
      setDownloadFeedback('failed');
    } finally {
      anchor?.remove();
      if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl!), 1500);
    }
  }

  async function copySummary() {
    if (!('summaryJson' in view)) return;
    const currentVersion = selectionVersion.current;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(view.summaryJson);
      if (selectionVersion.current === currentVersion) setCopyFeedback('copied');
    } catch {
      if (selectionVersion.current === currentVersion) setCopyFeedback('failed');
    }
  }

  return <section className="mcp-observed-activity" aria-labelledby="mcp-observed-activity-heading">
    <div>
      <h3 id="mcp-observed-activity-heading">{t.mcpActivityTitle}</h3>
      <p>{t.mcpActivityIntro}</p>
    </div>
    <label className="mcp-activity-file">
      <span>{'summaryJson' in view ? t.mcpActivityReselectToRefresh : t.mcpActivitySelectLog}</span>
      <input ref={fileInput} type="file" accept=".jsonl,.ndjson,application/x-ndjson" onChange={event => void readLog(event)} />
    </label>
    {(view.state !== 'idle' || readState !== null) && <button type="button" className="button secondary small" onClick={() => {
      ++selectionVersion.current;
      setView({ state: 'idle' });
      setReadState(null);
      setDownloadFeedback(null);
      setCopyFeedback(null);
      retryFile.current = null;
      if (fileInput.current) fileInput.current.value = '';
      fileInput.current?.focus();
    }}>{t.mcpActivityClearLog}</button>}
    {'summaryJson' in view && <button type="button" className="button secondary small" onClick={downloadSummary}>
      {t.mcpActivityDownloadSummary}
    </button>}
    {'summaryJson' in view && <button type="button" className="button secondary small" onClick={() => void copySummary()}>
      {t.mcpActivityCopySummary}
    </button>}
    {(view.state !== 'idle' || readState !== null) && <div className="mcp-activity-result" role="status" aria-live="polite">
      {readState === 'reading' && <p>{t.mcpActivityReading}</p>}
      {readState === 'invalid' && <p>{t.mcpActivityInvalid}</p>}
      {readState === 'invalid' && retryFile.current && <button type="button" className="text-button" onClick={() => void readLogFile(retryFile.current!)}>{t.projectSessionRetry}</button>}
      {readState === 'too-large' && <p>{t.mcpActivityTooLarge}</p>}
      {downloadFeedback === 'started' && <p>{t.mcpActivityDownloadStarted}</p>}
      {downloadFeedback === 'failed' && <p>{t.mcpActivityDownloadFailed}</p>}
      {copyFeedback === 'copied' && <p>{t.mcpActivitySummaryCopied}</p>}
      {copyFeedback === 'failed' && <p>{t.mcpActivitySummaryCopyFailed}</p>}
      {(view.state === 'empty' || view.state === 'no-client-activity') && <p>{view.state === 'empty' ? t.mcpActivityEmpty : t.mcpActivityNone}</p>}
      {view.state === 'activity' && <div>
        <strong>{t[activityLabels[view.event]]}</strong>
        <time dateTime={view.timestamp}>{dateFormatter.format(new Date(view.timestamp))}</time>
      </div>}
      {'filename' in view && <>
        <p>{view.filename}</p>
        <dl className="mcp-activity-counts">{eventOrder.map(event => <div key={event}>
          <dt>{t[activityLabels[event]]}</dt><dd>{view.eventCounts[event]}</dd>
        </div>)}</dl>
        <ol className="mcp-activity-timeline" aria-label={t.mcpActivityRecentEvents}>
          {[...view.recentEvents].reverse().map((entry, index) => <li key={`${entry.timestamp}-${entry.event}-${index}`}>
            <strong>{t[activityLabels[entry.event]]}</strong>
            <time dateTime={entry.timestamp}>{dateFormatter.format(new Date(entry.timestamp))}</time>
          </li>)}
        </ol>
        {view.hasEarlierEvents && <p>{t.mcpActivityEarlierEventsOmitted}</p>}
      </>}
      {'serverLifecycle' in view && view.serverLifecycle && <div>
        <strong>{t[activityLabels[view.serverLifecycle.event]]}</strong>
        <time dateTime={view.serverLifecycle.timestamp}>{dateFormatter.format(new Date(view.serverLifecycle.timestamp))}</time>
      </div>}
    </div>}
  </section>;
}
