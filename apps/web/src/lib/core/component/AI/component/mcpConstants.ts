import { getWebOrigin } from '@core/util/webOrigin';

/**
 * The MCP endpoint of the deployment this app talks to, which serves it on the
 * app's own origin. The hosted app lives at `app.rox.one`; `rox.one` is the
 * site, and only its `/app` leads there.
 */
export function mcpUrl(webOrigin: string): string {
  const appOrigin =
    webOrigin === 'https://rox.one' ? 'https://app.rox.one' : webOrigin;
  return `${appOrigin}/mcp`;
}

export const ROX_MCP_URL = mcpUrl(getWebOrigin());

export const ROX_MCP_CONFIG = JSON.stringify(
  {
    mcpServers: {
      rox: {
        type: 'http',
        url: ROX_MCP_URL,
      },
    },
  },
  null,
  2
);

export const CLI_COMMANDS = [
  {
    key: 'claude-cli',
    label: 'Claude Code',
    command: `claude mcp add --transport http rox ${ROX_MCP_URL}`,
  },
  {
    key: 'codex-cli',
    label: 'Codex CLI',
    command: `codex mcp add rox --url ${ROX_MCP_URL}`,
  },
] as const;

export const WEB_CLIENTS = [
  {
    key: 'claude-web',
    label: 'Claude.ai',
    hintKey: 'settingsAgents.mcpClaudeWebHint',
  },
  {
    key: 'chatgpt-web',
    label: 'ChatGPT',
    hintKey: 'settingsAgents.mcpChatGptWebHint',
  },
] as const;
