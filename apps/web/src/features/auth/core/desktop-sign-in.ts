/** What the desktop app put on the sign-in page it opened in the browser. */
export type DesktopSignInRequest = {
  /** SHA-256 of a secret only the app holds; the code works with it alone. */
  challenge: string;
  /** Tells the app its own request from any other visitor of its port. */
  state: string;
  /** The app's loopback port. */
  port: number;
};

export type DesktopSignInPage =
  | { t: 'request'; request: DesktopSignInRequest }
  /** The app already has the code and sent the tab here. */
  | { t: 'done' }
  | { t: 'invalid' };

/** Where the app's sign-in through the browser stands. */
export type BrowserSignInPhase =
  /** Not the desktop app, or one too old to sign in this way. */
  | 'unavailable'
  | 'ready'
  /** The browser is open; the person confirms there. */
  | 'waiting'
  | 'timed-out'
  | 'failed';

export const DESKTOP_SIGN_IN_PATH = '/desktop-sign-in';

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const STATE = /^[A-Za-z0-9_-]{16,128}$/;
const PORT = /^\d{4,5}$/;

/** Reads the page's query. Anything malformed is refused, never repaired. */
export function parseDesktopSignIn(
  params: Record<string, unknown>
): DesktopSignInPage {
  if (params.done === '1') return { t: 'done' };
  const { challenge, state, port } = params;
  if (
    typeof challenge !== 'string' ||
    typeof state !== 'string' ||
    typeof port !== 'string' ||
    !CHALLENGE.test(challenge) ||
    !STATE.test(state) ||
    !PORT.test(port) ||
    Number(port) < 1024 ||
    Number(port) > 65535
  )
    return { t: 'invalid' };
  return { t: 'request', request: { challenge, state, port: Number(port) } };
}

/** The page's own path, to come back to after signing in. */
export function desktopSignInPath(request: DesktopSignInRequest): string {
  const query = new URLSearchParams({
    challenge: request.challenge,
    state: request.state,
    port: String(request.port),
  });
  return `${DESKTOP_SIGN_IN_PATH}?${query}`;
}

/**
 * Where the code goes: always this computer's loopback address. The page
 * accepts a port and no address, so a link cannot send a code elsewhere.
 */
export function desktopCallbackUrl(
  request: DesktopSignInRequest,
  code: string
): string {
  const query = new URLSearchParams({ code, state: request.state });
  return `http://127.0.0.1:${request.port}/callback?${query}`;
}
