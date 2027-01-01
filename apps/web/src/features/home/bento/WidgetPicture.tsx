import { cn } from '@ui';
import { For, type JSX } from 'solid-js';
import { match } from 'ts-pattern';
import type { HomeWidgetColor, HomeWidgetPicture } from './home-widget-catalog';

const TONE: Record<HomeWidgetColor, string> = {
  amber: 'bg-amber-bg text-amber-ink',
  blue: 'bg-blue-bg text-blue-ink',
  cyan: 'bg-cyan-bg text-cyan-ink',
  green: 'bg-green-bg text-green-ink',
  lime: 'bg-lime-bg text-lime-ink',
  orange: 'bg-orange-bg text-orange-ink',
  pink: 'bg-pink-bg text-pink-ink',
  purple: 'bg-purple-bg text-purple-ink',
  teal: 'bg-teal-bg text-teal-ink',
  violet: 'bg-violet-bg text-violet-ink',
  yellow: 'bg-yellow-bg text-yellow-ink',
};

/** A piece of the drawing; `strong` is what the eye should find first. */
function Ink(props: { class: string; strong?: boolean }) {
  return (
    <span
      class={cn(
        'block shrink-0 bg-current',
        props.strong ? 'opacity-80' : 'opacity-25',
        props.class
      )}
    />
  );
}

function Lines(props: { mark: string; strong?: boolean }) {
  return (
    <span class="flex flex-col gap-2.5">
      <For each={['w-3/5', 'w-2/5', 'w-1/2']}>
        {(width, index) => (
          <span class="flex items-center gap-2">
            <Ink
              class={cn('size-3.5', props.mark)}
              strong={props.strong && index() === 0}
            />
            <Ink class={cn('h-1.5 rounded-full', width)} />
          </span>
        )}
      </For>
    </span>
  );
}

function Plates(props: { heights: readonly string[] }) {
  return (
    <span class="grid grid-cols-4 items-start gap-2">
      <For each={props.heights}>
        {(height, index) => (
          <span class="flex flex-col gap-1.5">
            <Ink class="h-1.5 w-2/3 rounded-full" strong={index() === 0} />
            <Ink class={cn('w-full rounded-md', height)} />
          </span>
        )}
      </For>
    </span>
  );
}

const draw = (picture: HomeWidgetPicture): JSX.Element =>
  match(picture)
    .with('bars', () => (
      <span class="flex h-14 items-end gap-2">
        <For each={['h-2/5', 'h-3/5', 'h-1/2', 'h-4/5', 'h-3/5', 'h-full']}>
          {(height, index) => (
            <Ink
              class={cn('flex-1 rounded-t-sm', height)}
              strong={index() === 5}
            />
          )}
        </For>
      </span>
    ))
    .with('rows', () => <Lines mark="rounded-sm" strong />)
    .with('checks', () => <Lines mark="rounded-sm" strong />)
    .with('faces', () => <Lines mark="rounded-full" strong />)
    .with('composer', () => (
      <span class="flex h-12 items-end justify-between rounded-xl bg-panel p-2">
        <Ink class="h-1.5 w-1/2 self-start rounded-full" />
        <Ink class="size-4 rounded-full" strong />
      </span>
    ))
    .with('figures', () => (
      <span class="grid grid-cols-3 gap-3">
        <For each={[true, false, false]}>
          {(strong) => (
            <span class="flex flex-col gap-2">
              <Ink class="h-7 w-full rounded-md" strong={strong} />
              <Ink class="h-1.5 w-2/3 rounded-full" />
            </span>
          )}
        </For>
      </span>
    ))
    .with('quarters', () => (
      <span class="flex justify-center gap-1">
        <Ink class="size-11 rounded-br-full" strong />
        <Ink class="size-11 rounded-tr-full" />
        <Ink class="size-11 rounded-tr-full" strong />
        <Ink class="size-11 rounded-tr-full" />
      </span>
    ))
    .with('timeline', () => (
      <span class="flex flex-col gap-2">
        <Ink class="h-3 w-2/5 rounded-full" />
        <Ink class="ml-[30%] h-3 w-1/3 rounded-full" strong />
        <Ink class="ml-[55%] h-3 w-2/5 rounded-full" />
      </span>
    ))
    .with('stages', () => <Plates heights={['h-10', 'h-6', 'h-8', 'h-10']} />)
    .with('steps', () => <Plates heights={['h-9', 'h-9', 'h-9', 'h-9']} />)
    .with('keys', () => (
      <span class="flex justify-center gap-2">
        <Ink class="size-9 rounded-lg" strong />
        <Ink class="h-9 w-16 rounded-lg" />
        <Ink class="size-9 rounded-lg" />
      </span>
    ))
    .with('video', () => (
      <span class="flex justify-center">
        <span class="flex h-14 w-24 items-center justify-center rounded-lg bg-panel">
          <span class="ml-1 border-y-8 border-l-12 border-y-transparent border-l-current opacity-80" />
        </span>
      </span>
    ))
    .with('table', () => (
      <span class="grid grid-cols-3 gap-1.5">
        <For each={Array.from({ length: 9 }, (_, index) => index < 3)}>
          {(head) => <Ink class="h-3.5 rounded-sm" strong={head} />}
        </For>
      </span>
    ))
    .with('page', () => (
      <span class="flex gap-3">
        <Ink class="size-14 rounded-lg" strong />
        <span class="flex flex-1 flex-col justify-center gap-2">
          <Ink class="h-1.5 w-full rounded-full" />
          <Ink class="h-1.5 w-4/5 rounded-full" />
          <Ink class="h-1.5 w-1/2 rounded-full" />
        </span>
      </span>
    ))
    .exhaustive();

/** The shape of a widget in its color. It shows nobody's data. */
export function WidgetPicture(props: {
  picture: HomeWidgetPicture;
  color: HomeWidgetColor;
}) {
  return (
    <span
      aria-hidden="true"
      class={cn(
        'flex h-24 flex-col justify-center overflow-hidden rounded-xl px-4',
        TONE[props.color]
      )}
    >
      {draw(props.picture)}
    </span>
  );
}
