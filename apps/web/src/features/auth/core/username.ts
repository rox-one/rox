/** Usernames sign in through the Rox address that carries them. */
const ROX_MAIL_DOMAIN = 'rox.one';

/**
 * The username in what the person typed instead of an email address, with or
 * without its at sign, or as its Rox address. Shorter than a new username may be: a few older
 * accounts have two letters.
 */
export function typedUsername(value: string): string | undefined {
  const name = value
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/@rox\.one$/, '');
  const valid =
    /^[a-z0-9._-]{2,32}$/.test(name) &&
    !name.startsWith('.') &&
    !name.endsWith('.') &&
    !name.includes('..');
  return valid ? name : undefined;
}

export const usernameAddress = (username: string) =>
  `${username}@${ROX_MAIL_DOMAIN}`;
