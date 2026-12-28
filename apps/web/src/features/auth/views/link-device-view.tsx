import { createDeviceApproval } from '@app/features/device-sign-in/primitives/device-approval';
import { ThisDeviceCode } from '@app/features/device-sign-in/components/this-device-code';
import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal, type JSX, Match, onMount, Show, Switch } from 'solid-js';
import { AuthButton, FormError } from '../components/form-fields';
import { SignInCard } from '../components/sign-in-card';
import { useAuthContext } from '../context/auth-context';

type Page =
  | { t: 'checking' }
  | { t: 'question'; account: string }
  | { t: 'gone' }
  /** The code may still be good: the service did not answer. */
  | { t: 'unreachable' }
  | { t: 'joined' };

/**
 * The page a QR code opens on a new device: it names the account, asks the
 * signed-in device, and signs in once the person confirms there.
 */
export function LinkDeviceView(props: {
  /** The one-time code from the page's address. */
  code: string | undefined;
  pending: () => JSX.Element;
  onOpenApp: () => void;
}) {
  const context = useAuthContext();
  const { scanned } = context.deviceApproval;
  const [page, setPage] = createSignal<Page>({ t: 'checking' });
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();

  const approval = createDeviceApproval(async () => {
    // Shown before the session arrives, or the page would flash "already in".
    setPage({ t: 'joined' });
    await context.completeLogin();
  });

  const lookUp = async () => {
    if (!props.code) {
      setPage({ t: 'gone' });
      return;
    }
    setPage({ t: 'checking' });
    const owner = await scanned.linkOwner(props.code);
    if (owner.t === 'ok') setPage({ t: 'question', account: owner.value.name });
    else setPage({ t: owner.t === 'gone' ? 'gone' : 'unreachable' });
  };
  onMount(() => fireAndForget(lookUp(), 'link-device'));

  const join = async () => {
    if (busy() || !props.code) return;
    setBusy(true);
    setError();
    const claimed = await scanned.claim(props.code);
    setBusy(false);
    if (claimed.t === 'gone') setPage({ t: 'gone' });
    else if (claimed.t === 'failed') setError(t('deviceSignIn.joinFailed'));
    else {
      const { secret, matchCode } = claimed.value;
      approval.wait(matchCode, () => scanned.check(secret));
    }
  };

  const user = () => {
    const session = context.session();
    return session.t === 'signed-in' ? session.user : undefined;
  };
  const addPasskey = async () => {
    const email = user()?.email;
    if (busy() || !email) return;
    setBusy(true);
    setError();
    const added = await context.registerPasskey({ email });
    setBusy(false);
    if (added.t === 'failed') setError(added.message);
    else props.onOpenApp();
  };

  const question = () => {
    const current = page();
    return current.t === 'question' ? current : undefined;
  };
  const matchCode = () => {
    const state = approval.state();
    return state.t === 'waiting' ? state.matchCode : undefined;
  };
  const openApp = (variant: 'primary' | 'secondary') => (
    <AuthButton variant={variant} onClick={props.onOpenApp}>
      {t('deviceSignIn.joinedOpen')}
    </AuthButton>
  );

  return (
    <Switch fallback={props.pending()}>
      <Match when={page().t === 'joined'}>
        <SignInCard
          title={t('deviceSignIn.joinedTitle')}
          body={
            context.signInWithPasskey
              ? t('deviceSignIn.joinedBody')
              : t('deviceSignIn.joinedNoPasskeyBody')
          }
        >
          <FormError message={error()} />
          <Show when={context.signInWithPasskey}>
            <AuthButton
              disabled={busy() || !user()}
              onClick={() => fireAndForget(addPasskey(), 'link-device')}
            >
              {t('deviceSignIn.joinedAddPasskey')}
            </AuthButton>
          </Show>
          {openApp(context.signInWithPasskey ? 'secondary' : 'primary')}
        </SignInCard>
      </Match>
      <Match when={user()}>
        <SignInCard
          title={t('deviceSignIn.alreadyTitle')}
          body={t('deviceSignIn.alreadyBody')}
        >
          {openApp('primary')}
        </SignInCard>
      </Match>
      <Match when={matchCode()}>
        {(value) => (
          <SignInCard
            title={t('deviceSignIn.joinWaitTitle')}
            body={t('deviceSignIn.joinWaitBody')}
          >
            <ThisDeviceCode value={value()} />
          </SignInCard>
        )}
      </Match>
      <Match when={approval.state().t === 'declined'}>
        <SignInCard
          title={t('deviceSignIn.joinDeclinedTitle')}
          body={t('deviceSignIn.joinDeclinedBody')}
        />
      </Match>
      <Match when={page().t === 'gone' || approval.state().t === 'expired'}>
        <SignInCard
          title={t('deviceSignIn.joinGoneTitle')}
          body={t('deviceSignIn.joinGoneBody')}
        />
      </Match>
      <Match when={page().t === 'unreachable'}>
        <SignInCard
          title={t('deviceSignIn.joinTitle')}
          body={t('deviceSignIn.joinFailed')}
        >
          <AuthButton onClick={() => fireAndForget(lookUp(), 'link-device')}>
            {t('deviceSignIn.joinRetry')}
          </AuthButton>
        </SignInCard>
      </Match>
      <Match when={context.session().t !== 'loading' && question()}>
        {(asked) => (
          <SignInCard
            title={t('deviceSignIn.joinTitle')}
            body={t('deviceSignIn.joinBody', { account: asked().account })}
          >
            <FormError message={error()} />
            <AuthButton
              disabled={busy()}
              onClick={() => fireAndForget(join(), 'link-device')}
            >
              {t('deviceSignIn.joinAction')}
            </AuthButton>
          </SignInCard>
        )}
      </Match>
    </Switch>
  );
}
