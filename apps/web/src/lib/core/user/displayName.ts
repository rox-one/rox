import {
  normalizeUserNameQueryId,
  USER_NAME_CACHE_LIMITS,
} from '@queries/auth/user-name-cache';
import { userNameCache } from '@queries/auth/user-name-cache-runtime';
import { AccountStatus } from '@service-auth/generated/schemas/accountStatus';
import { getOwner, onCleanup } from 'solid-js';
import { type RoxId, roxIdToEmail, tryRoxId } from './roxId';
import { isPlaceholderAddress, shownEmail } from './shown-email';
import type { UserNameItem, UserNamePreviewFetcher } from './types';

export { isPlaceholderAddress, shownEmail };

/** Initials from structured names, falling back to the email's first letter. */
export function getInitials(
  firstName: string,
  lastName: string,
  email: string
): string {
  const first = firstName.trim();
  const last = lastName.trim();
  if (first && last) return (first[0] + last[0]).toUpperCase();
  if (first) return first[0].toUpperCase();
  return email.substring(0, 1).toUpperCase();
}

/** First/last tokens of a free-form label, preserving the email fallback. */
export function getInitialsFromName(
  name: string | null | undefined,
  email: string
): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return getInitials(
    parts[0] ?? '',
    parts.length > 1 ? (parts.at(-1) ?? '') : '',
    email
  );
}

type DisplayNameOptions = { emailFallback?: 'full' | 'local-part' };
type DisplayNamePartStrings = {
  firstName: string;
  lastName: string;
  fullName: string;
};

function fallbackItem(id: RoxId): UserNameItem {
  return { id, loading: false, _createdAt: new Date(0) };
}
function getUserNameItem(id: RoxId): UserNameItem {
  const value = userNameCache().read(id);
  return {
    id,
    loading: value.loading,
    _createdAt: new Date(value.updatedAt),
    firstName: value.name?.first_name ?? undefined,
    lastName: value.name?.last_name ?? undefined,
    isAgent: value.name?.is_agent,
    status: value.name?.status,
    email: value.name?.email,
    emailTakesMail: value.name?.email_takes_mail,
  };
}
function display(
  item: UserNameItem,
  id: RoxId,
  options?: DisplayNameOptions
): string {
  // Until the server names an address to show, only the part before the `@` of
  // the ID's address stands in: for an agent teammate it is its name as it was
  // invited, and a person's login address may not be theirs to show.
  const shown = shownEmail(item);
  const email = shown ?? roxIdToEmail(id);
  const fallback =
    options?.emailFallback === 'local-part' || !shown
      ? email.split('@')[0] || email
      : email;
  if (item.loading) return fallback;
  const parts = [item.firstName, item.lastName].filter(
    (value) => value && value !== 'N/A'
  );
  return parts.length ? parts.join(' ') : fallback;
}

/** Reactive, non-suspending reads of the account-scoped bounded query cache. */
export function getDisplayName(
  id: RoxId | undefined | null,
  options?: DisplayNameOptions
): string {
  return id ? display(getUserNameItem(id), id, options) : '';
}
/** Reactive `shownEmail`. */
export function getShownEmail(
  id: RoxId | undefined | null
): string | undefined {
  return id ? shownEmail(getUserNameItem(id)) : undefined;
}

/**
 * The address to show for a user id, or for a bare address when there is no
 * account id: `getShownEmail` for an account, else the address unless it is a
 * placeholder.
 */
export function getShownEmailFor(
  id: string | undefined | null,
  email?: string | null
): string | undefined {
  const roxId = id ? tryRoxId(id) : undefined;
  if (roxId) return getShownEmail(roxId);
  if (!email || isPlaceholderAddress(email)) return undefined;
  return email;
}

/**
 * The shown address when letters may go to it: an agent's mailbox, or the Rox
 * address of a person who chose to be written to there. Someone shown by an
 * address that takes no mail yet is still written to at their account's.
 */
export function getShownMailAddress(
  id: string | undefined | null
): string | undefined {
  const roxId = id ? tryRoxId(id) : undefined;
  if (!roxId) return undefined;
  const item = getUserNameItem(roxId);
  return item.emailTakesMail ? shownEmail(item) : undefined;
}

/** Agent metadata shares the same bounded, account-scoped name value owner. */
export function isAgentAccount(id: RoxId | undefined | null): boolean {
  return !!id && getUserNameItem(id).isAgent === true;
}

/**
 * Whether the account is known to be a person's. False until its record has
 * loaded, unlike `!isAgentAccount`, so nothing is decided for an unknown one.
 */
export function isPersonAccount(id: RoxId | undefined | null): boolean {
  return !!id && getUserNameItem(id).isAgent === false;
}

/** Whether no account has this id yet, as for someone invited by address who
 * hasn't signed up. A reactive reader is told when they sign up. */
export function hasNoAccount(id: RoxId | undefined | null): boolean {
  return (
    !!id &&
    userNameCache().read(id, { awaitAccount: true }).name?.status ===
      AccountStatus.no_account
  );
}

/** Whether the account was deactivated, as a removed agent teammate's is. */
export function isDeactivatedAccount(id: RoxId | undefined | null): boolean {
  return !!id && getUserNameItem(id).status === AccountStatus.deactivated;
}

export function getDisplayNameParts(
  id: RoxId | undefined | null,
  options?: DisplayNameOptions
): DisplayNamePartStrings {
  if (!id) return { firstName: '', lastName: '', fullName: '' };
  const item = getUserNameItem(id);
  return {
    firstName:
      !item.loading && item.firstName && item.firstName !== 'N/A'
        ? item.firstName
        : '',
    lastName:
      !item.loading && item.lastName && item.lastName !== 'N/A'
        ? item.lastName
        : '',
    fullName: display(item, id, options),
  };
}
/**
 * The name to write an account by where its address would otherwise stand,
 * once the names say that its address is not the one to show.
 */
export function hiddenAddressName(userId: string): string | undefined {
  const id = tryRoxId(userId);
  if (!id) return undefined;
  const { firstName, lastName, fullName } = getDisplayNameParts(id);
  const shown = getShownEmail(id);
  if (shown?.toLowerCase() === roxIdToEmail(id).toLowerCase()) return undefined;
  return firstName || lastName ? fullName : undefined;
}
function useUserNameItem(id: RoxId) {
  getUserNameItem(id);
  const controls = userNameCache().control(id);
  let active = true;
  if (getOwner())
    onCleanup(() => {
      active = false;
    });
  return {
    getItem: () => (active ? getUserNameItem(id) : fallbackItem(id)),
    refetch: controls.refetch,
    mutate: (value: UserNameItem) => {
      if (normalizeUserNameQueryId(value.id) !== normalizeUserNameQueryId(id))
        return;
      if (value.loading) controls.refetch();
      else
        controls.mutate({
          id: value.id,
          first_name: value.firstName,
          last_name: value.lastName,
          is_agent: value.isAgent,
          status: value.status,
          email: value.email,
          email_takes_mail: value.emailTakesMail,
        });
    },
  };
}

type DisplayNameParts = {
  firstName: () => string;
  lastName: () => string;
  fullName: () => string;
  refetch: () => void;
};
/** @deprecated Prefer getDisplayNameParts inside a reactive accessor for changing IDs. */
export function useDisplayNameParts(
  id: RoxId | undefined | null,
  options?: DisplayNameOptions
): DisplayNameParts {
  if (!id)
    return {
      firstName: () => '',
      lastName: () => '',
      fullName: () => '',
      refetch: () => {},
    };
  const { getItem, refetch } = useUserNameItem(id);
  return {
    firstName: () => {
      const item = getItem();
      return !item.loading && item.firstName && item.firstName !== 'N/A'
        ? item.firstName
        : '';
    },
    lastName: () => {
      const item = getItem();
      return !item.loading && item.lastName && item.lastName !== 'N/A'
        ? item.lastName
        : '';
    },
    fullName: () => display(getItem(), id, options),
    refetch,
  };
}
/** @deprecated Prefer getDisplayName inside a reactive accessor for changing IDs. */
export function useDisplayName(
  id: RoxId | undefined | null,
  options?: DisplayNameOptions
): UserNamePreviewFetcher {
  if (!id) return [() => '', { refetch: () => {}, mutate: () => {} }];
  const { getItem, refetch, mutate } = useUserNameItem(id);
  return [() => display(getItem(), id, options), { refetch, mutate }];
}

/** Seed only the current authenticated session; call from a mounted debug view,
 * never module initialization. Seeds cannot create membership or name evidence. */
export function seedMockDisplayNames(
  users: Array<{ id: string; firstName?: string; lastName?: string }>
) {
  if (users.length > USER_NAME_CACHE_LIMITS.batch)
    throw new Error('Too many mock names');
  const cache = userNameCache();
  for (const user of users)
    cache.control(user.id).mutate({
      id: user.id,
      first_name: user.firstName,
      last_name: user.lastName,
    });
}
