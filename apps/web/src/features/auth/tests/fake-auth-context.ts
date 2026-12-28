import type {
  NewDeviceStatus,
  SignedInDeviceSource,
} from '@app/features/device-sign-in/context/device-sign-in-source';
import { createSignal } from 'solid-js';
import { createStore, produce, unwrap } from 'solid-js/store';
import type {
  AuthContext,
  AuthIntent,
  AuthSession,
  AuthUser,
  BrowserSignInResult,
  SsoProvider,
} from '../context/auth-context';

/** The fake auth backend's state. Plain JSON, so a harness can persist it. */
export type FakeAuthWorld = {
  user: AuthUser | null;
  /** Accounts that exist; an unknown email signs up as a first-time user. */
  accounts: Record<string, { tutorialComplete: boolean }>;
  /** The code the fake mailer "sends". */
  code: string;
  /**
   * Code checks allowed per address before verification is rate-limited, as
   * on the auth service. Its window is a minute; here it lasts until a test
   * clears `codeAttempts`.
   */
  codeAttemptLimit: number;
  codeAttempts: Record<string, number>;
  /** Addresses that sign in with a password instead of a code. */
  passwordAccounts: Record<string, string>;
  /** Addresses whose organization signs in through its own identity provider. */
  ssoDomains: string[];
  /** Return the code with the send, like a local backend. */
  autoCode: boolean;
  /**
   * When set, an email that is not already an account must choose an address
   * before a code goes out. Off by default so existing sign-in tests stay
   * on the code step.
   */
  unknownNeedsHandle: boolean;
  /** Address local parts chosen during signup, keyed by the person's email. */
  chosenHandles: Record<string, string>;
  /** Stored passkey ids. Presence means the next sign-in must assert. */
  passkeys: Record<string, string>;
  /** Session tokens the fake auth service will redeem, keyed to an email. */
  sessionTokens: Record<string, string>;
  /** Pending email login across a page reload. */
  pendingEmail: string | undefined;
  failures: Partial<Record<'sendCode' | 'verify', string>>;
};

export type FakeAuthEvent = { event: string; data: unknown };

export function defaultFakeAuthWorld(): FakeAuthWorld {
  return {
    user: null,
    accounts: { 'returning@example.com': { tutorialComplete: true } },
    code: '919513',
    codeAttemptLimit: 5,
    codeAttempts: {},
    passwordAccounts: {},
    ssoDomains: [],
    autoCode: false,
    unknownNeedsHandle: false,
    chosenHandles: {},
    passkeys: {},
    sessionTokens: {},
    pendingEmail: undefined,
    failures: {},
  };
}

const userFor = (
  email: string,
  account: { tutorialComplete: boolean } | undefined
): AuthUser => ({
  id: `macro|${email}`,
  email,
  tutorialComplete: account?.tutorialComplete ?? false,
  isAgent: false,
});

/**
 * An in-memory auth backend behind the real contract. `ssoRedirect` models
 * leaving for the identity provider; without it, SSO signs in immediately.
 */
export function createFakeAuth(
  overrides: Partial<FakeAuthWorld> = {},
  options: {
    onChange?: (world: FakeAuthWorld) => void;
    /** Who Google/Apple sign in as. */
    ssoEmail?: string;
    ssoRedirect?: (
      provider: SsoProvider,
      intent: AuthIntent,
      email: string
    ) => Promise<void>;
    /** Report the session as loading this long, like a cold page load. */
    sessionLatencyMs?: number;
    /** Answer code checks this late, like a round trip to the auth service. */
    verifyLatencyMs?: number;
    /** Models the desktop app: how the sign-in in the browser ends. */
    browser?: {
      /** The app has not opened the browser by itself yet. */
      automatic?: boolean;
      finish: () => Promise<BrowserSignInResult>;
    };
    /** The number a signed-in device shows, and how it answers this one. */
    approval?: { matchCode: string; status: () => NewDeviceStatus };
    /** The account a scanned code belongs to. Without it codes are gone. */
    scannedAccount?: { name: string; email: string };
    /** Models a computer, which can offer to connect a phone. */
    connectPhone?: SignedInDeviceSource;
    /** Who the device's passkey belongs to. Without it there is no such sign-in. */
    passkeyOwner?: string | null;
  } = {}
) {
  const [world, setWorld] = createStore<FakeAuthWorld>({
    ...defaultFakeAuthWorld(),
    ...overrides,
  });
  const [events, setEvents] = createSignal<FakeAuthEvent[]>([]);
  const [notifications, setNotifications] = createSignal<string[]>([]);
  const [calls, setCalls] = createSignal<string[]>([]);
  const [identifiedUsers, setIdentifiedUsers] = createSignal<
    Parameters<AuthContext['identify']>[0][]
  >([]);
  const call = (name: string) => setCalls((list) => [...list, name]);

  const update = (change: (draft: FakeAuthWorld) => void) => {
    setWorld(produce(change));
    options.onChange?.(structuredClone(unwrap(world)));
  };
  const signIn = (email: string) =>
    update((draft) => {
      draft.accounts[email] ??= { tutorialComplete: false };
      draft.user = userFor(email, draft.accounts[email]);
      draft.pendingEmail = undefined;
    });

  const [settled, setSettled] = createSignal(!options.sessionLatencyMs);
  if (options.sessionLatencyMs)
    setTimeout(() => setSettled(true), options.sessionLatencyMs);
  const session = (): AuthSession =>
    !settled()
      ? { t: 'loading' }
      : world.user
        ? { t: 'signed-in', user: { ...world.user } }
        : { t: 'signed-out' };

  let automatic = options.browser?.automatic ?? false;
  const { browser, passkeyOwner } = options;

  const answered = (email?: string) => {
    const status = options.approval?.status() ?? 'expired';
    if (status === 'signed-in' && email)
      update((draft) => {
        draft.pendingEmail = email;
      });
    return status;
  };

  const context: AuthContext = {
    session,
    ...(options.connectPhone && { connectPhone: options.connectPhone }),
    deviceApproval: {
      ask: async () => {
        call('askDevices');
        return options.approval?.matchCode;
      },
      check: async () => answered(),
      scanned: {
        linkOwner: async () =>
          options.scannedAccount
            ? { t: 'ok', value: { name: options.scannedAccount.name } }
            : { t: 'gone' },
        claim: async (code) => {
          call(`claim:${code}`);
          return options.approval
            ? {
                t: 'ok',
                value: {
                  secret: 'secret',
                  matchCode: options.approval.matchCode,
                },
              }
            : { t: 'gone' };
        },
        check: async () => answered(options.scannedAccount?.email),
      },
    },
    ...(browser && {
      browserSignIn: {
        claimAutomatic: () => {
          const claimed = automatic;
          automatic = false;
          return claimed;
        },
        start: async () => {
          call('browser:start');
          const result = await browser.finish();
          if (result.t === 'signed-in') signIn('returning@example.com');
          return result;
        },
        cancel: () => call('browser:cancel'),
      },
    }),
    ...(passkeyOwner !== undefined && {
      signInWithPasskey: async () => {
        call('passkey');
        if (passkeyOwner === null)
          return { t: 'failed', message: 'Your passkey was not used.' };
        update((draft) => {
          draft.pendingEmail = passkeyOwner;
        });
        return { t: 'asserted' };
      },
    }),
    startSso: async (provider, intent) => {
      call(`sso:${provider}:${intent}`);
      const email = options.ssoEmail ?? 'new@acme.com';
      if (options.ssoRedirect)
        return options.ssoRedirect(provider, intent, email);
      signIn(email);
    },
    sendEmailCode: async ({ email, handle, password, isAgent }) => {
      call(isAgent ? `sendAgentCode:${email}` : `sendCode:${email}`);
      const failure = world.failures.sendCode;
      if (failure !== undefined) return { t: 'failed', message: failure };
      const expected = world.passwordAccounts[email];
      if (expected !== undefined) {
        if (password === undefined) return { t: 'password-required' };
        if (password !== expected)
          return {
            t: 'failed',
            message:
              'Could not sign in. Check your email and password, then try again.',
          };
        signIn(email);
        return { t: 'signed-in' };
      }
      if (world.ssoDomains.some((domain) => email.endsWith(`@${domain}`)))
        return { t: 'redirected' };
      const known = Object.prototype.hasOwnProperty.call(world.accounts, email);
      if (world.unknownNeedsHandle && !known && !handle)
        return { t: 'handle-required' };
      update((draft) => {
        draft.pendingEmail = email;
        if (handle) draft.chosenHandles[email] = handle;
      });
      return world.autoCode
        ? { t: 'code-sent', autoCode: world.code }
        : { t: 'code-sent' };
    },
    verifyEmailCode: async ({ email, code }) => {
      call(`verify:${email}:${code}`);
      if (options.verifyLatencyMs)
        await new Promise((resolve) =>
          setTimeout(resolve, options.verifyLatencyMs)
        );
      if (world.failures.verify !== undefined) return { t: 'failed' };
      const attempts = world.codeAttempts[email] ?? 0;
      if (attempts >= world.codeAttemptLimit) return { t: 'rate-limited' };
      update((draft) => {
        draft.codeAttempts[email] = attempts + 1;
      });
      if (code !== world.code) return { t: 'invalid-code' };
      // The code only proves the mailbox. The session starts in completeLogin,
      // so a passkey step can still mount before the workspace replaces it.
      update((draft) => {
        draft.pendingEmail = email;
      });
      return { t: 'verified' };
    },
    redeemSessionToken: async (token) => {
      call(`redeem:${token}`);
      const email = world.sessionTokens[token];
      if (!email) return false;
      signIn(email);
      return true;
    },
    passkeyMode: async (email) => (world.passkeys[email] ? 'assert' : 'none'),
    registerPasskey: async ({ email }) => {
      const id = `passkey:${email}`;
      update((draft) => {
        draft.passkeys[email] = id;
      });
      return { t: 'registered' };
    },
    assertPasskey: async ({ email }) => {
      if (!world.passkeys[email])
        return {
          t: 'failed',
          message:
            'Your passkey was not used. Try again, or sign in on the device that has it.',
        };
      return { t: 'asserted' };
    },
    authorizeDesktopSignIn: async ({ challenge, userId }) => {
      call(`authorizeDesktop:${challenge}`);
      return world.user?.id === userId ? 'desktop-code' : undefined;
    },
    completeLogin: async () => {
      call('completeLogin');
      const email = world.pendingEmail;
      if (email) signIn(email);
    },
    identify: (user) => {
      call(`identify:${user.id}`);
      setIdentifiedUsers((list) => [...list, user]);
    },
    pageView: (name) => call(`pageView:${name}`),
    track: (event, data) => setEvents((list) => [...list, { event, data }]),
    notifyFailure: (message) => setNotifications((list) => [...list, message]),
  };

  return {
    context,
    world,
    update,
    events,
    notifications,
    calls,
    identifiedUsers,
  };
}
