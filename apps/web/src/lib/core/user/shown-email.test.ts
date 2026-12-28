import { expect, it } from 'vitest';
import { emailToRoxId, type RoxId } from './roxId';
import { shownEmail } from './shown-email';

const lin = emailToRoxId('lin.private@example.com') as RoxId;

it('shows the address the server serves, not the one in the ID', () => {
  expect(shownEmail(lin, { email: 'lin@rox.one' })).toBe('lin@rox.one');
});

it('shows no address while the name loads or when there is none to show', () => {
  expect(shownEmail(lin, { loading: true })).toBeUndefined();
  expect(shownEmail(lin, { email: null })).toBeUndefined();
});

it('shows the ID address only when the server said nothing about it', () => {
  expect(shownEmail(lin)).toBe('lin.private@example.com');
  expect(shownEmail(lin, { email: undefined })).toBe('lin.private@example.com');
});

it('never shows a placeholder', () => {
  const agent = emailToRoxId('ada-1@agents.macro.invalid') as RoxId;
  expect(shownEmail(agent)).toBeUndefined();
  expect(
    shownEmail(agent, { email: 'ada-1@agents.macro.invalid' })
  ).toBeUndefined();
});
