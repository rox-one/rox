import { getShownEmailFor } from '@core/user/displayName';
import type { EmailRecipient } from '../core/email-recipient';

/**
 * Recipients as they are written to: a person picked from the directory gets
 * mail at the address they are shown by, not at the login address in their id.
 */
export function withShownAddresses(
  recipients: EmailRecipient[]
): EmailRecipient[] {
  return recipients.map((recipient) => {
    if (recipient.kind !== 'user') return recipient;
    const { data } = recipient;
    const email = getShownEmailFor(data.id, data.email);
    return email && email !== data.email
      ? { ...recipient, data: { ...data, email } }
      : recipient;
  });
}
