import { withShownAddresses } from '@app/features/email-compose/components/shown-recipients';
import type { CombinedRecipientItem } from '@core/user/combinedRecipient';
import { expect, it, vi } from 'vitest';
import {
  getRecipientOptionFields,
  getRecipientOptionLabel,
  getShownRecipientEmail,
  recipientAddresses,
  recipientMatchTier,
  uniqueRecipientMatches,
} from './recipient-options';

let takesMail = true;
vi.mock('@core/user/displayName', () => ({
  getShownEmailFor: (id: string, email?: string) =>
    id === 'macro|person@example.com' ? 'lin@rox.one' : email,
  getShownMailAddress: (id: string) =>
    id === 'macro|person@example.com' && takesMail ? 'lin@rox.one' : undefined,
}));

const USER: CombinedRecipientItem<'user'> = {
  kind: 'user',
  id: 'macro|person@example.com',
  data: {
    id: 'macro|person@example.com',
    email: 'person@example.com',
    name: 'Directory name',
  },
};
const THREAD: CombinedRecipientItem<'contact'> = {
  kind: 'contact',
  id: 'thread-person',
  data: {
    id: 'thread-person',
    type: 'extracted',
    email: 'PERSON@example.com',
    name: 'Thread name',
  },
};

it('deduplicates ranked directory/scoped matches by canonical address without losing the winning alias', () => {
  expect(uniqueRecipientMatches([USER, THREAD])).toEqual([USER]);
  expect(uniqueRecipientMatches([THREAD, USER])).toEqual([THREAD]);
});

it('keeps the selected representation when a custom address becomes a directory match', () => {
  const custom: CombinedRecipientItem<'custom'> = {
    kind: 'custom',
    id: USER.id,
    data: { id: USER.id, email: 'person@example.com', invalid: false },
  };
  const matched = uniqueRecipientMatches<CombinedRecipientItem>(
    [USER, THREAD, custom],
    [custom]
  );
  expect(matched).toEqual([custom]);
  expect(matched[0]).toBe(custom);
  expect(USER.data.name).toBe('Directory name');
});

it('shows and writes to a directory person by the address they chose, not their login', () => {
  expect(getShownRecipientEmail(USER)).toBe('lin@rox.one');
  // An address already in the mail thread stays the one that was written to.
  expect(getShownRecipientEmail(THREAD)).toBe('PERSON@example.com');
  const written = withShownAddresses([USER, THREAD] as never);
  expect(written.map(({ data }) => data.email)).toEqual([
    'lin@rox.one',
    'PERSON@example.com',
  ]);
  expect(written[0].id).toBe(USER.id);
});

it('writes to a person at their own address while the shown one takes no mail', () => {
  takesMail = false;
  expect(getShownRecipientEmail(USER)).toBe('lin@rox.one');
  expect(withShownAddresses([USER] as never)).toEqual([USER]);
  takesMail = true;
});

it("announces a person by name, never by their account's address", () => {
  expect(getRecipientOptionLabel(USER)).toBe('Directory name');
  const nameless = { ...USER, data: { ...USER.data, name: '' } };
  expect(getRecipientOptionLabel(nameless)).toBe('lin@rox.one');
});

it('matches a person by the Rox address they were found by as by their own', () => {
  const found: CombinedRecipientItem<'user'> = {
    ...USER,
    data: { ...USER.data, shownEmail: 'lin@rox.one' },
  };
  const fields = getRecipientOptionFields(found);
  expect(recipientAddresses(fields)).toEqual([
    'person@example.com',
    'lin@rox.one',
  ]);
  expect(recipientMatchTier('Lin@rox.one')(found)).toBe(3);
  expect(recipientMatchTier('person@example.com')(found)).toBe(3);
  expect(recipientMatchTier('Lin@rox.one')(USER)).toBe(0);
});
