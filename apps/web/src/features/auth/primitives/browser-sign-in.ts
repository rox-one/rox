import { fireAndForget } from '@core/util/fireAndForget';
import { createEffect, createSignal, on, onCleanup } from 'solid-js';
import { match } from 'ts-pattern';
import type { AuthContext, BrowserSignInResult } from '../context/auth-context';
import type { BrowserSignInPhase } from '../core/desktop-sign-in';

/**
 * Sign-in through the system browser for the desktop app: opened on its own
 * once per launch, and by the button after that. Leaving the page stops it.
 */
export function createBrowserSignIn(
  context: Pick<AuthContext, 'session' | 'browserSignIn' | 'track'>,
  options: {
    /** Open the browser unasked. Off for sign-up, where nobody has an account. */
    automatic: boolean;
  }
) {
  const { browserSignIn } = context;
  const [phase, setPhase] = createSignal<BrowserSignInPhase>(
    browserSignIn ? 'ready' : 'unavailable'
  );
  let attempt = 0;

  const start = async () => {
    if (!browserSignIn || phase() === 'unavailable') return;
    const current = ++attempt;
    setPhase('waiting');
    let result: BrowserSignInResult;
    try {
      result = await browserSignIn.start();
    } catch (error) {
      if (current === attempt) setPhase('failed');
      throw error;
    }
    if (result.t === 'signed-in') context.track('login', { method: 'browser' });
    // A newer attempt, or none once the page is gone, owns the phase now.
    if (current !== attempt) return;
    setPhase(
      match(result.t)
        .returnType<BrowserSignInPhase>()
        .with('unsupported', () => 'unavailable')
        .with('timed-out', 'failed', (failure) => failure)
        .with('signed-in', 'canceled', () => 'ready')
        .exhaustive()
    );
  };

  /** Gives up on the browser; whatever it still answers is ignored. */
  const stop = () => {
    attempt += 1;
    if (phase() !== 'waiting') return false;
    browserSignIn?.cancel();
    return true;
  };

  createEffect(
    on(
      () => context.session().t,
      (session) => {
        // Signed in, here or another way: a late answer from the browser must
        // not put its account in place of this one.
        if (session === 'signed-in' && stop()) setPhase('ready');
        if (
          options.automatic &&
          session === 'signed-out' &&
          browserSignIn?.claimAutomatic()
        )
          fireAndForget(start(), 'browser-sign-in');
      }
    )
  );
  onCleanup(stop);

  return {
    phase,
    available: () => phase() !== 'unavailable',
    start: () => fireAndForget(start(), 'browser-sign-in'),
  };
}

export type BrowserSignIn = ReturnType<typeof createBrowserSignIn>;
