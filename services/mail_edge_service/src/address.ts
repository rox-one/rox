import protectedNames from '../../../tooling/rox_namespace/protected.json';

const MAIL_DOMAIN = 'rox.one';
/** Nobody can claim a shorter name; the ones that exist were issued by hand. */
const MIN_CLAIMED_LENGTH = 3;

const reserved = new Set<string>(protectedNames);

/**
 * The name whose mailbox a letter is for, or undefined when its address keeps
 * the route it had before mailboxes existed: the company's own names, names too
 * short to claim, and other domains. `name+tag` is mail for `name`.
 */
export function mailboxName(recipient: string): string | undefined {
  const address = recipient.trim().toLowerCase();
  const at = address.lastIndexOf('@');
  if (address.slice(at + 1) !== MAIL_DOMAIN) return undefined;

  const [name = ''] = address.slice(0, Math.max(at, 0)).split('+', 1);
  if (name.length < MIN_CLAIMED_LENGTH || reserved.has(name)) return undefined;
  return name;
}

export function mailboxAddress(name: string): string {
  return `${name}@${MAIL_DOMAIN}`;
}
