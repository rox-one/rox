import { isClaimActive } from '@app/features/routines/core/claim';
import { getErrorMessage } from '@app/features/routines/core/routine-draft';
import { describeTriggers } from '@app/features/routines/core/routine-triggers';
import { draftFromSchedule } from '@app/features/routines/queries/routine-draft';
import { useRoutineQuery } from '@app/features/routines/queries/routines';
import { runRefusalMessage } from '@app/features/routines/queries/run-refusal';
import {
  useRunScheduleNowMutation,
  useSetScheduleEnabledMutation,
} from '@app/features/routines/queries/schedules';
import { getCronTrigger } from '@app/features/routines/queries/triggers';
import { t } from '@app/lib/i18n';
import { EntityIcon } from '@core/component/EntityIcon';
import { useItemPreviewData } from '@core/component/ItemPreview';
import { toast } from '@core/component/Toast/Toast';
import { describeCron, isCronRepresentable, parseCron } from '@core/util/cron';
import { routineStatus } from '@entity/types/entity';
import Play from '@icon/system/regular/play.svg';
import { queryReadyGate } from '@queries/gate';
import type { ScheduledAction } from '@service-scheduled-action/generated/schemas';
import {
  Badge,
  type BadgeVariant,
  Button,
  cn,
  Item,
  Card as UiCard,
} from '@ui';
import { Match, Show, Switch } from 'solid-js';
import { dayAndTime } from '../core/event-time';
import { Card, CardBody, CardFooter, type CardPlacement } from './kit/card';
import { SkeletonSingle } from './kit/parts';
import { ReferenceCard } from './reference-card';

/** Where a routine stands: waiting for its next run, paused, or running. */
export type RoutineState = 'active' | 'paused' | 'running' | 'idle';

const STATES: Record<RoutineState, { label: string; badge: BadgeVariant }> = {
  active: {
    get label() {
      return t('agentCards.stateActive');
    },
    badge: 'success',
  },
  paused: {
    get label() {
      return t('agentCards.statePaused');
    },
    badge: 'secondary',
  },
  running: {
    get label() {
      return t('agentCards.stateRunning');
    },
    badge: 'accent',
  },
  idle: {
    get label() {
      return t('agentCards.stateIdle');
    },
    badge: 'secondary',
  },
};

/**
 * A routine as a card, from values already worked out: what it is called,
 * whether it is running, when it runs and runs next, and the controls to
 * pause it, run it now or open it.
 */
export function RoutineCardView(props: {
  name: string;
  state: RoutineState;
  /** `Mondays at 8:00 AM`, `When an email arrives`. */
  schedule?: string;
  /** `Tomorrow at 8 AM`. */
  nextRun?: string;
  onOpen?: (event: MouseEvent) => void;
  /** Pause a routine that runs, or resume a paused one. */
  onToggle?: () => void;
  onRunNow?: () => void;
  /** A change the card asked for is on its way. */
  busy?: boolean;
  placement?: CardPlacement;
}) {
  const state = () => STATES[props.state];
  return (
    <Card width="compact" placement={props.placement} data-agent-card="routine">
      <UiCard.Header>
        <Item class="gap-3 border-0 p-0">
          <Item.Media class="self-center">
            <EntityIcon targetType="routine" size="sm" />
          </Item.Media>
          <Item.Content class="gap-0">
            <UiCard.Title class="truncate">{props.name}</UiCard.Title>
            <UiCard.Description>{t('agentCards.routine')}</UiCard.Description>
          </Item.Content>
          <Item.Actions>
            <Badge variant={state().badge} size="xs">
              <span
                class={cn(
                  'size-1.5 rounded-full bg-current',
                  props.state === 'running' && 'animate-pulse'
                )}
                aria-hidden="true"
              />
              {state().label}
            </Badge>
          </Item.Actions>
        </Item>
      </UiCard.Header>
      <CardBody>
        <dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1 text-xs leading-5">
          <dt class="text-ink-subtle">{t('agentCards.schedule')}</dt>
          <dd class="truncate text-ink">
            {props.schedule ?? t('agentCards.scheduleCustom')}
          </dd>
          <dt class="text-ink-subtle">{t('agentCards.nextRun')}</dt>
          <dd class="truncate text-ink">
            <Switch fallback={props.nextRun ?? t('agentCards.nextRunNone')}>
              <Match when={props.state === 'paused'}>
                <span class="text-ink-muted">
                  {t('agentCards.nextRunPaused')}
                </span>
              </Match>
              <Match when={props.state === 'running'}>
                <span class="text-ink-muted">{t('agentCards.runningNow')}</span>
              </Match>
            </Switch>
          </dd>
        </dl>
      </CardBody>
      <CardFooter small line>
        <Show when={props.onToggle}>
          {(toggle) => (
            <Button
              size="sm"
              variant="ghost"
              disabled={props.busy}
              onClick={() => toggle()()}
            >
              {props.state === 'paused'
                ? t('agentCards.resume')
                : t('agentCards.pause')}
            </Button>
          )}
        </Show>
        <UiCard.Actions class="ml-auto">
          <Show when={props.onOpen}>
            {(open) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={(event: MouseEvent) => open()(event)}
              >
                {t('agentCards.open')}
              </Button>
            )}
          </Show>
          <Show when={props.onRunNow}>
            {(run) => (
              <Button
                size="sm"
                variant="secondary"
                disabled={props.busy || props.state === 'running'}
                onClick={() => run()()}
              >
                <Play class="size-4" />
                {t('agentCards.runNow')}
              </Button>
            )}
          </Show>
        </UiCard.Actions>
      </CardFooter>
    </Card>
  );
}

/** A routine's schedule in words: `Mondays at 8:00 AM`, `When an email arrives`. */
export function routineSchedule(schedule: ScheduledAction): string | undefined {
  const cron = getCronTrigger(schedule);
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (cron && isCronRepresentable(cron.schedule)) {
    const words = describeCron(
      parseCron(cron.schedule),
      cron.timezone === local ? undefined : cron.timezone
    );
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  const triggers = draftFromSchedule(schedule)?.triggers;
  return triggers?.length ? describeTriggers(triggers) : undefined;
}

/** Where a routine stands, from its stored state. */
export function routineState(schedule: ScheduledAction): RoutineState {
  const status = routineStatus({
    enabled: schedule.enabled,
    isRunning: isClaimActive(schedule.claimed),
    nextRunAt: schedule.next_run_at,
  });
  if (status.kind === 'running') return 'running';
  if (status.kind === 'paused') return 'paused';
  if (status.kind === 'scheduled') return 'active';
  return 'idle';
}

/**
 * A routine, live: its state, schedule and next run, and the controls to
 * pause it, run it now or open it. A viewer who cannot read the routine sees
 * a plain card for it instead.
 */
export function RoutineCard(props: { id: string; placement?: CardPlacement }) {
  const query = useRoutineQuery(() => props.id);
  const preview = useItemPreviewData(() => ({
    id: props.id,
    type: 'routine',
  }));
  const routine = () => (queryReadyGate(query) ? query.data : undefined);
  const toggle = useSetScheduleEnabledMutation({
    onError: (error) =>
      toast.alert(t('agentCards.routineUpdateFailed'), {
        subtext: getErrorMessage(error),
      }),
  });
  const run = useRunScheduleNowMutation({
    onSuccess: () => toast.success(t('agentCards.routineStarted')),
    onError: (error) =>
      toast.alert(t('agentCards.routineRunFailed'), {
        subtext: runRefusalMessage(error) ?? getErrorMessage(error),
      }),
  });

  return (
    <Switch>
      <Match when={routine()}>
        {(schedule) => (
          <RoutineCardView
            name={schedule().name || t('agentCards.routine')}
            state={routineState(schedule())}
            schedule={routineSchedule(schedule())}
            nextRun={
              schedule().next_run_at
                ? dayAndTime(new Date(schedule().next_run_at as string))
                : undefined
            }
            onOpen={(event) =>
              preview.onPreviewClick(
                'routine',
                props.id,
                undefined,
                undefined,
                event.shiftKey
              )
            }
            onToggle={() =>
              toggle.mutate({
                scheduleId: props.id,
                enabled: !schedule().enabled,
              })
            }
            onRunNow={() => run.mutate({ scheduleId: props.id })}
            busy={toggle.isPending || run.isPending}
            placement={props.placement}
          />
        )}
      </Match>
      <Match when={query.isError}>
        <ReferenceCard type="routine" id={props.id} />
      </Match>
      <Match when={true}>
        <Card width="compact" height={72} placement={props.placement}>
          <SkeletonSingle />
        </Card>
      </Match>
    </Switch>
  );
}
