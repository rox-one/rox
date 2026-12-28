import { invoke } from '@app/lib/tauri/invoke';
import { holdAutomaticReload } from '@core/util/reloadForNewerBuild';
import { getWebOrigin } from '@core/util/webOrigin';
import { Telemetry } from '@rox-one/observability';
import { authServiceClient } from '@service-auth/client';
import type { BrowserSignInResult } from '../context/auth-context';
import { DESKTOP_SIGN_IN_PATH } from '../core/desktop-sign-in';
import { base64UrlFromBytes } from './base64-url';

const COMMAND = 'sign_in_with_browser';

const randomToken = () =>
  base64UrlFromBytes(crypto.getRandomValues(new Uint8Array(32)));

async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier)
  );
  return base64UrlFromBytes(new Uint8Array(digest));
}

/** The native command rejects with its error's name, or Tauri's own message. */
function resultOfFailure(error: unknown): BrowserSignInResult {
  const reason = error instanceof Error ? error.message : error;
  // An app older than this page has no such command.
  if (reason === `Command ${COMMAND} not found`) return { t: 'unsupported' };
  if (reason === 'canceled') return { t: 'canceled' };
  if (reason === 'timed_out') return { t: 'timed-out' };
  return { t: 'failed' };
}

/**
 * Opens the website in the system browser, waits for the person to confirm
 * there, and trades the one-time code it returns for this app's own session.
 * The secret that makes the code usable never leaves this function.
 */
export function signInWithBrowser(): Promise<BrowserSignInResult> {
  return Telemetry.span('auth.browser_sign_in', async (span) => {
    // The wait below outlives the span's own context.
    const trace = { parentSpan: Telemetry.captureContext() };
    // A reload while the person is in the browser would lose the secret.
    const releaseReloadHold = holdAutomaticReload();
    const settle = (result: BrowserSignInResult) => {
      span.setAttr('auth.browser_sign_in.outcome', result.t);
      return result;
    };
    try {
      const verifier = randomToken();
      const pageUrl = new URL(`/app${DESKTOP_SIGN_IN_PATH}`, getWebOrigin());
      pageUrl.searchParams.set('challenge', await codeChallenge(verifier));
      let code: string;
      try {
        code = await invoke<string>(COMMAND, {
          pageUrl: pageUrl.href,
          state: randomToken(),
        });
      } catch (error) {
        return settle(resultOfFailure(error));
      }
      const redeemed = await authServiceClient.desktopSignInToken(
        { code, code_verifier: verifier },
        { trace }
      );
      return settle({ t: redeemed.isOk() ? 'signed-in' : 'failed' });
    } finally {
      releaseReloadHold();
    }
  });
}

/** Stops waiting for the browser. */
export async function cancelBrowserSignIn(): Promise<void> {
  try {
    await invoke('cancel_browser_sign_in');
  } catch {
    // An app without the command has nothing to cancel.
  }
}

/** Asks for the one-time code that signs the desktop app in as this person. */
export async function authorizeDesktopSignIn(input: {
  challenge: string;
  userId: string;
}): Promise<string | undefined> {
  return Telemetry.span('auth.desktop_sign_in.authorize', async (span) => {
    const issued = await authServiceClient.desktopSignInAuthorize({
      code_challenge: input.challenge,
      user_id: input.userId,
    });
    span.setAttr('auth.desktop_sign_in.issued', issued.isOk());
    return issued.isOk() ? issued.value.code : undefined;
  });
}
