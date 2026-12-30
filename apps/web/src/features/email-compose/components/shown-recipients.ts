import { getShownMailAddress } from '@core/user/displayName';
import type { EmailRecipient } from '../core/email-recipient';

/**
 * Recipients as they are written to: a person picked from the directory gets
 * mail at the address they are shown by once it takes mail, and at their
 * account's until then, so no letter goes to an address nobody reads.
 */
export function withShownAddresses(
  recipients: EmailRecipient[]
): EmailRecipient[] {
  return recipients.map((recipient) => {
    if (recipient.kind !== 'user') return recipient;
    const { data } = recipient;
    const email = getShownMailAddress(data.id);
    return email && email !== data.email
      ? { ...recipient, data: { ...data, email } }
      : recipient;
  });
}
