export function buildJsonMcpConfiguration(command: string, args: string[], tokenEnvironment?: string, token?: string): string {
  return JSON.stringify({ mcpServers: { threadpack: {
    command,
    args,
    ...(tokenEnvironment && token ? { env: { [tokenEnvironment]: token } } : {}),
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

export function buildCodexMcpConfiguration(command: string, args: string[], tokenEnvironment?: string, token?: string): string {
  const configuration = `[mcp_servers.threadpack]\ncommand = ${tomlString(command)}\nargs = [${args.map(tomlString).join(', ')}]`;
  return tokenEnvironment && token
    ? `${configuration}\n\n[mcp_servers.threadpack.env]\n${tokenEnvironment} = ${tomlString(token)}`
    : configuration;
}
