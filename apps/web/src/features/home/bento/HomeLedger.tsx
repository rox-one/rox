import { t } from '@app/lib/i18n';
import { UnreadIndicator } from '@entity/components/UnreadIndicator';
import { cn, Skeleton } from '@ui';
import { unfoldRow } from '@ui/motion/effects';
import { For, onMount, Show } from 'solid-js';
import type { HomeListItem } from './types';

/**
 * A row with columns: a mark, the name with a weaker note, what waits there,
 * and when. The mark lies beside the button, so one that takes a press of its
 * own, such as a task's status, is never a button inside a button.
 */
export function HomeLedgerRow(props: { item: HomeListItem }) {
  let row!: HTMLLIElement;
  const parts = () => props.item.ledger;
  const lead = () => props.item.lead ?? parts()?.lead;
  onMount(() => {
    if (parts()?.arrived) unfoldRow(row);
  });
  return (
    <li ref={row} data-ledger-row class="relative">
      <Show when={lead()}>
        {(draw) => (
          <span
            class={cn(
              'absolute top-0 left-1 z-1 flex h-(--ledger-row-height,2rem) w-6 items-center justify-center text-ink-muted touch:h-11',
              !parts()?.leadActs && 'pointer-events-none'
            )}
          >
            {draw()()}
          </span>
        )}
      </Show>
      <button
        type="button"
        disabled={!props.item.onClick}
        onClick={() => props.item.onClick?.()}
        class={cn(
          'flex min-h-(--ledger-row-height,2rem) w-full items-center gap-2.5 rounded-lg py-1 pr-2 text-left outline-none enabled:hover:bg-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-edge-focus touch:min-h-11',
          lead() ? 'pl-8' : 'pl-2'
        )}
      >
        <span class="min-w-0 flex-1">
          <span class="flex min-w-0 items-baseline gap-2">
            <span
              class={cn(
                'truncate text-sm text-ink',
                parts()?.fresh && 'font-semibold',
                parts()?.note ? 'max-w-[45%] shrink-0' : 'min-w-0'
              )}
            >
              <Show when={parts()?.kind}>
                {(kind) => <span class="sr-only">{`${kind()}: `}</span>}
              </Show>
              {props.item.label}
            </span>
            <Show when={parts()?.note}>
              {(note) => (
                <span class="flex min-w-0 flex-1 gap-1 truncate text-xs text-ink-muted">
                  {note()()}
                </span>
              )}
            </Show>
          </span>
          <Show when={parts()?.below}>{(below) => below()()}</Show>
        </span>
        <Show when={parts()?.mark}>{(mark) => mark()()}</Show>
        <Show when={parts()?.fresh}>
          <UnreadIndicator active class="size-1.5" />
        </Show>
        <Show when={parts()?.state}>{(state) => state()()}</Show>
        <Show when={props.item.live && props.item.badge}>
          <span class="shrink-0 text-xs font-medium text-success-ink">
            {props.item.badge}
          </span>
        </Show>
        <Show when={props.item.detail}>
          <span
            class={cn(
              'min-w-12 shrink-0 text-right text-xs tabular-nums',
              parts()?.late
                ? 'text-failure mercury:text-failure-ink'
                : 'text-ink-muted'
            )}
          >
            {props.item.detail}
          </span>
        </Show>
      </button>
      <Show when={props.item.below}>{(draw) => draw()(props.item.id)}</Show>
    </li>
  );
}

const SKELETON_NAMES = ['w-3/5', 'w-4/5', 'w-1/2', 'w-2/3', 'w-3/5', 'w-2/5'];

/** The rows to come, each where its row will be. */
export function HomeLedgerSkeleton() {
  return (
    <Skeleton.Root label={t('home.loading')} class="flex flex-col">
      <For each={SKELETON_NAMES}>
        {(width) => (
          <div class="flex h-(--ledger-row-height,2rem) items-center gap-3 px-2 touch:h-11">
            <Skeleton.Box radius="full" class="size-4 shrink-0" />
            <Skeleton.Box class={cn('h-3', width)} />
          </div>
        )}
      </For>
    </Skeleton.Root>
  );
}
