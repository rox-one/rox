import { isAddresslessId } from './roxId';
import type { UserNameItem } from './types';

/** An agent account's reserved placeholder. */
export function isAgentPlaceholder(email: string): boolean {
  return /\.invalid$/i.test(email.trim());
}

/** An agent's or an account id's placeholder is never shown or copied. */
export function isPlaceholderAddress(email: string): boolean {
  return isAgentPlaceholder(email) || isAddresslessId(email);
}

/**
 * The address the server says to show: an agent's mailbox, a person's Rox
 * address, or the one somebody without an account was invited by. The ID
 * carries the address a person signs in with, which is theirs alone, so it
 * never stands in: without an answer there is no address to show.
 */
export function shownEmail(
  name?: Pick<UserNameItem, 'email'>
): string | undefined {
  const served = name?.email;
  return served && !isPlaceholderAddress(served) ? served : undefined;
}
