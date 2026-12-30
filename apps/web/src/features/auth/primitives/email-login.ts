import { createDeviceApproval } from '@app/features/device-sign-in/primitives/device-approval';
import { t } from '@app/lib/i18n';
import english from '@app/lib/i18n/locales/en/sign-in';
import { isAllowedHandle, mailboxAddress } from '@core/constant/mailbox-handle';
import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal, onCleanup } from 'solid-js';
import type {
  AuthContext,
  AuthIntent,
  VerifyCodeResult,
} from '../context/auth-context';
import { isCompleteCode, RESEND_AFTER_SECONDS } from '../core/email-code';
import { typedUsername, usernameAddress } from '../core/username';
import { fireOnboardingConfetti } from '../motion/confetti';
import { pushOnboardingToast } from '../motion/onboarding-toast-stack';

export type LoginStep =
  | 'choose'
  | 'email'
  | 'address'
  | 'verify'
  | 'passkey'
  /** Right after a new passkey: offers to connect the phone too. */
  | 'phone';

const VERIFY_ERRORS = {
  'invalid-code': 'signIn.invalidCode',
  'rate-limited': 'signIn.rateLimit',
  failed: 'signIn.verifyFailed',
} as const satisfies Record<
  Exclude<VerifyCodeResult['t'], 'verified' | 'pending-passkey'>,
  string
>;

export const SEND_ERROR_SIGNUP_DISABLED = english.signupDisabled;
export const SEND_ERROR_ROX_DOMAIN_SIGNUP = english.addressNotFound;
export const SEND_ERROR_RATE_LIMIT = english.rateLimit;
export const SEND_ERROR_CREATE_USER = english.createFailed;
export const SEND_ERROR_FALLBACK = english.sendFailed;

export function roxReservePrompt(desiredHandle: string): string {
  return t('signIn.reserve', { handle: desiredHandle });
}

// Match the original client messages before translating. Server details stay private.
const KNOWN_CLIENT_MESSAGES = new Map([
  [english.unreachable, 'signIn.unreachable'],
  [english.passwordFailed, 'signIn.passwordFailed'],
  [english.startSsoFailed, 'signIn.startSsoFailed'],
  [english.signupDisabled, 'signIn.signupDisabled'],
  [english.addressNotFound, 'signIn.addressNotFound'],
  [english.rateLimit, 'signIn.rateLimit'],
  [english.createFailed, 'signIn.createFailed'],
  [english.sendFailed, 'signIn.sendFailed'],
] as const);

function extractServerErrorDetail(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\s*[\[{]/.test(trimmed)) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        for (const key of ['message', 'error', 'detail']) {
          if (typeof record[key] === 'string' && record[key].trim()) {
            return record[key].trim();
          }
        }
      }
    } catch {
      // Malformed JSON still gets redacted below.
    }
  }
  return trimmed;
}

/**
 * Maps auth server errors to localized messages (R-10).
 * Never surfaces raw JSON payloads or raw technical server strings to the UI.
 */
export function formatSendError(
  message: string | undefined,
  status?: number,
  email?: string
): string {
  const raw = (message ?? '').trim();
  const known = KNOWN_CLIENT_MESSAGES.get(raw);
  if (known) return t(known);

  const detail = extractServerErrorDetail(raw);
  if (raw || status !== undefined) {
    console.debug('[auth] sendEmailCode failed', { status, raw });
  }

  const normalized = detail.toLowerCase();
  if (
    status === 403 ||
    /signup\s+is\s+not\s+allowed/i.test(normalized) ||
    /registration\s+(is\s+)?(disabled|not\s+allowed)/i.test(normalized)
  ) {
    if (email && /@rox\.one$/i.test(email.trim())) {
      return t('signIn.addressNotFound');
    }
    return t('signIn.signupDisabled');
  }
  if (status === 429 || /rate[\s_-]?limit|too\s+many/i.test(normalized)) {
    return t('signIn.rateLimit');
  }
  if (/unable\s+to\s+create\s+user/i.test(normalized)) {
    return t('signIn.createFailed');
  }
  return t('signIn.sendFailed');
}

type EmailLoginCapabilities = Pick<
  AuthContext,
  | 'session'
  | 'sendEmailCode'
  | 'verifyEmailCode'
  | 'completeLogin'
  | 'identify'
  | 'track'
  | 'passkeyMode'
  | 'registerPasskey'
  | 'assertPasskey'
  | 'deviceApproval'
  | 'connectPhone'
>;

/**
 * Sign-in by emailed one-time code (or, for a few accounts, a password):
 * email, then a chosen @rox.one address when the person is new, then the
 * code, then a passkey for a new account or an existing one.
 */
export function createEmailLogin(
  context: EmailLoginCapabilities,
  options: {
    intent: AuthIntent;
    initialEmail?: string;
    /** Open directly on the email or verify step when returning from an email link. */
    initialStep?: 'email' | 'verify';
    /** Send the code for `initialEmail` right away (dev persona links). */
    autoStart?: boolean;
    /**
     * After the one-time code is verified, before `completeLogin` swaps the
     * page. May return a rollback callback invoked if completion fails.
     */
    onEmailCodeVerified?: () => (() => void) | void;
    /** After a verified sign-in, before the session swaps the page. */
    onVerified?: () => void;
    /** A provider sign-in just failed: open on the email step and say why. */
    fallbackNotice?: string;
  }
) {
  const [step, setStep] = createSignal<LoginStep>(
    options.initialStep === 'verify' && options.initialEmail
      ? 'verify'
      : options.initialEmail || options.fallbackNotice
        ? 'email'
        : 'choose'
  );
  const [email, setEmail] = createSignal(options.initialEmail ?? '');
  /** Where the code was sent, when that is not what the person typed. */
  const [username, setUsername] = createSignal<string>();
  /** The account's own address, once a code proved the mailbox. */
  const [accountEmail, setAccountEmail] = createSignal<string>();
  /** The session is ready; the page holds it back until the phone offer ends. */
  const [offeringPhone, setOfferingPhone] = createSignal(false);
  const codeAddress = () => {
    const name = username();
    return name ? usernameAddress(name) : email();
  };
  const passkeyEmail = () => accountEmail() ?? codeAddress();
  const [handle, setHandle] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [passwordRequired, setPasswordRequired] = createSignal(false);
  /** A code went out with a chosen address, so this person is creating an account. */
  const [createdAccount, setCreatedAccount] = createSignal(false);
  const [passkeyKind, setPasskeyKind] = createSignal<'enroll' | 'assert'>(
    'enroll'
  );
  const [passkeyAttemptId, setPasskeyAttemptId] = createSignal<string>();
  const [passkeyError, setPasskeyError] = createSignal<string>();
  const [passkeyBusy, setPasskeyBusy] = createSignal(false);
  const [sending, setSending] = createSignal(false);
  const [sendError, setSendError] = createSignal<string | undefined>(
    options.fallbackNotice
  );
  const [code, setCode] = createSignal('');
  const [verifying, setVerifying] = createSignal(false);
  const [verifyError, setVerifyError] = createSignal<string>();
  const [resendIn, setResendIn] = createSignal(0);

  let attempt = 0;
  let verifiedAttempt: number | undefined;
  let pendingPasskeyFromVerify: 'enroll' | 'assert' | undefined;
  const resetAttempt = () => {
    attempt += 1;
    verifiedAttempt = undefined;
    pendingPasskeyFromVerify = undefined;
    setPasskeyAttemptId(undefined);
    setAccountEmail();
    approval.stop();
  };

  let countdown: ReturnType<typeof setInterval> | undefined;
  const startResendCountdown = () => {
    clearInterval(countdown);
    setResendIn(RESEND_AFTER_SECONDS);
    countdown = setInterval(() => {
      setResendIn((seconds) => Math.max(0, seconds - 1));
      if (resendIn() === 0) clearInterval(countdown);
    }, 1000);
  };
  onCleanup(() => clearInterval(countdown));

  const finish = async () => {
    approval.stop();
    await context.completeLogin();
    const session = context.session();
    if (session.t === 'signed-in') {
      context.track('login', { method: 'email' });
      context.identify(session.user);
    }
    options.onVerified?.();
  };

  const approval = createDeviceApproval(finish);
  /** Asks the signed-in devices to let this one in instead of a passkey. */
  const askSignedInDevices = async () => {
    const currentAttempt = attempt;
    const matchCode = await context.deviceApproval.ask();
    if (matchCode === undefined || attempt !== currentAttempt) return;
    if (step() !== 'passkey') return;
    approval.wait(matchCode, context.deviceApproval.check);
  };

  const verify = async (value = code()) => {
    const address = codeAddress();
    if (verifying() || !isCompleteCode(value) || !address) return;
    setVerifying(true);
    setVerifyError();
    const currentAttempt = attempt;
    if (verifiedAttempt !== currentAttempt) {
      const result = await context.verifyEmailCode({
        email: address,
        code: value,
      });
      if (attempt !== currentAttempt) {
        setVerifying(false);
        return;
      }
      if (result.t === 'pending-passkey') {
        verifiedAttempt = currentAttempt;
        pendingPasskeyFromVerify = result.mode;
        setPasskeyAttemptId(result.attemptId);
        setAccountEmail(result.email);
        setPasskeyKind(result.mode);
        setPasskeyError();
        setStep('passkey');
        if (result.mode === 'assert')
          fireAndForget(askSignedInDevices(), 'email-login');
        setVerifying(false);
        return;
      }
      if (result.t !== 'verified') {
        setVerifying(false);
        // A rejected code must not spend another attempt on Verify.
        if (result.t === 'invalid-code') setCode('');
        setVerifyError(t(VERIFY_ERRORS[result.t]));
        return;
      }
      // The one-time code is consumed even if local session cleanup fails.
      // Only this attempt may retry completion without verifying it again.
      verifiedAttempt = currentAttempt;
    }
    const rollback = options.onEmailCodeVerified?.();
    try {
      if (pendingPasskeyFromVerify) {
        setPasskeyKind(pendingPasskeyFromVerify);
        setPasskeyError();
        setStep('passkey');
        setVerifying(false);
        return;
      }
      if (createdAccount()) {
        setPasskeyKind('enroll');
        setPasskeyError();
        setStep('passkey');
        setVerifying(false);
        return;
      }
      const mode = await context.passkeyMode(address);
      if (attempt !== currentAttempt) {
        setVerifying(false);
        return;
      }
      if (mode === 'error') {
        setVerifyError(t('signIn.lookupError'));
        setVerifying(false);
        return;
      }
      if (mode === 'assert') {
        setPasskeyKind('assert');
        setPasskeyError();
        setStep('passkey');
        setVerifying(false);
        return;
      }
      await finish();
    } catch (error) {
      rollback?.();
      setVerifying(false);
      throw error;
    }
  };

  /** Send (or resend) the code. `withHandle` carries the chosen address. */
  const send = async (withHandle: boolean): Promise<boolean> => {
    const typed = email().trim();
    const name = options.intent === 'login' ? typedUsername(typed) : undefined;
    if (typed && !name && !typed.includes('@')) {
      setSendError(t('deviceSignIn.emailOrUsernameInvalid'));
      return false;
    }
    const address = name ? usernameAddress(name) : typed;
    const chosen = handle().trim().toLowerCase();
    const usePreReservedHandle =
      !withHandle && Boolean(chosen) && isAllowedHandle(chosen);
    const effectiveWithHandle = withHandle || usePreReservedHandle;
    if (sending() || !address) return false;
    if (withHandle && !chosen) return false;
    if (withHandle && !isAllowedHandle(chosen)) {
      setSendError(t('signIn.handleError'));
      return false;
    }
    const resending = step() === 'verify';
    resetAttempt();
    setSending(true);
    setSendError();
    try {
      const requestPayload = {
        email: address,
        handle: effectiveWithHandle ? chosen : undefined,
        password: passwordRequired() ? password() : undefined,
        isAgent: options.intent === 'agent-signup',
        ...(name && { existingAccountOnly: true }),
      };
      let result = await context.sendEmailCode(requestPayload);
      // Silent failover retry on transient 5xx/network hiccup so users are never stalled.
      if (
        result.t === 'failed' &&
        (result.status === undefined || result.status >= 500) &&
        !result.message.toLowerCase().includes('signup is not allowed') &&
        !result.message.toLowerCase().includes('password')
      ) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        result = await context.sendEmailCode(requestPayload);
      }
      switch (result.t) {
        case 'code-sent':
          if (effectiveWithHandle) setCreatedAccount(true);
          setUsername(name);
          setEmail(typed);
          setCode('');
          setStep('verify');
          startResendCountdown();
          if (withHandle && !resending) {
            fireOnboardingConfetti();
            pushOnboardingToast(
              t('signIn.handleSelected', { handle: chosen }),
              t('signIn.addressSelected', {
                address: mailboxAddress(chosen),
                handle: chosen,
              })
            );
          }
          pushOnboardingToast(
            t('signIn.codeSent'),
            name
              ? t('signIn.checkOwnInbox')
              : t('signIn.checkInbox', { email: address })
          );
          if (result.autoCode) {
            setCode(result.autoCode);
            fireAndForget(verify(result.autoCode), 'email-login');
          }
          return true;
        case 'password-required':
          setPasswordRequired(true);
          return false;
        case 'handle-required':
          setSendError();
          setStep('address');
          return false;
        case 'handle-taken':
          // The address may have been chosen before the email step, so open
          // the step where it can be changed.
          setSendError(t('signIn.handleTaken'));
          setStep('address');
          return false;
        case 'signed-in':
          await finish();
          return false;
        case 'redirected':
          return false;
        case 'failed': {
          // Frictionless @rox.one claim failover: if a new user types desiredhandle@rox.one,
          // reserve that handle and ask for their personal email for the verification code.
          const isRoxDomain403 =
            /@rox\.one$/i.test(address) &&
            (result.status === 403 ||
              /signup\s+is\s+not\s+allowed/i.test(result.message));
          if (isRoxDomain403) {
            const desired = address
              .split('@')[0]
              .toLowerCase()
              .replace(/[^a-z0-9._-]/g, '');
            if (isAllowedHandle(desired)) {
              setHandle(desired);
              setEmail('');
              setSendError(roxReservePrompt(desired));
              return false;
            }
          }
          setSendError(formatSendError(result.message, result.status, address));
          return false;
        }
      }
    } finally {
      setSending(false);
    }
  };

  const submitPasskey = async () => {
    if (passkeyBusy()) return;
    setPasskeyBusy(true);
    setPasskeyError();
    const outcome =
      passkeyKind() === 'assert'
        ? await context.assertPasskey({
            email: passkeyEmail(),
            attemptId: passkeyAttemptId(),
          })
        : await context.registerPasskey({
            email: passkeyEmail(),
            attemptId: passkeyAttemptId(),
          });
    if (outcome.t === 'failed') {
      setPasskeyBusy(false);
      setPasskeyError(outcome.message);
      return;
    }
    if (passkeyKind() === 'enroll') {
      pushOnboardingToast(
        t('signIn.passkeyAdded'),
        t('signIn.passkeyProtected')
      );
      if (context.connectPhone) {
        setPasskeyBusy(false);
        setOfferingPhone(true);
        setStep('phone');
        return;
      }
    }
    try {
      await finish();
    } catch (error) {
      setPasskeyBusy(false);
      throw error;
    }
  };

  /** Leaves the phone offer, with or without a connected phone. */
  const leavePhoneOffer = async () => {
    if (passkeyBusy()) return;
    setPasskeyBusy(true);
    try {
      await finish();
      setOfferingPhone(false);
    } finally {
      setPasskeyBusy(false);
    }
  };

  if (options.autoStart && options.initialEmail)
    fireAndForget(send(false), 'email-login');

  return {
    step,
    email,
    handle,
    setHandle,
    createdAccount,
    passkeyKind,
    passkeyError,
    passkeyBusy,
    /** The username the code was asked for, when no address was typed. */
    username,
    approval: approval.state,
    offeringPhone,
    leavePhoneOffer: () => fireAndForget(leavePhoneOffer(), 'email-login'),
    setEmail: (address: string) => {
      if (address !== email()) {
        resetAttempt();
        setUsername();
        setCreatedAccount(false);
      }
      return setEmail(address);
    },
    password,
    setPassword,
    passwordRequired,
    sending,
    sendError,
    code,
    setCode: (value: string) => {
      if (value !== code()) setVerifyError();
      return setCode(value);
    },
    verifying,
    verifyError,
    resendIn,
    canVerify: () => isCompleteCode(code()) && !verifying(),
    chooseEmail: () => {
      resetAttempt();
      if (options.intent !== 'login')
        context.track('sign_up_click', { method: 'email' });
      setStep('email');
    },
    submitEmail: () => fireAndForget(send(false), 'email-login'),
    submitAddress: () => fireAndForget(send(true), 'email-login'),
    verify: (value?: string) => fireAndForget(verify(value), 'email-login'),
    submitPasskey: () => fireAndForget(submitPasskey(), 'email-login'),
    resend: async () => {
      setVerifyError();
      // A failed resend may be retried at once; a sent one restarts the wait.
      if (!(await send(createdAccount()))) setResendIn(0);
    },
    back: () => {
      resetAttempt();
      if (step() === 'verify' || step() === 'address' || step() === 'passkey') {
        setCode('');
        setVerifyError();
        setSendError();
        setPasskeyError();
        setStep('email');
      } else {
        setSendError();
        setStep('choose');
      }
    },
  };
}

export type EmailLogin = ReturnType<typeof createEmailLogin>;
