import { OnboardingToastStack } from '@app/features/auth/motion/onboarding-toast-stack';
import { useTitleBarOverPage } from '@components/app/title-bar-context';
import { hasOverlayTitleBar } from '@core/util/platform';
import ArrowDownIcon from '@icon/system/regular/arrow-down.svg';
import ArrowLeftIcon from '@icon/system/regular/arrow-left.svg';
import { cn } from '@ui/utils/classname';
import {
  children,
  createMemo,
  createUniqueId,
  For,
  type JSX,
  Show,
} from 'solid-js';
import './onboarding.css';

export type OnboardingShellProgress = {
  /** 0-based active step index within `steps`. */
  index: number;
  /** Total visible steps in the active flow. */
  total: number;
  /** Ordered visible step metadata for labels and assistive tech. */
  steps: ReadonlyArray<{ id: string; label: string }>;
};

export function OnboardingShell(props: {
  wide?: boolean;
  /** Force the Inter 300 auth typography & English chrome on top of the Lapis palette (R-09). */
  forceLapis?: boolean;
  onBack?: () => void;
  /** Optional dynamic step progress tracker shown in the top bar. */
  progress?: OnboardingShellProgress;
  children: JSX.Element;
  overlay?: JSX.Element;
  heroFooter?: JSX.Element;
  below?: JSX.Element;
  explainer?: JSX.Element;
  explainerLabel?: string;
}) {
  const detailsId = createUniqueId();
  const explainer = createMemo(() => props.explainer);
  const heroFooter = children(() => props.heroFooter);
  let details!: HTMLDivElement;
  const underTitleBar = hasOverlayTitleBar();
  useTitleBarOverPage();
  const activeProgressLabel = () => {
    const p = props.progress;
    return p ? p.steps[p.index]?.label : undefined;
  };
  return (
    <div
      data-theme-light="true"
      class={cn(
        'onboarding-flow relative size-full overflow-hidden bg-surface font-sans text-ink',
        props.forceLapis &&
          "onboarding-lapis-light font-['Inter',sans-serif] font-light not-italic"
      )}
    >
      <style>{
        /*css*/ `
        @keyframes obf-card-in {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        .onboarding-flow:not([data-landing]) .obf-card { animation: obf-card-in 520ms cubic-bezier(0.22, 1, 0.36, 1) both; }

        @keyframes ob-orbit-in { from { opacity: 0; transform: translate(-50%, -40%) scale(.8); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
        .ob-orbit-tile { animation: ob-orbit-in 900ms cubic-bezier(.22,1,.36,1) both; }
        @media (prefers-reduced-motion: reduce) {
          .onboarding-flow *, .onboarding-flow *::before, .onboarding-flow *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
        }
        /* Override browser autofill yellow with our surface/ink palette */
        .obf-input:-webkit-autofill,
        .obf-input:-webkit-autofill:hover,
        .obf-input:-webkit-autofill:focus,
        .obf-input:-webkit-autofill:active {
          -webkit-box-shadow: 0 0 0 1000px var(--color-surface) inset;
          -webkit-text-fill-color: var(--color-ink);
          caret-color: var(--color-ink);
          transition: background-color 5000s ease-in-out 0s;
        }
      `
      }</style>

      {/* On phones, long steps scroll under the back button, and in the macOS
        app under the window buttons; fade them out beneath those. Content
        starts below this band, so nothing is covered at rest. */}
      <div
        aria-hidden="true"
        class={cn(
          'pointer-events-none absolute inset-x-0 top-0 z-40 h-22 bg-linear-to-b from-surface from-60% to-transparent',
          underTitleBar
            ? 'sm:h-[calc(var(--title-bar-height)+1rem)]'
            : 'sm:hidden'
        )}
      />
      <header
        class={cn(
          'pointer-events-none absolute inset-x-0 z-50 flex min-h-12 items-center justify-center px-16 sm:min-h-[68px] sm:px-24',
          underTitleBar
            ? 'top-[calc(var(--title-bar-height)+0.25rem)]'
            : 'top-4 sm:top-5'
        )}
      >
        <Show when={props.onBack}>
          <button
            type="button"
            aria-label={
              props.forceLapis
                ? 'Back to previous step'
                : 'Вернуться на предыдущий шаг'
            }
            onClick={() => props.onBack?.()}
            class="pointer-events-auto absolute left-4 grid size-12 place-items-center rounded-full text-ink transition-colors hover:bg-ink/5 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:left-8 sm:size-[68px] motion-reduce:transition-none"
          >
            <ArrowLeftIcon class="size-6 sm:size-7" aria-hidden="true" />
          </button>
        </Show>
        <Show
          when={props.progress && props.progress.total > 1 && props.progress}
        >
          {(progress) => (
            <nav
              data-onboarding-progress
              aria-label={
                props.forceLapis ? 'Setup progress' : 'Прогресс настройки'
              }
              class="pointer-events-auto flex max-w-full flex-col items-center gap-1.5 rounded-full bg-surface/80 px-3 py-1.5 backdrop-blur-xs"
            >
              <ol class="flex items-center gap-1.5">
                <For each={progress().steps}>
                  {(step, idx) => {
                    const isCurrent = () => idx() === progress().index;
                    const isDone = () => idx() < progress().index;
                    return (
                      <li
                        aria-current={isCurrent() ? 'step' : undefined}
                        class="flex items-center"
                      >
                        <span
                          aria-hidden="true"
                          class={cn(
                            'ob-progress-segment block h-1 rounded-full',
                            isCurrent()
                              ? 'w-7 bg-ink sm:w-8'
                              : isDone()
                                ? 'w-4 bg-ink/45 sm:w-5'
                                : 'w-4 bg-edge sm:w-5'
                          )}
                        />
                        <span class="sr-only">
                          {step.label}
                          {isDone()
                            ? props.forceLapis
                              ? ' (completed)'
                              : ' — завершён'
                            : isCurrent()
                              ? props.forceLapis
                                ? ' (current step)'
                                : ' — текущий шаг'
                              : ''}
                        </span>
                      </li>
                    );
                  }}
                </For>
              </ol>
              <span
                aria-hidden="true"
                class="font-[Inter_Variable] text-[11px] font-normal leading-none tracking-[0.01em] text-ink-extra-muted tabular-nums"
              >
                {progress().index + 1} / {progress().total}
                <Show when={activeProgressLabel()}>
                  {(label) => (
                    <span class="hidden sm:inline"> · {label()}</span>
                  )}
                </Show>
              </span>
            </nav>
          )}
        </Show>
      </header>

      {/* Keep long connector catalogs and summaries inside the fixed frame. */}
      <div
        data-onboarding-scroll
        role="main"
        class="relative z-10 size-full overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <div
          data-onboarding-hero
          class={cn(
            'relative z-[3] flex min-h-full items-center justify-center px-5 sm:px-6',
            // Clear of the back button, which the title bar pushes down.
            underTitleBar
              ? 'pt-[calc(var(--title-bar-height)+4.75rem)]'
              : 'pt-24',
            explainer() ? 'pb-32' : heroFooter() ? 'pb-24' : 'pb-10'
          )}
        >
          <div
            class={cn(
              'w-full obf-card transition-[max-width] duration-300 md:[&:has(.ob-welcome)]:max-w-[720px]',
              props.wide ? 'sm:max-w-xl' : 'sm:max-w-lg'
            )}
          >
            {props.children}
          </div>
          {heroFooter()}
          <Show when={explainer()}>
            <button
              type="button"
              aria-controls={detailsId}
              class="absolute bottom-[30px] left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 rounded-lg px-4 py-1 text-xs leading-5 text-ink-extra-muted transition-colors hover:text-ink-muted focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-ink-muted"
              onClick={() => {
                details
                  .querySelector<HTMLElement>('h2')
                  ?.focus({ preventScroll: true });
                details.scrollIntoView({
                  block: 'start',
                  behavior: window.matchMedia(
                    '(prefers-reduced-motion: reduce)'
                  ).matches
                    ? 'instant'
                    : 'smooth',
                });
              }}
            >
              {props.explainerLabel ??
                (props.forceLapis ? 'Learn more' : 'Подробнее')}
              <ArrowDownIcon class="size-5" aria-hidden="true" />
            </button>
          </Show>
        </div>
        <Show when={explainer()}>
          <div ref={details} id={detailsId} data-onboarding-details>
            {explainer()}
          </div>
        </Show>
        {props.below}
      </div>
      {props.overlay}
      <OnboardingToastStack />
    </div>
  );
}
