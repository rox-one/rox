import { t } from '@app/lib/i18n';
import ArrowRight from '@icon/system/regular/arrow-right.svg';
import { Show } from 'solid-js';
import { match } from 'ts-pattern';
import type { BrowserSignInPhase } from '../core/desktop-sign-in';
import { AuthButton, FormError } from './form-fields';

/** Opens the browser to sign in there, and says what the app is waiting for. */
export function BrowserSignInButton(props: {
  phase: BrowserSignInPhase;
  onStart: () => void;
}) {
  const waiting = () => props.phase === 'waiting';
  const error = () =>
    match(props.phase)
      .with('timed-out', () => t('signIn.browserTimedOut'))
      .with('failed', () => t('signIn.browserFailed'))
      .with('unavailable', 'ready', 'waiting', () => undefined)
      .exhaustive();
  return (
    <>
      <div role="status">
        <Show when={waiting()}>
          <p class="px-2 pb-2 text-center font-['Inter',sans-serif] text-[13px] font-light not-italic leading-relaxed text-ink-muted">
            {t('signIn.browserWaiting')}
          </p>
        </Show>
      </div>
      <FormError message={error()} />
      <AuthButton
        autofocus
        variant={waiting() ? 'secondary' : 'primary'}
        onClick={props.onStart}
      >
        <span>
          {waiting()
            ? t('signIn.openBrowserAgain')
            : t('signIn.continueBrowser')}
        </span>
        <Show when={!waiting()}>
          <ArrowRight class="size-5 shrink-0" aria-hidden="true" />
        </Show>
      </AuthButton>
    </>
  );
}
