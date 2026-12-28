import { z } from 'zod';

/**
 * Remembers the provider sign-ins started here. The return address carries the
 * attempt's id, so a session code that comes back is redeemed only by the app
 * or browser that asked for it.
 */

/** The query param of the return address that names the attempt. */
export const SSO_ATTEMPT_PARAM = 'sso_attempt';

const ATTEMPTS_KEY = 'rox-sso-attempts';
/** As long as the auth service remembers the browser that started one. */
const ATTEMPT_TTL_MS = 60 * 60 * 1000;
/** A person can press the button again and finish an earlier tab. */
const KEPT_ATTEMPTS = 5;

const attemptsSchema = z.array(
  z.object({ id: z.string(), startedAt: z.number() })
);
type Attempt = z.infer<typeof attemptsSchema>[number];
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function currentAttempts(store: Store): Attempt[] {
  let stored: unknown;
  try {
    stored = JSON.parse(store.getItem(ATTEMPTS_KEY) ?? '[]');
  } catch {
    return [];
  }
  const oldest = Date.now() - ATTEMPT_TTL_MS;
  const attempts = attemptsSchema.safeParse(stored);
  return attempts.success
    ? attempts.data.filter(({ startedAt }) => startedAt > oldest)
    : [];
}

/** Starts an attempt and returns the id its return address must carry. */
export function beginSsoAttempt(store: Store = localStorage): string {
  const id = crypto.randomUUID();
  // Local storage: the desktop app can be started anew by the return itself.
  store.setItem(
    ATTEMPTS_KEY,
    JSON.stringify(
      [...currentAttempts(store), { id, startedAt: Date.now() }].slice(
        -KEPT_ATTEMPTS
      )
    )
  );
  return id;
}

export function isOwnSsoAttempt(
  id: unknown,
  store: Store = localStorage
): boolean {
  return currentAttempts(store).some((attempt) => attempt.id === id);
}

/** Once signed in, no earlier attempt may sign anyone in again. */
export function forgetSsoAttempts(store: Store = localStorage): void {
  store.removeItem(ATTEMPTS_KEY);
}
