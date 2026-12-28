import { getDisplayName, getShownEmailFor } from './displayName';
import { tryRoxId } from './roxId';
import type { IUser } from './types';

// TODO: consolidate idToEmail, see idToEmail in email.ts
/**
 * The address to show for a user id, or nothing while there is none to show.
 * Reactive; an id that is not an account's is shown as it is.
 */
export function idToShownEmail(id: string): string {
  return getShownEmailFor(id, id) ?? '';
}

/**
 * Converts a user id to the address its account signs in with. To show an
 * address, use `idToShownEmail`: a person may be shown by another one.
 * @deprecated Use `roxIdToEmail` with a validated `RoxId` instead.
 */
export function idToEmail(id: string): string {
  return id.replace('macro|', '');
}

/**
 * Converts an email address to a user id.
 * @deprecated Use `emailToRoxId` instead for type-safe RoxId creation.
 */
export function emailToId(email: string): string {
  return `macro|${email}`;
}

export function idToDisplayName(id: string): string {
  return getDisplayName(tryRoxId(id), {
    emailFallback: 'local-part',
  });
}

export function channelParticipantInfo(participant: {
  user_id: string;
}): IUser {
  const id = participant.user_id;
  return {
    id,
    email: idToShownEmail(id),
    name: idToDisplayName(id),
  };
}
