import { OnboardingShell } from '@app/features/onboarding/components/onboarding-shell';
import { t } from '@app/lib/i18n';
import { RoxMark } from '@core/component/RoxMark';
import { displayName } from '@core/constant/brand';
import { For, type JSX, onCleanup, onMount, Show } from 'solid-js';
import { animateKineticEntry } from '../motion/kinetic-entry';

/** The centered sign-in card: forced light Lapis, Inter Light 300, Kinetic Type entrance. */
export function LoginCard(props: {
  /** The header yields to the on-screen keyboard on phones. */
  compact: boolean;
  /** The agent signup page names what it creates. */
  agentSignup?: boolean;
  children: JSX.Element;
}) {
  let eyeRef: HTMLDivElement | undefined;
  let titleRef: HTMLHeadingElement | undefined;
  let taglineRef: HTMLParagraphElement | undefined;
  let contentRef: HTMLDivElement | undefined;

  onMount(() => {
    if (props.compact) return;
    const stop = animateKineticEntry({
      eye: eyeRef,
      titleContainer: titleRef,
      titleWords: titleRef?.querySelectorAll<HTMLElement>('.kinetic-word'),
      taglineLines: taglineRef?.querySelectorAll<HTMLElement>(
        '.kinetic-tagline-line'
      ),
      primaryButton:
        contentRef?.querySelector<HTMLElement>(
          'button[type="button"], button[type="submit"]'
        ) ?? undefined,
    });
    onCleanup(stop);
  });

  const headingWords = () =>
    (props.agentSignup
      ? t('signIn.agentTitle')
      : t('signIn.welcome', { name: displayName })
    ).split(' ');

  return (
    <OnboardingShell forceLapis>
      <div class="mx-auto flex w-full max-w-sm flex-col items-center text-center">
        <Show when={!props.compact}>
          <div
            ref={eyeRef}
            aria-hidden="true"
            class="size-20 drop-shadow-[0_5px_10px_rgba(74,125,160,0.12)]"
          >
            <RoxMark material="clear" cover state="intro" class="size-full" />
          </div>
          <h1
            ref={titleRef}
            tabindex="-1"
            translate="no"
            class="mt-8 font-['Inter',sans-serif] text-[26px] font-light not-italic leading-[1.2] tracking-[-0.02em] text-ink outline-none sm:whitespace-nowrap sm:text-[30px]"
          >
            <For each={headingWords()}>
              {(word, index) => (
                <>
                  <Show when={index() > 0}> </Show>
                  <span class="inline-block overflow-hidden align-bottom">
                    <span class="kinetic-word inline-block">{word}</span>
                  </span>
                </>
              )}
            </For>
          </h1>
          <p
            ref={taglineRef}
            translate="no"
            class="mt-4 max-w-[410px] font-['Inter',sans-serif] text-[10.5px] font-light not-italic leading-[1.45] tracking-[-0.005em] text-ink-muted"
          >
            <Show
              when={!props.agentSignup}
              fallback={t('signIn.agentSubtitle')}
            >
              <span class="kinetic-tagline-line block">
                {t('signIn.tagline')}
              </span>{' '}
              <span class="kinetic-tagline-line block">
                {t('signIn.technology')}
              </span>
            </Show>
          </p>
          <Show when={props.agentSignup}>
            <p class="mt-2 font-[Inter_Variable] text-sm leading-6 text-ink-muted sm:text-[15px]">
              {t('signIn.agentPlan')}
            </p>
          </Show>
        </Show>
        <div
          ref={contentRef}
          class={props.compact ? 'w-full text-left' : 'mt-9 w-full text-left'}
        >
          {props.children}
        </div>
      </div>
    </OnboardingShell>
  );
}
