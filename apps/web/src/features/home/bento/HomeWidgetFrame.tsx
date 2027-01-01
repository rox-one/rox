import {
  homeWidgetColors,
  isMercuryLive,
} from '@app/features/theme/signals/themeSignals';
import type { SectionTone } from '@app/features/theme/site/section-tone';
import { formatLocale, t } from '@app/lib/i18n';
import InfoIcon from '@icon/system/regular/info.svg';
import WarningIcon from '@icon/system/regular/warning-circle.svg';
import { Key } from '@solid-primitives/keyed';
import { Button, cn, Skeleton } from '@ui';
import { type Component, For, type JSX, Match, Show, Switch } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { HomeHint } from './HomeHint';
import { HomeLedgerRow, HomeLedgerSkeleton } from './HomeLedger';
import {
  HOME_WIDGET_META_MAP,
  type HomePlane,
  type HomeWidgetColor,
} from './home-widget-catalog';
import type { HomeListItem, HomeListState, HomeWidgetId } from './types';

export type HomeWidgetAction = { label: string; onClick: () => void };

const SKELETON_ROWS = ['w-3/5', 'w-4/5', 'w-1/2'];

export function formatCheckedAt(date: Date): string {
  return t('home.checkedAt', {
    time: new Intl.DateTimeFormat(formatLocale(), {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date),
  });
}

type WidgetCardProps = {
  /** Shown beside the title, such as how many of the rows are listed. */
  meta?: string;
  checkedAt?: Date;
  actions?: readonly HomeWidgetAction[];
  /** Icon controls after the links, such as the widget's own settings. */
  controls?: JSX.Element;
  children: JSX.Element;
};

/** The card of a widget, whoever made it. */
export function WidgetCard(
  props: WidgetCardProps & {
    id: string;
    title: string;
    /** What the button beside the title explains. */
    hint: string;
    icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
    plane: HomePlane;
    color: HomeWidgetColor;
    tone?: SectionTone;
  }
) {
  return (
    <section
      data-testid={`${props.id}-widget`}
      aria-label={props.title}
      data-plane={props.plane}
      data-section-tone={props.tone}
      data-widget-color={homeWidgetColors() ? props.color : undefined}
      class="flex h-full min-w-0 flex-col rounded-2xl border border-edge-muted bg-[var(--color-card,var(--color-surface))] p-(--card-padding) shadow-card"
    >
      <header
        data-plane-title
        class="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1"
      >
        <Dynamic
          component={props.icon}
          class="size-4 shrink-0 text-ink-muted"
          aria-hidden="true"
        />
        <h2 class="min-w-0 text-sm font-medium text-ink wrap-break-word">
          {props.title}
        </h2>
        <HomeHint
          label={`${t('home.about', { title: props.title })}. ${props.hint}`}
          class="relative flex size-6 shrink-0 items-center justify-center text-ink-extra-muted hover:bg-hover hover:text-ink mercury:touch:touch-reach"
          content={
            <>
              <p>{props.hint}</p>
              <Show when={props.checkedAt}>
                {(checkedAt) => (
                  <p class="mt-1.5 text-ink-muted">
                    {formatCheckedAt(checkedAt())}
                  </p>
                )}
              </Show>
            </>
          }
        >
          <InfoIcon class="size-3.5" aria-hidden="true" />
        </HomeHint>
        <Show when={props.meta}>
          <span class="text-xs tabular-nums text-ink-muted">{props.meta}</span>
        </Show>
        <div class="ml-auto flex shrink-0 items-center gap-1">
          <For each={props.actions}>
            {(action) => (
              <Button variant="ghost" size="xs" onClick={action.onClick}>
                {action.label}
              </Button>
            )}
          </For>
          {props.controls}
        </div>
      </header>
      <div data-plane-body class="flex min-h-0 flex-1 flex-col">
        {props.children}
      </div>
    </section>
  );
}

/** The card every widget of the app sits in: its name, explanation, links. */
export function HomeWidgetFrame(
  props: WidgetCardProps & {
    id: HomeWidgetId;
    /** Adds to the explanation, such as the order the rows are in. */
    note?: string;
  }
) {
  const catalog = () => HOME_WIDGET_META_MAP[props.id];
  return (
    <WidgetCard
      id={props.id}
      title={t(catalog().title)}
      hint={
        props.note ? `${t(catalog().hint)} ${props.note}` : t(catalog().hint)
      }
      icon={catalog().icon}
      plane={catalog().plane}
      color={catalog().color}
      tone={catalog().tone}
      meta={props.meta}
      checkedAt={props.checkedAt}
      actions={props.actions}
      controls={props.controls}
    >
      {props.children}
    </WidgetCard>
  );
}

function HomeListRow(props: { item: HomeListItem }) {
  return (
    <li>
      <button
        type="button"
        disabled={!props.item.onClick}
        onClick={() => props.item.onClick?.()}
        class="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1 text-left outline-none enabled:hover:bg-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-edge-focus touch:min-h-11"
      >
        <Show when={props.item.lead}>{(lead) => lead()()}</Show>
        <span class="line-clamp-2 min-w-0 flex-1 text-sm text-ink wrap-break-word">
          {props.item.label}
        </span>
        <Show when={props.item.badge}>
          <span
            class={cn(
              'shrink-0 rounded-md px-1.5 py-0.5 text-xs',
              props.item.live
                ? 'bg-success-bg text-success-ink'
                : 'bg-hover text-ink-muted'
            )}
          >
            {props.item.badge}
          </span>
        </Show>
        <Show when={props.item.detail}>
          <span class="shrink-0 text-xs tabular-nums text-ink-muted">
            {props.item.detail}
          </span>
        </Show>
      </button>
      <Show when={props.item.below}>{(draw) => draw()(props.item.id)}</Show>
    </li>
  );
}

export function HomeListError(props: { retry?: () => void }) {
  return (
    <div role="alert" class="flex flex-wrap items-center gap-2 px-2 py-2">
      <WarningIcon class="size-4 shrink-0 text-failure" aria-hidden="true" />
      <span class="text-sm text-ink">{t('home.loadFailed')}</span>
      <Show when={props.retry}>
        {(retry) => (
          <Button variant="secondary" size="xs" onClick={() => retry()()}>
            {t('home.retry')}
          </Button>
        )}
      </Show>
    </div>
  );
}

/** Why a widget lists nothing and what to do about it. */
export function HomeWidgetNotice(props: {
  text: string;
  action?: HomeWidgetAction;
}) {
  return (
    <div class="flex flex-1 flex-col items-start justify-center gap-2 px-2 py-2">
      <p class="text-sm text-ink-muted">{props.text}</p>
      <Show when={props.action}>
        {(action) => (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => action().onClick()}
          >
            {action().label}
          </Button>
        )}
      </Show>
    </div>
  );
}

/** A widget's rows, or why it has none and what to do about it. */
export function HomeWidgetList(props: {
  state: HomeListState;
  empty: string;
  emptyAction?: HomeWidgetAction;
}) {
  return (
    <Switch>
      <Match when={props.state.status === 'loading' && isMercuryLive()}>
        <HomeLedgerSkeleton />
      </Match>
      <Match when={props.state.status === 'loading'}>
        <Skeleton.Root
          label={t('home.loading')}
          class="flex flex-col gap-3 px-2 py-2"
        >
          <For each={SKELETON_ROWS}>
            {(width) => <Skeleton.Box class={`h-4 ${width}`} />}
          </For>
        </Skeleton.Root>
      </Match>
      <Match when={props.state.status === 'error'}>
        <HomeListError retry={props.state.retry} />
      </Match>
      <Match when={props.state.items.length === 0}>
        <HomeWidgetNotice text={props.empty} action={props.emptyAction} />
      </Match>
      <Match when={true}>
        <Show when={props.state.stale}>
          <p role="status" class="px-2 pb-1 text-xs text-ink-muted">
            {t('home.refreshFailed')}
          </p>
        </Show>
        <Show when={isMercuryLive()}>
          <p role="status" class="sr-only">
            {props.state.announcement}
          </p>
        </Show>
        <ul class="flex flex-col">
          <Key each={props.state.items} by="id">
            {(item) => (
              <Show
                when={isMercuryLive()}
                fallback={<HomeListRow item={item()} />}
              >
                <HomeLedgerRow item={item()} />
              </Show>
            )}
          </Key>
        </ul>
      </Match>
    </Switch>
  );
}
