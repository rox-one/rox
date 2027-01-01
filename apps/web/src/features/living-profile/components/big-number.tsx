import { type JSX, Show } from 'solid-js';

/** The one figure a screen is about, with what it counts. */
export function BigNumber(props: {
  value: number;
  suffix?: string;
  children: JSX.Element;
}) {
  return (
    <div class="flex max-w-xs flex-col gap-2">
      <p class="text-6xl font-light tracking-tight text-ink tabular-nums @2xl:text-7xl">
        {props.value}
        <Show when={props.suffix}>
          {(suffix) => (
            <span class="ml-2 text-2xl text-ink-muted @2xl:text-3xl">
              {suffix()}
            </span>
          )}
        </Show>
      </p>
      <p class="text-sm leading-5 text-ink-muted">{props.children}</p>
    </div>
  );
}
