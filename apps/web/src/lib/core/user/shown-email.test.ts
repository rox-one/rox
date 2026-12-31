import { expect, it } from 'vitest';
import { addressInId } from './roxId';
import { isAgentPlaceholder, shownEmail } from './shown-email';

it('shows the address the server serves', () => {
  expect(shownEmail({ email: 'lin@rox.one' })).toBe('lin@rox.one');
});

it('shows no address until the server names one', () => {
  expect(shownEmail()).toBeUndefined();
  expect(shownEmail({ email: undefined })).toBeUndefined();
  expect(shownEmail({ email: null })).toBeUndefined();
});

it('never shows a placeholder', () => {
  expect(shownEmail({ email: 'ada-1@agents.macro.invalid' })).toBeUndefined();
  expect(shownEmail({ email: '0b1c@people.rox.internal' })).toBeUndefined();
});

it('takes a person whose id holds no address for no agent', () => {
  expect(isAgentPlaceholder('0b1c@people.rox.internal')).toBe(false);
  expect(isAgentPlaceholder('ada-1@agents.macro.invalid')).toBe(true);
});

it('reads the address in an id only when the id holds one', () => {
  expect(addressInId('macro|lin@example.com')).toBe('lin@example.com');
  expect(addressInId('macro|0b1c@people.rox.internal')).toBeUndefined();
});
