import { OnboardingShell } from '@app/features/onboarding/components/onboarding-shell';
import { t } from '@app/lib/i18n';
import { RoxMark } from '@core/component/RoxMark';
import { isPlaceholderAddress } from '@core/user';
import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal, type JSX, Show } from 'solid-js';
import { AuthButton, FormError } from '../components/form-fields';
import { type AuthUser, useAuthContext } from '../context/auth-context';
import {
  type DesktopSignInPage,
  type DesktopSignInRequest,
  desktopCallbackUrl,
} from '../core/desktop-sign-in';

/**
 * The page the desktop app opens in the browser: one press hands this
 * browser's account to the app. The press is required, so no link can sign
 * an app in unnoticed.
 */
export function DesktopSignInView(props: {
  page: DesktopSignInPage;
  /** Another site shows the page inside its own and could steal the press. */
  framed: boolean;
  /** Leaves for the desktop app's own address. */
  leave: (url: string) => void;
  /** Signs out here and comes back to this page as somebody else. */
  onOtherAccount: () => Promise<void>;
  avatar: (user: AuthUser) => JSX.Element;
  /** What a signed-out visitor sees; it comes back here after signing in. */
  signedOut: (request: DesktopSignInRequest) => JSX.Element;
  pending: () => JSX.Element;
}) {
  const context = useAuthContext();
  const request = () =>
    props.page.t === 'request' && !props.framed
      ? props.page.request
      : undefined;
  const user = () => {
    const session = context.session();
    return session.t === 'signed-in' ? session.user : undefined;
  };
  return (
    <Show
      when={request()}
      fallback={
        <Card
          title={
            props.page.t === 'done'
              ? t('desktopSignIn.doneTitle')
              : t('desktopSignIn.invalidTitle')
          }
          body={
            props.page.t === 'done'
              ? t('desktopSignIn.doneBody')
              : t('desktopSignIn.invalidBody')
          }
        />
      }
    >
      {(current) => (
        <Show
          when={context.session().t !== 'loading'}
          fallback={props.pending()}
        >
          <Show when={user()} fallback={props.signedOut(current())}>
            {(signedIn) => (
              <Confirm
                user={signedIn()}
                avatar={props.avatar(signedIn())}
                request={current()}
                leave={props.leave}
                onOtherAccount={props.onOtherAccount}
              />
            )}
          </Show>
        </Show>
      )}
    </Show>
  );
}

/**
 * Names the account on the button. A username belongs to one account; people
 * share display names, so without a username the address says which it is.
 */
function accountLabel(user: AuthUser) {
  if (user.handle) return `@${user.handle}`;
  return user.email && !isPlaceholderAddress(user.email)
    ? user.email
    : user.name;
}

function Confirm(props: {
  user: AuthUser;
  avatar: JSX.Element;
  request: DesktopSignInRequest;
  leave: (url: string) => void;
  onOtherAccount: () => Promise<void>;
}) {
  const context = useAuthContext();
  const [busy, setBusy] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const account = () => accountLabel(props.user);

  const confirm = async () => {
    if (busy()) return;
    const { request, leave, user } = props;
    setBusy(true);
    setFailed(false);
    const code = await context.authorizeDesktopSignIn({
      challenge: request.challenge,
      userId: user.id,
    });
    setBusy(false);
    if (code === undefined) {
      setFailed(true);
      return;
    }
    leave(desktopCallbackUrl(request, code));
  };

  return (
    <Card title={t('desktopSignIn.title')} body={t('desktopSignIn.body')}>
      <FormError message={failed() ? t('desktopSignIn.failed') : undefined} />
      <AuthButton
        disabled={busy()}
        onClick={() => fireAndForget(confirm(), 'desktop-sign-in')}
        class="relative pl-6 pr-14"
      >
        {/* Centers a short label beside the picture; a long one takes its room. */}
        <span aria-hidden="true" class="w-5 shrink-[99]" />
        <span class="min-w-0 truncate">
          <Show when={account()} fallback={t('desktopSignIn.continue')}>
            {(name) => t('desktopSignIn.continueAs', { account: name() })}
          </Show>
        </span>
        <span aria-hidden="true" class="absolute right-2">
          {props.avatar}
        </span>
      </AuthButton>
      <AuthButton
        variant="ghost"
        disabled={busy()}
        onClick={() => fireAndForget(props.onOtherAccount(), 'desktop-sign-in')}
        class="text-sm"
      >
        {t('desktopSignIn.otherAccount')}
      </AuthButton>
      <p class="text-center font-['Inter',sans-serif] text-[13px] font-light not-italic leading-relaxed text-ink-muted">
        {t('desktopSignIn.hint')}
      </p>
    </Card>
  );
}

function Card(props: { title: string; body: string; children?: JSX.Element }) {
  return (
    <OnboardingShell forceLapis>
      <div class="mx-auto flex w-full max-w-sm flex-col items-center text-center">
        <div
          aria-hidden="true"
          class="size-20 overflow-hidden rounded-[22px] bg-surface shadow-[0_8px_24px_-12px_rgba(35,43,53,0.22)]"
        >
          <RoxMark material="clear" cover class="size-full" />
        </div>
        <h1 class="mt-8 font-['Inter',sans-serif] text-[26px] font-light not-italic leading-[1.2] tracking-[-0.02em] text-ink">
          {props.title}
        </h1>
        <p class="mt-4 font-['Inter',sans-serif] text-sm font-light not-italic leading-relaxed text-ink-muted">
          {props.body}
        </p>
        <div class="mt-9 flex w-full flex-col gap-3">{props.children}</div>
      </div>
    </OnboardingShell>
  );
}
