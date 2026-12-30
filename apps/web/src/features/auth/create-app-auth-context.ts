import {
  askByEmailCode,
  checkEmailCodeRequest,
  scannedDeviceSource,
  signedInDeviceSource,
} from '@app/features/device-sign-in/queries/requests';
import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { trainingRequested } from '@app/lib/analytics/demoJourney';
import {
  claimAutomaticBrowserSignIn,
  forgetSignOutByChoice,
} from '@core/auth/automatic-browser-sign-in';
import { GOOGLE_GMAIL_IDP, MICROSOFT_IDP } from '@core/auth/email';
import { toast } from '@core/component/Toast/Toast';
import { createSteadyIsAuthenticated } from '@core/context/user';
import { useEmailLinks } from '@core/email-link';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { syncLoginStorage } from '@core/util/cookies';
import { unsetTokenPromise } from '@core/util/fetchWithToken';
import { fireAndForget } from '@core/util/fireAndForget';
import { isDesktopPlatform, isTauri } from '@core/util/platform';
import { queryAccountSessionPending } from '@queries/auth/account-scope';
import {
  invalidateAllAfterLogin,
  useUserInfoQuery,
} from '@queries/auth/user-info';
import { queryReadyGate } from '@queries/gate';
import { detect } from 'detect-browser';
import { match } from 'ts-pattern';
import type { AuthContext, AuthSession } from './context/auth-context';
import {
  assertPasskey,
  exchangeSessionCode,
  passkeyMode,
  registerPasskey,
  sendEmailCode,
  signInWithPasskey,
  supportsPasskeys,
  verifyEmailCode,
} from './queries/auth-requests';
import {
  authorizeDesktopSignIn,
  cancelBrowserSignIn,
  signInWithBrowser,
} from './queries/browser-sign-in';
import { useSsoLogin } from './useSsoLogin';

/** The new cookies are HttpOnly: a reload checks them only with the hint. */
async function noteSignedIn<T>(checked: Promise<T>): Promise<T> {
  const status = await checked;
  if (status === 'signed-in') syncLoginStorage(true);
  return status;
}

/** Real auth service, analytics, and session refresh behind the auth contract. */
export function createAppAuthContext(options?: {
  /** The sign-in the page's URL says it returns from. */
  returnedSsoAttempt?: () => unknown;
}): AuthContext {
  const analytics = useAnalytics();
  const userInfo = useUserInfoQuery();
  const { initEmailLink } = useEmailLinks();
  const loginSso = useSsoLogin();
  const signupSso = useSsoLogin({ signupMode: true });
  const agentSignupSso = useSsoLogin({ signupMode: true, isAgent: true });

  // A signed-out visitor's request 401s rather than answering unauthenticated.
  const isAuthenticated = createSteadyIsAuthenticated(
    userInfo,
    queryAccountSessionPending
  );

  const session = (): AuthSession => {
    if (isAuthenticated() === false) return { t: 'signed-out' };
    const data = queryReadyGate(userInfo) ? userInfo.data : undefined;
    if (!data?.userId) return { t: 'loading' };
    return {
      t: 'signed-in',
      user: {
        id: data.userId,
        email: data.email ?? undefined,
        handle: data.handle,
        name: data.name ?? undefined,
        tutorialComplete: data.tutorialComplete === true,
        isAgent: data.isAgent === true,
      },
    };
  };

  const completeLogin = async () => {
    forgetSignOutByChoice();
    // Reset token state only after the session cookies have changed; resetting
    // earlier lets a visibility-triggered refresh re-latch the old generation.
    unsetTokenPromise();
    await invalidateAllAfterLogin();
    if (trainingRequested()) return;
    await initEmailLink().match(
      () => {},
      (error) => {
        if (error.tag !== 'AlreadyInitialized')
          console.error('Failed to init email link on login', error);
      }
    );
  };

  return {
    session,
    startSso: (provider, intent) => {
      const startSsoFor = match(intent)
        .with('login', () => loginSso)
        .with('signup', () => signupSso)
        .with('agent-signup', () => agentSignupSso)
        .exhaustive();
      const idpName = match(provider)
        // Identity only. Gmail can be connected separately from inside Rox.
        .with('google', () =>
          trainingRequested() ? 'google' : GOOGLE_GMAIL_IDP
        )
        .with('microsoft', () => MICROSOFT_IDP)
        .with('apple', () => 'Apple')
        .exhaustive();
      return startSsoFor(idpName);
    },
    sendEmailCode,
    verifyEmailCode,
    passkeyMode,
    registerPasskey: async (input) => {
      const result = await registerPasskey(input);
      // The phone offer comes before `completeLogin`: a reload there stays
      // signed in.
      if (result.t === 'registered') syncLoginStorage(true);
      return result;
    },
    assertPasskey,
    // The native apps' pages are not on the site's own address, so the system
    // offers them none of its passkeys.
    ...(!isTauri() && supportsPasskeys() && { signInWithPasskey }),
    ...(isDesktopPlatform() && {
      browserSignIn: {
        // An app started in the background must not open a browser window.
        claimAutomatic: () =>
          document.visibilityState === 'visible' &&
          claimAutomaticBrowserSignIn(),
        start: async () => {
          const result = await signInWithBrowser();
          if (result.t !== 'signed-in') return result;
          // The new cookies are HttpOnly: a reload checks them only with this.
          syncLoginStorage(true);
          await completeLogin();
          return result;
        },
        cancel: () => fireAndForget(cancelBrowserSignIn(), 'browser-sign-in'),
      },
    }),
    deviceApproval: {
      ask: askByEmailCode,
      check: () => noteSignedIn(checkEmailCodeRequest()),
      scanned: {
        ...scannedDeviceSource,
        check: (secret) => noteSignedIn(scannedDeviceSource.check(secret)),
      },
    },
    // A phone cannot scan its own screen.
    ...(!isTouchDevice() && { connectPhone: signedInDeviceSource }),
    authorizeDesktopSignIn,
    redeemSessionToken: async (token) => {
      const attempt = options?.returnedSsoAttempt?.();
      if (!(await exchangeSessionCode(token, attempt))) return false;
      await completeLogin();
      return true;
    },
    completeLogin,
    identify: (user) =>
      analytics.identify(user.id, {
        email: user.email,
        os: detect(navigator.userAgent)?.os?.replaceAll(' ', ''),
      }),
    pageView: (name) => analytics.pageView(name),
    track: (event, data) => analytics.track(event, data),
    notifyFailure: (message) => toast.failure(message),
  };
}
