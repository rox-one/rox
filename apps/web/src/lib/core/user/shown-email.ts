import { type RoxId, roxIdToEmail } from './roxId';
import type { UserNameItem } from './types';

/** An agent account's reserved placeholder is never shown or copied. */
export function isPlaceholderAddress(email: string): boolean {
  return /\.invalid$/i.test(email.trim());
}

/**
 * The address the server says to show: an agent's mailbox, or a person's Rox
 * address when they chose to be shown by it. The ID carries a person's login
 * address, so it stands in only when the server said nothing (`undefined`);
 * `null` means there is none to show, and a loading name shows none yet.
 */
export function shownEmail(
  id: RoxId,
  name?: Pick<UserNameItem, 'email'> & { loading?: boolean }
): string | undefined {
  const served = name?.email;
  if (served) return isPlaceholderAddress(served) ? undefined : served;
  if (served === null || name?.loading) return undefined;

  const fromId = roxIdToEmail(id);
  return isPlaceholderAddress(fromId) ? undefined : fromId;
}
