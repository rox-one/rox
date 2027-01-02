import { Card } from '@ui';
import { cn } from '@ui/utils/classname';
import { type JSX, Show } from 'solid-js';

/** One titled card of a profile screen. */
export function Section(props: {
  title: string;
  text?: string;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <Card variant="raised" class={cn('gap-2 p-4 @2xl:p-5', props.class)}>
      <h2 class="text-sm font-semibold text-ink">{props.title}</h2>
      <Show when={props.text}>
        {(text) => <p class="text-[13px] leading-5 text-ink-muted">{text()}</p>}
      </Show>
      {props.children}
    </Card>
  );
}
