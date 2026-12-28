import ArrowRight from '@icon/system/regular/arrow-right.svg';
import { Show } from 'solid-js';
import { match } from 'ts-pattern';
import type { BrowserSignInPhase } from '../core/desktop-sign-in';
import { entryCopy } from './entry-copy';
import { AuthButton, FormError } from './form-fields';

/** Opens the browser to sign in there, and says what the app is waiting for. */
export function BrowserSignInButton(props: {
  phase: BrowserSignInPhase;
  onStart: () => void;
}) {
  const copy = () => entryCopy();
  const waiting = () => props.phase === 'waiting';
  const error = () =>
    match(props.phase)
      .with('timed-out', () => copy().browserTimedOut)
      .with('failed', () => copy().browserFailed)
      .with('unavailable', 'ready', 'waiting', () => undefined)
      .exhaustive();
  return (
    <>
      <div role="status">
        <Show when={waiting()}>
          <p class="px-2 pb-2 text-center font-['Inter',sans-serif] text-[13px] font-light not-italic leading-relaxed text-ink-muted">
            {copy().browserWaiting}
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
          {waiting() ? copy().openBrowserAgain : copy().continueBrowser}
        </span>
        <Show when={!waiting()}>
          <ArrowRight class="size-5 shrink-0" aria-hidden="true" />
        </Show>
      </AuthButton>
    </>
  );
}
