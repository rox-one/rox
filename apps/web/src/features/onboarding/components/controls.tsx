import { t } from '@app/lib/i18n';
import ArrowRightIcon from '@icon/system/regular/arrow-right.svg';
import { CopyFeedback } from '@ui';
import { type JSX, onCleanup, onMount, Show } from 'solid-js';

export function FormInput(props: {
  id: string;
  type?: string;
  placeholder?: string;
  value: string;
  autoFocus?: boolean;
  autoComplete?: string;
  autoCorrect?: 'on' | 'off';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  spellCheck?: boolean;
  enterKeyHint?:
    | 'enter'
    | 'done'
    | 'go'
    | 'next'
    | 'previous'
    | 'search'
    | 'send';
  describedBy?: string;
  label?: string;
  invalid?: boolean;
  onInput: (value: string) => void;
}) {
  let inputEl: HTMLInputElement | undefined;
  onMount(() => {
    if (!props.autoFocus) return;
    // The Stepper's outin Transition mounts this JSX before attaching it to
    // the document, so poll until connected — cancelled on unmount, or a
    // node discarded before attaching would keep the rAF loop alive.
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    const focusWhenConnected = () => {
      if (cancelled || !inputEl) return;
      if (inputEl.isConnected) inputEl.focus({ preventScroll: true });
      else requestAnimationFrame(focusWhenConnected);
    };
    focusWhenConnected();
  });
  return (
    <input
      ref={(el) => (inputEl = el)}
      id={props.id}
      name={props.id}
      aria-label={props.label}
      aria-invalid={props.invalid ? 'true' : undefined}
      aria-describedby={props.describedBy}
      type={props.type ?? 'text'}
      placeholder={props.placeholder}
      value={props.value}
      autocomplete={props.autoComplete ?? props.id}
      autocorrect={props.autoCorrect}
      autocapitalize={props.autoCapitalize}
      spellcheck={props.spellCheck}
      enterkeyhint={props.enterKeyHint}
      onInput={(e) => props.onInput(e.currentTarget.value)}
      class="obf-input min-h-12 w-full rounded-2xl border border-edge bg-input px-4 py-3 text-sm text-ink placeholder:text-ink-placeholder transition-[border-color,box-shadow,background-color] duration-150 hover:border-ink/25 focus:border-ink/50 focus:ring-2 focus:ring-ink/10 focus:outline-none motion-reduce:transition-none"
    />
  );
}

export function SkipButton(props: {
  label?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class="self-center rounded-full border border-edge-muted bg-surface px-4 py-2 text-xs font-normal text-ink-muted transition-colors duration-150 hover:border-edge hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink disabled:opacity-40 motion-reduce:transition-none"
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.label ?? t('onboardingSteps.skip')}
    </button>
  );
}

export function ContinueButton(props: {
  label?: string;
  disabled?: boolean;
  onClick: () => void;
  /** A secondary action beside Continue; both stack full width on phones. */
  secondary?: JSX.Element;
}) {
  return (
    <div class="mt-6 flex shrink-0 justify-center pb-3">
      <div
        class={
          props.secondary
            ? 'flex w-full flex-col-reverse items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center sm:justify-center'
            : 'flex justify-center'
        }
      >
        {props.secondary}
        <button
          type="button"
          aria-label={props.label ?? t('onboardingSteps.next')}
          disabled={props.disabled}
          onClick={props.onClick}
          class="flex min-h-14 min-w-44 max-w-full items-center justify-center gap-4 rounded-full bg-ink px-7 py-3.5 text-base font-medium text-surface transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink disabled:opacity-40 disabled:active:scale-100 motion-reduce:transition-none"
        >
          <span>{props.label ?? t('onboardingSteps.next')}</span>
          <ArrowRightIcon class="size-5 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** An outlined action that sits beside Continue (see its `secondary` slot). */
export function SecondaryButton(props: {
  label: string;
  icon?: JSX.Element;
  /** For a copy action: the icon turns into a check while true. */
  copied?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      class="flex min-h-14 items-center justify-center gap-2.5 rounded-full border border-edge bg-surface px-7 py-3.5 text-base font-medium text-ink transition-[background-color,border-color,transform] duration-150 hover:border-ink/25 hover:bg-ink/5 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink disabled:opacity-40 disabled:active:scale-100 motion-reduce:transition-none"
    >
      <Show when={props.copied !== undefined} fallback={props.icon}>
        <CopyFeedback copied={props.copied ?? false}>{props.icon}</CopyFeedback>
      </Show>
      <span>{props.label}</span>
    </button>
  );
}
