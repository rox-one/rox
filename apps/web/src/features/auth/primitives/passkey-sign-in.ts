import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal } from 'solid-js';
import type { AuthContext } from '../context/auth-context';

/** Sign-in with a saved passkey alone: no email address and no code. */
export function createPasskeySignIn(
  context: Pick<AuthContext, 'signInWithPasskey' | 'completeLogin' | 'track'>
) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();

  const start = async () => {
    if (!context.signInWithPasskey || busy()) return;
    setBusy(true);
    setError();
    try {
      const result = await context.signInWithPasskey();
      if (result.t === 'failed') {
        setError(result.message);
        return;
      }
      await context.completeLogin();
      context.track('login', { method: 'passkey' });
    } finally {
      setBusy(false);
    }
  };

  return {
    available: context.signInWithPasskey !== undefined,
    busy,
    error,
    start: () => fireAndForget(start(), 'passkey-sign-in'),
  };
}
