import { describe, expect, it } from 'vitest';
import { siteSignInUrl } from './site-sign-in';

const AUTH = 'https://app.example/auth';
const request = {
  client: 'media',
  state: 's'.repeat(43),
  code_challenge: 'c'.repeat(43),
};

describe('siteSignInUrl', () => {
  it("goes on to the auth service's page", () => {
    expect(siteSignInUrl(AUTH, request)).toBe(
      `${AUTH}/session/site/start?client=media&state=${request.state}&code_challenge=${request.code_challenge}`
    );
  });

  it('drops anything the site did not need to send', () => {
    expect(siteSignInUrl(AUTH, { ...request, prompt: 'login' })).not.toContain(
      'prompt'
    );
  });

  it.each([
    { ...request, client: 'https://evil.example' },
    { ...request, client: undefined },
    { ...request, state: 'short' },
    { ...request, code_challenge: 'c'.repeat(44) },
    { ...request, state: ['a', 'b'] },
  ])('refuses a malformed request %#', (params) => {
    expect(siteSignInUrl(AUTH, params)).toBeUndefined();
  });
});
