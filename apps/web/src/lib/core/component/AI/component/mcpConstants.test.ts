import { describe, expect, it } from 'vitest';
import { CLI_COMMANDS, mcpUrl, ROX_MCP_CONFIG } from './mcpConstants';

describe('mcpUrl', () => {
  it('is on the origin the app is served from', () => {
    expect(mcpUrl('https://app.rox.one')).toBe('https://app.rox.one/mcp');
    expect(mcpUrl('https://rox.example')).toBe('https://rox.example/mcp');
  });

  it('names the app for the hosted desktop build, not the site', () => {
    expect(mcpUrl('https://rox.one')).toBe('https://app.rox.one/mcp');
  });
});

it('registers the server under one name everywhere', () => {
  expect(Object.keys(JSON.parse(ROX_MCP_CONFIG).mcpServers)).toEqual(['rox']);
  for (const { command } of CLI_COMMANDS) {
    expect(command).toMatch(/ mcp add .*\brox /);
  }
});
