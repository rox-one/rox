export const SITE_SIGN_IN_PATH = '/site-sign-in';

const CLIENT = /^[a-z]{1,32}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const STATE = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Where another Rox site's sign-in goes on after the person signed in here:
 * the auth service's page, which knows the sites it may send anyone back to.
 * Anything malformed is refused, never repaired.
 */
export function siteSignInUrl(
  authService: string,
  params: Record<string, unknown>
): string | undefined {
  const { client, state, code_challenge } = params;
  if (
    typeof client !== 'string' ||
    typeof state !== 'string' ||
    typeof code_challenge !== 'string' ||
    !CLIENT.test(client) ||
    !STATE.test(state) ||
    !CHALLENGE.test(code_challenge)
  )
    return undefined;
  const query = new URLSearchParams({ client, state, code_challenge });
  return `${authService}/session/site/start?${query}`;
}
