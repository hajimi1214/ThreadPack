import { useEffect, useMemo, useRef, useState } from 'react';
import type { TranslationKey } from '../i18n';
import { buildMcpClientCommand } from './mcp-client-command';
import type { McpClientCommandError, McpClientOperation, McpCommandShell } from './mcp-client-command';

interface Props {
  projectId: string;
  executable: string;
  prefixArgs?: string[];
  registryPath: string;
  clientId: string;
  allowCandidateUpdates: boolean;
  allowTaskCoordination: boolean;
  t: Record<TranslationKey, string>;
  openSignal?: number;
}

const errorKeys: Record<McpClientCommandError, TranslationKey> = {
  'missing-command': 'mcpClientCommandMissingCommand',
  'missing-registry': 'mcpClientCommandMissingRegistry',
  'invalid-client-id': 'mcpClientCommandInvalidClient',
  'invalid-project-id': 'mcpClientCommandInvalidProject',
  'unsupported-input': 'mcpClientCommandUnsupportedInput',
  'registry-is-directory': 'mcpClientCommandRegistryDirectory',
};

export default function McpClientCommandGuide({ projectId, executable, prefixArgs, registryPath, clientId,
  allowCandidateUpdates, allowTaskCoordination, t, openSignal = 0 }: Props) {
  const [operation, setOperation] = useState<McpClientOperation>('list');
  const [shell, setShell] = useState<McpCommandShell>('powershell');
  const [copyState, setCopyState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const [copyTarget, setCopyTarget] = useState<'shell' | 'argv' | null>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const copyGeneration = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const result = useMemo(() => buildMcpClientCommand({ operation, shell, executable, prefixArgs, registryPath,
    clientId, projectId, allowCandidateUpdates, allowTaskCoordination }),
  [operation, shell, executable, prefixArgs, registryPath, clientId, projectId, allowCandidateUpdates, allowTaskCoordination]);

  useEffect(() => {
    ++copyGeneration.current;
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = null;
    setCopyState('idle');
    setCopyTarget(null);
    return () => {
      ++copyGeneration.current;
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      copyTimer.current = null;
    };
  }, [result]);

  useEffect(() => {
    if (openSignal <= 0) return;
    setOperation('list');
    if (details.current) details.current.open = true;
    summary.current?.focus();
  }, [openSignal]);

  async function copyOutput(target: 'shell' | 'argv', value: string, output: HTMLTextAreaElement) {
    if (copyState === 'pending' || !value) return;
    const generation = ++copyGeneration.current;
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = null;
    setCopyTarget(target);
    setCopyState('pending');
    try {
      if (!navigator.clipboard) throw new Error('clipboard-unavailable');
      await navigator.clipboard.writeText(value);
      if (generation !== copyGeneration.current) return;
      setCopyState('success');
      copyTimer.current = setTimeout(() => {
        if (generation !== copyGeneration.current) return;
        copyTimer.current = null;
        setCopyState('idle');
        setCopyTarget(null);
      }, 1800);
    } catch {
      if (generation !== copyGeneration.current) return;
      setCopyState('error');
      output.focus();
      output.select();
    }
  }

  function copyLabel(target: 'shell' | 'argv') {
    if (copyTarget !== target) return t.copy;
    return copyState === 'pending' ? t.copying : copyState === 'success' ? t.mcpSetupCopied
      : copyState === 'error' ? t.mcpSetupManualCopyHint : t.copy;
  }

  function copyDataState(target: 'shell' | 'argv') {
    return copyTarget === target ? copyState : 'idle';
  }

  return <details className="mcp-client-command-guide" ref={details}>
    <summary ref={summary}>{t.mcpClientCommandTitle}</summary>
    <div className="mcp-client-command-content">
      <p>{t.mcpClientCommandIntro}</p>
      <p>{t.mcpClientCommandFields}</p>
      <p>{t.mcpClientCommandVersion}</p>
      <p>{t.mcpClientCommandProject} <code>{projectId}</code></p>
      <div className="mcp-setup-fields">
        <label><span>{t.mcpClientCommandOperation}</span><select value={operation} onChange={event => setOperation(event.target.value as McpClientOperation)}>
          <option value="list">{t.mcpClientCommandList}</option>
          <option value="issue">{t.mcpClientCommandIssue}</option>
          <option value="rotate">{t.mcpClientCommandRotate}</option>
          <option value="revoke">{t.mcpClientCommandRevoke}</option>
        </select></label>
        <label><span>{t.mcpClientCommandShell}</span><select value={shell} onChange={event => setShell(event.target.value as McpCommandShell)}>
          <option value="powershell">PowerShell</option>
          <option value="posix">POSIX sh</option>
        </select></label>
      </div>
      {!result.ok && <p role="status">{t[errorKeys[result.reason]]}</p>}
      {result.ok && result.shellFallback && <p role="status">{t.mcpClientCommandFallback}</p>}
      <label className="mcp-setup-output-label"><span>{t.mcpClientCommandPreview}</span><textarea aria-label={t.mcpClientCommandPreview} readOnly wrap="soft" value={result.ok ? result.shellText ?? '' : ''} rows={5} /></label>
      {result.ok && result.shellText !== null && <button type="button" className="button secondary small" data-state={copyDataState('shell')}
        aria-label={`${t.copy}: ${t.mcpClientCommandPreview}`} aria-busy={copyTarget === 'shell' && copyState === 'pending'} disabled={copyState === 'pending'} onClick={event => {
          const output = event.currentTarget.previousElementSibling?.querySelector('textarea') as HTMLTextAreaElement | null;
          if (output) void copyOutput('shell', result.shellText!, output);
        }}>{copyLabel('shell')}</button>}
      <label className="mcp-setup-output-label"><span>{t.mcpClientCommandArguments}</span><textarea aria-label={t.mcpClientCommandArguments} readOnly wrap="soft" value={result.ok ? result.argvJson : ''} rows={13} /></label>
      {result.ok && <button type="button" className="button secondary small" data-state={copyDataState('argv')}
        aria-label={`${t.copy}: ${t.mcpClientCommandArguments}`} aria-busy={copyTarget === 'argv' && copyState === 'pending'} disabled={copyState === 'pending'} onClick={event => {
          const output = event.currentTarget.previousElementSibling?.querySelector('textarea') as HTMLTextAreaElement | null;
          if (output) void copyOutput('argv', result.argvJson, output);
        }}>{copyLabel('argv')}</button>}
      <p>{t.mcpClientCommandArgvNote}</p>
      <p>{t.mcpClientCommandGuard}</p>
      <p>{t.mcpClientCommandTokenWarning}</p>
      <p>{t.mcpClientCommandLifecycle}</p>
      <p>{t.mcpClientCommandRevokeLimit}</p>
    </div>
  </details>;
}
