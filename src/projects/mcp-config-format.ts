function configurationEnvironment(
  tokenEnvironment: string | undefined, token: string | undefined, additionalEnvironment: Record<string, string> = {},
): Record<string, string> {
  return { ...additionalEnvironment, ...(tokenEnvironment && token ? { [tokenEnvironment]: token } : {}) };
}

export function buildJsonMcpConfiguration(
  command: string, args: string[], tokenEnvironment?: string, token?: string, additionalEnvironment?: Record<string, string>,
): string {
  const env = configurationEnvironment(tokenEnvironment, token, additionalEnvironment);
  return JSON.stringify({ mcpServers: { threadpack: {
    command,
    args,
    ...(Object.keys(env).length ? { env } : {}),
  } } }, null, 2);
}

function tomlString(value: string): string {
  const escapes: Record<string, string> = {
    '\\': '\\\\', '"': '\\\"', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r',
  };
  const escaped = value.replace(/[\\"\u0000-\u001f\u007f]/g, character => escapes[character]
    ?? `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `"${escaped}"`;
}

export function buildCodexMcpConfiguration(
  command: string, args: string[], tokenEnvironment?: string, token?: string, additionalEnvironment?: Record<string, string>,
): string {
  const configuration = `[mcp_servers.threadpack]\ncommand = ${tomlString(command)}\nargs = [${args.map(tomlString).join(', ')}]`;
  const env = configurationEnvironment(tokenEnvironment, token, additionalEnvironment);
  const entries = Object.entries(env);
  const environmentBlock = entries.map(entry => entry[0] + ' = ' + tomlString(entry[1])).join('\n');
  return entries.length ? configuration + '\n\n[mcp_servers.threadpack.env]\n' + environmentBlock : configuration;
}
