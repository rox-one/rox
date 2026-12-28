import { RoxLiveMark } from '@core/component/RoxLiveMark';
import type { JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';

/** The shared brand treatment for empty conversation greetings. */
export function ComposerGreeting(props: {
  as?: 'h1' | 'h2';
  /** Kept so callers can still ask for the quieter treatment. */
  wireframe?: boolean;
  children: JSX.Element;
}) {
  return (
    <Dynamic
      component={props.as ?? 'h2'}
      data-composer-greeting
      class="m-0 flex items-center justify-center gap-3 font-[Roboto_Slab_Variable] text-[28px] font-[315] light-mode:font-[390] leading-[1.2] tracking-[-0.025em] text-ink light-mode:text-ink/80"
    >
      <span
        class="flex size-10 shrink-0 [&>svg]:size-full"
        aria-hidden="true"
        style={{ opacity: props.wireframe ? 0.72 : 1 }}
      >
        <RoxLiveMark />
      </span>
      <span class="min-w-0 text-balance">{props.children}</span>
    </Dynamic>
  );
}
