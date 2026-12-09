import { useMemo, useState } from 'react';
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
  allowCandidateUpdates, allowTaskCoordination, t }: Props) {
  const [operation, setOperation] = useState<McpClientOperation>('list');
  const [shell, setShell] = useState<McpCommandShell>('powershell');
  const result = useMemo(() => buildMcpClientCommand({ operation, shell, executable, prefixArgs, registryPath,
    clientId, projectId, allowCandidateUpdates, allowTaskCoordination }),
  [operation, shell, executable, prefixArgs, registryPath, clientId, projectId, allowCandidateUpdates, allowTaskCoordination]);

  return <details className="mcp-client-command-guide">
    <summary>{t.mcpClientCommandTitle}</summary>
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
      <label className="mcp-setup-output-label"><span>{t.mcpClientCommandArguments}</span><textarea aria-label={t.mcpClientCommandArguments} readOnly wrap="soft" value={result.ok ? result.argvJson : ''} rows={13} /></label>
      <p>{t.mcpClientCommandArgvNote}</p>
      <p>{t.mcpClientCommandGuard}</p>
      <p>{t.mcpClientCommandTokenWarning}</p>
      <p>{t.mcpClientCommandLifecycle}</p>
      <p>{t.mcpClientCommandRevokeLimit}</p>
    </div>
  </details>;
}
