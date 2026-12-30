import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { Stepper } from '@ui/components/Stepper';
import {
  type Accessor,
  type JSX,
  Match,
  onMount,
  Show,
  Switch,
} from 'solid-js';
import { AddressForm } from '../components/address-form';
import { DeviceApprovalForm } from '../components/device-approval-form';
import { EmailForm } from '../components/email-form';
import { LoginCard } from '../components/login-card';
import { LoginPicker } from '../components/login-picker';
import { PasskeyForm } from '../components/passkey-form';
import { PasskeyInBrowser } from '../components/passkey-in-browser';
import { VerifyForm } from '../components/verify-form';
import {
  type AuthIntent,
  type AuthUser,
  useAuthContext,
} from '../context/auth-context';
import {
  type BrowserSignIn,
  createBrowserSignIn,
} from '../primitives/browser-sign-in';
import {
  createEmailLogin,
  type EmailLogin,
  type LoginStep,
} from '../primitives/email-login';
import { createPasskeySignIn } from '../primitives/passkey-sign-in';
import {
  createSessionIdentity,
  redeemSessionToken,
} from '../primitives/session';
import { PhoneOffer } from './phone-offer';

/** What desktop sign-up hands onboarding's opening slides. */
export type SignupJourneySlots = {
  onGoogle: () => Promise<void>;
  /** Absent while Microsoft sign-up is off. */
  onMicrosoft?: () => Promise<void>;
  onBackFromEmail: () => void;
  onSignIn: () => void;
  onAgentSignup: () => void;
  emailForm: JSX.Element;
  showingEmail: boolean;
};

/** Sign-in and sign-up by an emailed code, then whatever comes next. */
export function AuthView(props: {
  intent: AuthIntent;
  showApple: boolean;
  /** The header yields to the on-screen keyboard on phones. */
  compact: boolean;
  initialEmail?: string;
  initialStep?: 'email' | 'verify';
  autoStart?: boolean;
  /** Why a provider sign-in just failed; the email step opens instead. */
  ssoFallbackNotice?: string;
  /** The session code an SSO return put on the URL. */
  token?: string;
  /** Runs after an email code verifies, before session refresh mounts onboarding. */
  onEmailCodeVerified?: () => (() => void) | void;
  /** Runs before starting SSO from the login card (not the `/signup` slides). */
  onBeforeLoginSso?: () => void;
  onVerified?: () => void;
  /** Desktop sign-up: onboarding's slides host Google and the email form. */
  signupJourney?: (slots: SignupJourneySlots) => JSX.Element;
  /** Switches a returning visitor from sign-up to sign-in. */
  onSignIn?: () => void;
  /** Switches an agent from sign-up to the agent signup page. */
  onAgentSignup?: () => void;
  /**
   * Shown while the session is still resolving on a cold load, instead of the
   * signed-out screens a returning visitor would otherwise see flash by.
   */
  pending?: () => JSX.Element;
  /** What a signed-in visitor sees instead. */
  signedIn: (user: Accessor<AuthUser>) => JSX.Element;
}) {
  const context = useAuthContext();
  const login = createEmailLogin(context, {
    intent: props.intent,
    initialEmail: props.initialEmail,
    initialStep: props.initialStep,
    autoStart: props.autoStart,
    onEmailCodeVerified: props.onEmailCodeVerified,
    onVerified: props.onVerified,
    fallbackNotice: props.ssoFallbackNotice,
  });
  const browser = createBrowserSignIn(context, {
    // A session code on the URL is already signing the person in.
    automatic: props.intent === 'login' && !props.token,
  });
  const passkey = createPasskeySignIn(context);
  createSessionIdentity(context);
  redeemSessionToken(context, () => props.token);
  onMount(() => context.pageView(props.intent));

  const user = () => {
    // The page after sign-in waits until the phone offer is answered.
    if (login.offeringPhone()) return undefined;
    const session = context.session();
    return session.t === 'signed-in' ? session.user : undefined;
  };

  const signedOut = () => (
    <Switch>
      <Match when={props.signupJourney}>
        {(journey) =>
          journey()({
            onGoogle: () => Promise.resolve(),
            onMicrosoft: undefined,
            onBackFromEmail: login.back,
            onSignIn: () => props.onSignIn?.(),
            onAgentSignup: () => props.onAgentSignup?.(),
            showingEmail: login.step() !== 'choose',
            emailForm: (
              <Show when={login.step() !== 'choose'}>
                <Stepper
                  step={JOURNEY_STEP[login.step()]}
                  transition={Stepper.transitions.scale}
                >
                  <Stepper.Step>
                    <EmailStep login={login} intent={props.intent} />
                  </Stepper.Step>
                  <Stepper.Step>
                    <AddressStep login={login} />
                  </Stepper.Step>
                  <Stepper.Step>
                    <VerifyStep login={login} intent={props.intent} />
                  </Stepper.Step>
                  <Stepper.Step>
                    <PasskeyStep login={login} browser={browser} />
                  </Stepper.Step>
                  <Stepper.Step>
                    <PhoneStep login={login} />
                  </Stepper.Step>
                </Stepper>
              </Show>
            ),
          })
        }
      </Match>
      <Match when={true}>
        <LoginCard
          compact={props.compact}
          agentSignup={props.intent === 'agent-signup'}
        >
          <Stepper
            step={STEP_INDEX[login.step()]}
            transition={Stepper.transitions.scale}
          >
            <Stepper.Step>
              <LoginPicker
                showApple={props.showApple}
                onApple={() => {
                  props.onBeforeLoginSso?.();
                  fireAndForget(
                    context.startSso('apple', props.intent),
                    'auth'
                  );
                }}
                onEmail={login.chooseEmail}
                browser={
                  props.intent === 'login' && browser.available()
                    ? { phase: browser.phase(), onStart: browser.start }
                    : undefined
                }
                passkey={
                  props.intent === 'login' && passkey.available
                    ? {
                        busy: passkey.busy(),
                        error: passkey.error(),
                        onStart: passkey.start,
                      }
                    : undefined
                }
              />
            </Stepper.Step>
            <Stepper.Step>
              <EmailStep login={login} intent={props.intent} />
            </Stepper.Step>
            <Stepper.Step>
              <AddressStep login={login} />
            </Stepper.Step>
            <Stepper.Step>
              <VerifyStep login={login} intent={props.intent} />
            </Stepper.Step>
            <Stepper.Step>
              <PasskeyStep login={login} browser={browser} />
            </Stepper.Step>
            <Stepper.Step>
              <PhoneStep login={login} />
            </Stepper.Step>
          </Stepper>
        </LoginCard>
      </Match>
    </Switch>
  );

  return (
    <Show when={context.session().t !== 'loading'} fallback={props.pending?.()}>
      <Show when={user()} fallback={signedOut()}>
        {(signedIn) => (
          // Refreshes update the existing workspace; only changing accounts
          // should remount it and restart its pending work.
          <Show when={signedIn().id} keyed>
            {(_id) => props.signedIn(signedIn)}
          </Show>
        )}
      </Show>
    </Show>
  );
}

const STEP_INDEX = {
  choose: 0,
  email: 1,
  address: 2,
  verify: 3,
  passkey: 4,
  phone: 5,
} as const satisfies Record<LoginStep, number>;

const JOURNEY_STEP = {
  choose: 0,
  email: 0,
  address: 1,
  verify: 2,
  passkey: 3,
  phone: 4,
} as const satisfies Record<LoginStep, number>;

function EmailStep(props: { login: EmailLogin; intent: AuthIntent }) {
  return (
    <EmailForm
      acceptsUsername={props.intent === 'login'}
      email={props.login.email()}
      password={props.login.password()}
      passwordRequired={props.login.passwordRequired()}
      sending={props.login.sending()}
      error={props.login.sendError()}
      onEmailInput={props.login.setEmail}
      onPasswordInput={props.login.setPassword}
      onSubmit={props.login.submitEmail}
      onBack={props.login.back}
    />
  );
}

function AddressStep(props: { login: EmailLogin }) {
  return (
    <AddressForm
      local={props.login.handle()}
      sending={props.login.sending()}
      error={props.login.sendError()}
      onLocalInput={props.login.setHandle}
      onSubmit={props.login.submitAddress}
      onBack={props.login.back}
    />
  );
}

function PasskeyStep(props: { login: EmailLogin; browser: BrowserSignIn }) {
  const context = useAuthContext();
  const alternative = () => {
    if (props.browser.available())
      return {
        label: t('deviceSignIn.continueInBrowser'),
        busy: props.browser.phase() === 'waiting',
        onStart: props.browser.start,
      };
    // The phone apps cannot use the site's passkeys.
    if (!context.signInWithPasskey) return undefined;
    return {
      label: t('deviceSignIn.usePasskey'),
      busy: props.login.passkeyBusy(),
      onStart: props.login.submitPasskey,
    };
  };
  return (
    <Switch
      fallback={
        <PasskeyForm
          mode={props.login.passkeyKind()}
          busy={props.login.passkeyBusy()}
          error={props.login.passkeyError()}
          onSubmit={props.login.submitPasskey}
          onBack={props.login.back}
        />
      }
    >
      <Match when={props.login.approval().t !== 'idle'}>
        <DeviceApprovalForm
          state={props.login.approval()}
          alternative={alternative()}
          error={props.login.passkeyError()}
          onBack={props.login.back}
        />
      </Match>
      <Match when={props.browser.available()}>
        <PasskeyInBrowser
          phase={props.browser.phase()}
          onStart={props.browser.start}
          onBack={props.login.back}
        />
      </Match>
    </Switch>
  );
}

function PhoneStep(props: { login: EmailLogin }) {
  const context = useAuthContext();
  return (
    <Show when={props.login.offeringPhone() && context.connectPhone}>
      {(source) => (
        <PhoneOffer
          source={source()}
          leaving={props.login.passkeyBusy()}
          onLeave={props.login.leavePhoneOffer}
        />
      )}
    </Show>
  );
}

function VerifyStep(props: { login: EmailLogin; intent: AuthIntent }) {
  return (
    <VerifyForm
      email={props.login.email()}
      username={props.login.username()}
      offersQrCode={props.intent === 'login'}
      code={props.login.code()}
      verifying={props.login.verifying()}
      canVerify={props.login.canVerify()}
      resendIn={props.login.resendIn()}
      resending={props.login.sending()}
      error={props.login.verifyError() ?? props.login.sendError()}
      onCodeInput={props.login.setCode}
      onVerify={props.login.verify}
      onResend={() => fireAndForget(props.login.resend(), 'auth')}
      onBack={props.login.back}
    />
  );
}
