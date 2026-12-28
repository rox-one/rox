import { cn } from '@ui';
import {
  createEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { MachinesRequestBadge } from '../components/machines-request-badge';
import { hubTabIndexForKey, type SettingsHubSubTab } from './hub-config';

type SettingsHubTabsProps = {
  tabs: readonly SettingsHubSubTab[];
  active: string;
  onSelect: (subTabId: string) => void;
  class?: string;
  compact?: boolean;
  /** How many settings a section holds, in quiet figures after its name. */
  counts?: Partial<Record<string, number>>;
};

/**
 * Horizontal tab strip for Variant C settings hubs. Left, Right, Home and End
 * select a tab and move focus with it; the shown tab is kept in view.
 */
export function SettingsHubTabs(props: SettingsHubTabsProps) {
  let strip: HTMLDivElement | undefined;
  const [mark, setMark] = createSignal<{ left: number; width: number }>();
  // The mark only slides after a click: arrow keys move faster than it would.
  const [slides, setSlides] = createSignal(false);

  const tabButton = (index: number) =>
    strip?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index];

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const nextIndex = hubTabIndexForKey(event.key, index, props.tabs.length);
    if (nextIndex === undefined) return;
    event.preventDefault();
    const next = props.tabs[nextIndex];
    if (!next) return;
    setSlides(false);
    props.onSelect(next.id);
    tabButton(nextIndex)?.focus();
  };

  const activeIndex = () =>
    props.tabs.findIndex((tab) => tab.id === props.active);
  const placeMark = () => {
    const button = tabButton(activeIndex());
    setMark(button && { left: button.offsetLeft, width: button.offsetWidth });
  };

  createEffect(
    on(activeIndex, (index) => {
      placeMark();
      tabButton(index)?.scrollIntoView?.({
        block: 'nearest',
        inline: 'nearest',
      });
    })
  );

  onMount(() => {
    if (!strip || typeof ResizeObserver === 'undefined') return;
    // Labels change width with the language, the font and their counters.
    const sizes = new ResizeObserver(placeMark);
    for (const button of strip.querySelectorAll('[role="tab"]')) {
      sizes.observe(button);
    }
    onCleanup(() => sizes.disconnect());
  });

  return (
    <div
      ref={strip}
      role="tablist"
      class={cn(
        'relative flex items-center gap-1 overflow-x-auto border-b border-edge-muted px-9 @max-[480px]/settings-page:px-4 touch:px-4',
        props.compact && 'px-3 pt-0.5',
        props.class
      )}
    >
      <For each={props.tabs}>
        {(tab, index) => {
          const isActive = () => props.active === tab.id;
          return (
            <button
              type="button"
              role="tab"
              aria-selected={isActive()}
              tabIndex={isActive() ? 0 : -1}
              data-hub-tab={tab.id}
              onClick={() => {
                setSlides(true);
                props.onSelect(tab.id);
              }}
              onKeyDown={(e) => handleKeyDown(e, index())}
              class={cn(
                'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-2 text-[13px] outline-none touch:min-h-11 touch:text-sm transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset',
                isActive()
                  ? 'text-ink'
                  : 'text-ink-muted hover:bg-hover hover:text-ink'
              )}
            >
              <span>{tab.label}</span>
              <Show when={props.counts?.[tab.id]}>
                {(count) => (
                  <span
                    aria-hidden="true"
                    class="text-[11px] text-ink-muted tabular-nums"
                  >
                    {count()}
                  </span>
                )}
              </Show>
              <Show when={tab.showBadge === 'machines'}>
                <MachinesRequestBadge />
              </Show>
            </button>
          );
        }}
      </For>
      <Show when={mark()}>
        {(place) => (
          <span
            aria-hidden="true"
            class={cn(
              'pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-accent',
              slides() &&
                'transition-[translate,width] duration-200 ease-[cubic-bezier(0.77,0,0.175,1)] motion-reduce:transition-none'
            )}
            style={{
              translate: `${place().left + 8}px 0`,
              width: `${Math.max(0, place().width - 16)}px`,
            }}
          />
        )}
      </Show>
    </div>
  );
}
