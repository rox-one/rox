import { useEmail, useUserId } from '@core/context/user';
import { getDisplayName } from './displayName';
import { tryRoxId } from './roxId';
import { isPlaceholderAddress } from './shown-email';

/**
 * How to name the signed-in account in a question about it: the address it signs
 * in with, which its owner may see, or
 * its name when it was made without a mailbox and has none to show.
 */
export function useSignedInAccountLabel() {
  const userId = useUserId();
  const email = useEmail();
  return () => {
    const own = email();
    return own && !isPlaceholderAddress(own)
      ? own
      : getDisplayName(tryRoxId(userId() ?? ''));
  };
}
