import { describe, expect, it } from 'vitest';
import { tokenIsForProgram } from './document-token';

function token(claims: Record<string, unknown>): string {
  return `header.${btoa(JSON.stringify(claims))}.signature`;
}

describe('tokenIsForProgram', () => {
  it.each([
    { by_program: true },
    { actor: 'bot|00000000-0000-0000-0000-00000000a1a1' },
    { agent_correlation_id: '0199a1b2-0000-7000-8000-000000000001' },
  ])('recognizes a program by %o', (claims) => {
    expect(tokenIsForProgram(token({ access_level: 'edit', ...claims }))).toBe(
      true
    );
  });

  it.each([
    { access_level: 'edit' },
    { access_level: 'edit', actor: null, by_program: false },
  ])('takes %o for a person', (claims) => {
    expect(tokenIsForProgram(token(claims))).toBe(false);
  });

  it('takes an unreadable token for a person, whom sync then refuses', () => {
    expect(tokenIsForProgram('not a token')).toBe(false);
  });
});
