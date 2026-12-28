import { formatLocale, t } from '@app/lib/i18n';
import RobotIcon from '@icon/system/regular/robot.svg';
import { Button, cn } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createUniqueId, Index, Match, Switch } from 'solid-js';
import { match } from 'ts-pattern';
import {
  BOTS_NEAR_LIMIT_PERCENT,
  type BotsToday,
  formatMicros,
  formatReset,
} from '../core/bot-limit';
import { limitLevel, limitPercent, litSegments } from '../core/limit-meter';
import { createSettledNumber } from '../primitives/settled-number';

const SEGMENTS = 40;

/** The day's limit as a strip of segments that light up to what was spent. */
function SpendMeter(props: { today: BotsToday }) {
  const labelId = createUniqueId();
  const money = (micros: number) => formatMicros(micros, formatLocale());
  const percent = () =>
    limitPercent(props.today.spentMicros, props.today.limitMicros);
  const level = () => limitLevel(percent(), BOTS_NEAR_LIMIT_PERCENT);
  const settled = createSettledNumber(percent);
  const lit = () => litSegments(settled(), SEGMENTS);
  const when = () =>
    formatReset(props.today.resetsAt, props.today.timeZone, formatLocale());
  const spent = () =>
    t('botSpend.accountSpent', {
      spent: money(props.today.spentMicros),
      limit: money(props.today.limitMicros),
    });

  return (
    <div class="flex min-w-0 flex-col gap-4">
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div class="flex min-w-0 flex-col gap-0.5">
          <span id={labelId} class="text-sm text-ink-muted">
            {t('botSpend.accountSpentToday')}
          </span>
          <span class="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span class="text-3xl font-medium tracking-tight text-ink">
              {money(props.today.spentMicros)}
            </span>
            <span class="text-base text-ink-muted">
              {t('botSpend.accountOfLimit', {
                limit: money(props.today.limitMicros),
              })}
            </span>
          </span>
        </div>
        <span
          class={cn(
            'text-base font-medium tabular-nums',
            match(level())
              .with('calm', () => 'text-ink')
              .with('near', () => 'text-ink')
              .with('reached', () => 'text-failure')
              .exhaustive()
          )}
        >
          {t('botSpend.accountLeft', {
            amount: money(props.today.remainingMicros),
          })}
        </span>
      </div>

      <div
        role="meter"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent())}
        aria-valuetext={spent()}
        class="flex h-8 w-full items-stretch gap-0.5 @[460px]:gap-1"
      >
        <Index each={Array.from({ length: SEGMENTS })}>
          {(_, index) => (
            <span
              class={cn(
                'min-w-0 flex-1 rounded-full transition-colors duration-200 motion-reduce:transition-none',
                index >= lit()
                  ? 'bg-active'
                  : match(level())
                      .with('calm', () => 'bg-accent')
                      .with('near', () => 'bg-warning')
                      .with('reached', () => 'bg-failure')
                      .exhaustive()
              )}
            />
          )}
        </Index>
      </div>

      <p class="flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-ink-muted">
        <span>{t('botSpend.resets', { when: when() })}</span>
        <span>
          {match(level())
            .with('calm', () => t('botSpend.meterWarning'))
            .with('near', () => t('botSpend.accountNear'))
            .with('reached', () => t('botSpend.accountReached'))
            .exhaustive()}
        </span>
      </p>
    </div>
  );
}

/** What all of an account's bots spent today, what is left, and until when. */
export function BotsRow(props: {
  today?: BotsToday;
  failed: boolean;
  onRetry(): void;
}) {
  return (
    <div class="flex flex-col gap-4 px-4 py-4">
      <div class="flex items-center gap-3">
        <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-bg text-accent">
          <RobotIcon class="size-5" />
        </span>
        <div class="flex min-w-0 flex-col">
          <span class="text-base text-ink">{t('botSpend.accountRow')}</span>
          <span class="text-sm text-ink-muted">
            {t('botSpend.accountRowDescription')}
          </span>
        </div>
      </div>
      <Switch
        fallback={
          <Skeleton.Root label={t('botSpend.accountLoading')}>
            <Skeleton.Line size="title" width="1/3" />
            <Skeleton.Line size="title" />
            <Skeleton.Line size="sm" width="1/2" />
          </Skeleton.Root>
        }
      >
        <Match when={props.today}>
          {(today) => <SpendMeter today={today()} />}
        </Match>
        <Match when={props.failed}>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span role="alert" class="text-sm text-ink-muted">
              {t('botSpend.accountFailed')}
            </span>
            <Button size="sm" variant="ghost" onClick={() => props.onRetry()}>
              {t('common.retry')}
            </Button>
          </div>
        </Match>
      </Switch>
    </div>
  );
}
