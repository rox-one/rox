import { relativeAge } from '@app/features/agents-view/core/format-age';
import { homeWidgetColors } from '@app/features/theme/signals/themeSignals';
import { t } from '@app/lib/i18n';
import CheckIcon from '@icon/system/regular/check-square.svg';
import HardDrivesIcon from '@icon/system/regular/hard-drives.svg';
import RobotIcon from '@icon/system/regular/robot.svg';
import { Button, cn } from '@ui';
import { For, type JSX, Show } from 'solid-js';
import { HomeHint } from '../HomeHint';
import { formatCheckedAt } from '../HomeWidgetFrame';
import { HOME_WIDGET_META_MAP } from '../home-widget-catalog';

/** A computer with ROXD the viewer's agents can run on. */
export type RoxdMachine = {
  id: string;
  name: string;
  place: 'cloud' | 'own' | 'team';
  connected: boolean;
  lastConnectedAt?: string;
};

export type HomeIndicator = {
  /** Missing until it is known; `failed` then tells loading from failure. */
  value?: string;
  failed?: boolean;
  /** The part of the whole that is taken, from 0 to 1. */
  share?: number;
  /** Adds to what the indicator means, such as why the value is incomplete. */
  note?: string;
  checkedAt?: Date;
};

export type StatusWidgetProps = {
  roxd: {
    /** Missing until the list has loaded. */
    machines?: readonly RoxdMachine[];
    failed: boolean;
    delayMs?: number;
    checkedAt?: Date;
  };
  agents: HomeIndicator;
  tasks: HomeIndicator;
  disk: HomeIndicator;
  onOpenRoxd: () => void;
};

const PLACE_LABEL = {
  cloud: 'home.roxdPlaceCloud',
  own: 'home.roxdPlaceOwn',
  team: 'home.roxdPlaceTeam',
} as const;

function StatusDot(props: { on: boolean; pulse?: boolean }) {
  return (
    <span
      aria-hidden="true"
      class={cn(
        'size-2 shrink-0 rounded-full',
        props.on ? 'bg-success' : 'border border-ink-extra-muted',
        props.on &&
          props.pulse &&
          'motion-safe:animate-pulse mercury:animate-none'
      )}
    />
  );
}

function RoxdMachineRow(props: { machine: RoxdMachine }) {
  const lastSeen = () => {
    const at = props.machine.lastConnectedAt;
    return at
      ? t('home.roxdLastSeen', { time: relativeAge(Date.parse(at)) })
      : t('home.roxdNeverSeen');
  };
  return (
    <li class="flex items-start gap-2">
      <span class="flex h-lh items-center">
        <StatusDot on={props.machine.connected} />
      </span>
      <span class="min-w-0">
        <span class="block font-medium">{props.machine.name}</span>
        <span class="block text-ink-muted">
          {t(PLACE_LABEL[props.machine.place])}
          {'. '}
          {props.machine.connected ? t('home.roxdOnline') : lastSeen()}
        </span>
      </span>
    </li>
  );
}

const NEARLY_FULL = 0.9;

const INDICATOR_CLASS =
  'flex min-h-11 w-full min-w-0 items-center gap-2.5 px-2.5 py-1.5 text-left hover:bg-hover mercury:hover:bg-transparent mercury:not-touch:min-h-7 mercury:not-touch:gap-2 mercury:not-touch:py-0.5';

/** How full something is, for a theme whose strip has room beside the value. */
function ShareMeter(props: { share: number }) {
  return (
    <span
      aria-hidden="true"
      class="hidden h-1 w-14 shrink-0 self-center overflow-hidden rounded-full bg-hover mercury:block"
    >
      <span
        class={cn(
          'block h-full min-w-0.5 rounded-full',
          props.share > NEARLY_FULL ? 'bg-failure' : 'bg-ink-muted'
        )}
        style={{ width: `${Math.min(props.share, 1) * 100}%` }}
      />
    </span>
  );
}

function IndicatorText(props: {
  title: string;
  value: string;
  /** What went wrong, said beside the value and not only in the hint. */
  problem?: string;
  share?: number;
}) {
  return (
    <span class="min-w-0 mercury:@3xl/status:flex mercury:@3xl/status:flex-wrap mercury:@3xl/status:items-baseline mercury:@3xl/status:gap-x-1.5">
      <span class="block text-xs text-ink-muted">{props.title}</span>
      <span class="block text-sm font-medium tabular-nums text-ink wrap-break-word">
        {props.value}
      </span>
      <Show when={props.problem}>
        <span class="hidden text-xs text-ink-muted mercury:block">
          {props.problem}
        </span>
      </Show>
      <Show when={props.share !== undefined}>
        <ShareMeter share={props.share ?? 0} />
      </Show>
    </span>
  );
}

function RoxdIndicator(props: StatusWidgetProps) {
  const machines = () => props.roxd.machines ?? [];
  const connected = () => machines().some((machine) => machine.connected);
  const state = () => {
    if (!props.roxd.machines)
      return props.roxd.failed ? t('home.unknown') : t('home.loading');
    if (machines().length === 0) return t('home.roxdNone');
    return connected() ? t('home.roxdOnline') : t('home.roxdOffline');
  };
  /** When the last of the computers was there, once none of them is. */
  const lostSince = () => {
    if (machines().length === 0 || connected()) return undefined;
    const seen = machines()
      .map(({ lastConnectedAt }) => Date.parse(lastConnectedAt ?? ''))
      .filter((time) => !Number.isNaN(time));
    return seen.length > 0
      ? t('home.roxdLastSeen', { time: relativeAge(Math.max(...seen)) })
      : t('home.roxdNeverSeen');
  };
  const value = () =>
    connected() && props.roxd.delayMs !== undefined
      ? `${state()}, ${t('home.roxdDelay', { ms: props.roxd.delayMs })}`
      : state();

  return (
    <HomeHint
      label={`${t('home.roxdTitle')}: ${value()}. ${t('home.roxdHint')}`}
      class={INDICATOR_CLASS}
      content={
        <div class="flex flex-col gap-2">
          <Show
            when={machines().length > 0}
            fallback={
              <Show when={props.roxd.machines}>
                <p>{t('home.roxdNoneHelp')}</p>
              </Show>
            }
          >
            <ul class="flex flex-col gap-1.5">
              <For each={machines()}>
                {(machine) => <RoxdMachineRow machine={machine} />}
              </For>
            </ul>
          </Show>
          <p class="text-ink-muted">{t('home.roxdHint')}</p>
          <Show when={props.roxd.checkedAt}>
            {(at) => <p class="text-ink-muted">{formatCheckedAt(at())}</p>}
          </Show>
          <Button
            variant="secondary"
            size="xs"
            class="self-start"
            onClick={() => props.onOpenRoxd()}
          >
            {t('home.roxdSettings')}
          </Button>
        </div>
      }
    >
      <span class="flex size-4 shrink-0 items-center justify-center">
        <StatusDot on={connected()} pulse />
      </span>
      <IndicatorText
        title={t('home.roxdTitle')}
        value={value()}
        problem={lostSince()}
      />
    </HomeHint>
  );
}

function Indicator(props: {
  icon: JSX.Element;
  title: string;
  hint: string;
  indicator: HomeIndicator;
}) {
  const value = () =>
    props.indicator.value ??
    (props.indicator.failed ? t('home.unknown') : t('home.loading'));
  const hint = () =>
    props.indicator.note ? `${props.hint} ${props.indicator.note}` : props.hint;
  return (
    <HomeHint
      label={`${props.title}: ${value()}. ${hint()}`}
      class={INDICATOR_CLASS}
      content={
        <>
          <p>{hint()}</p>
          <Show when={props.indicator.checkedAt}>
            {(at) => (
              <p class="mt-1.5 text-ink-muted">{formatCheckedAt(at())}</p>
            )}
          </Show>
        </>
      }
    >
      {props.icon}
      <IndicatorText
        title={props.title}
        value={value()}
        share={props.indicator.share}
      />
    </HomeHint>
  );
}

/** The indicators at the top of Home, each explaining what it counts. */
export function StatusWidget(props: StatusWidgetProps) {
  const catalog = HOME_WIDGET_META_MAP['mac-status'];
  return (
    <section
      data-testid="mac-status-widget"
      aria-label={t('home.statusTitle')}
      data-plane="strip"
      data-widget-color={homeWidgetColors() ? catalog.color : undefined}
      class="@container/status h-full rounded-2xl border border-edge-muted bg-[var(--color-card,var(--color-surface))] p-1.5 shadow-card"
    >
      <div
        data-plane-body
        class="grid grid-cols-1 gap-1 mercury:@max-sm/status:grid-cols-2 @sm/status:grid-cols-2 @3xl/status:grid-cols-4"
      >
        <RoxdIndicator {...props} />
        <Indicator
          icon={<RobotIcon class="size-4 shrink-0 text-ink-muted" />}
          title={t('home.agentsTitle')}
          hint={t('home.agentsHint')}
          indicator={props.agents}
        />
        <Indicator
          icon={<CheckIcon class="size-4 shrink-0 text-ink-muted" />}
          title={t('home.tasksOpenTitle')}
          hint={t('home.tasksOpenHint')}
          indicator={props.tasks}
        />
        <Indicator
          icon={<HardDrivesIcon class="size-4 shrink-0 text-ink-muted" />}
          title={t('home.diskTitle')}
          hint={t('home.diskHint')}
          indicator={props.disk}
        />
      </div>
    </section>
  );
}
