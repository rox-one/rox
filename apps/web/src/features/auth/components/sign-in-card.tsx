import { OnboardingShell } from '@app/features/onboarding/components/onboarding-shell';
import { RoxMark } from '@core/component/RoxMark';
import type { JSX } from 'solid-js';

/** One short question or answer on a page of its own, outside the app. */
export function SignInCard(props: {
  title: string;
  body: string;
  children?: JSX.Element;
}) {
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
