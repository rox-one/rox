import { expect, it } from 'vitest';
import { typedUsername, usernameAddress } from './username';

it.each([
  ['alice', 'alice'],
  ['@Alice', 'alice'],
  [' a.b-c_1 ', 'a.b-c_1'],
  ['hi', 'hi'],
  ['Alice@Rox.one', 'alice'],
])('reads %j as a username', (typed, username) => {
  expect(typedUsername(typed)).toBe(username);
});

it.each([
  '',
  '@',
  'a+b@rox.one',
  'alice@example.com',
  'two words',
  '.alice',
  'алиса',
])('does not read %j as a username', (typed) => {
  expect(typedUsername(typed)).toBeUndefined();
});

it('signs in through the Rox address of the username', () => {
  expect(usernameAddress('alice')).toBe('alice@rox.one');
});
