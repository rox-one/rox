import { expect, it } from 'vitest';
import {
  desktopCallbackUrl,
  desktopSignInPath,
  parseDesktopSignIn,
} from './desktop-sign-in';

const valid = {
  challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  state: 'state-of-this-launch',
  port: '49152',
};
const request = { ...valid, port: 49152 };

it('reads the request the desktop app opened the page with', () => {
  expect(parseDesktopSignIn(valid)).toEqual({ t: 'request', request });
  expect(parseDesktopSignIn({ done: '1' })).toEqual({ t: 'done' });
});

it.each([
  ['no request', {}],
  ['a challenge that is not a SHA-256', { ...valid, challenge: 'short' }],
  ['a guessable state', { ...valid, state: 'abc' }],
  ['a repeated parameter', { ...valid, state: [valid.state, valid.state] }],
  ['a privileged port', { ...valid, port: '1023' }],
  ['a port out of range', { ...valid, port: '65536' }],
  ['an address in place of a port', { ...valid, port: '80@evil.example' }],
])('refuses %s', (_name, params) => {
  expect(parseDesktopSignIn(params)).toEqual({ t: 'invalid' });
});

it('sends the code to this computer only', () => {
  const url = new URL(desktopCallbackUrl(request, 'a+b&c'));
  expect(url.origin).toBe('http://127.0.0.1:49152');
  expect(url.searchParams.get('code')).toBe('a+b&c');
  expect(url.searchParams.get('state')).toBe(valid.state);
});

it('comes back to the same request after signing in', () => {
  const back = new URL(desktopSignInPath(request), 'https://app.rox.one');
  expect(parseDesktopSignIn(Object.fromEntries(back.searchParams))).toEqual({
    t: 'request',
    request,
  });
});
