import { expect, it } from 'vitest';
import { shownEmail } from './shown-email';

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
});
