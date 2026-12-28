import { formatLocale, t } from '@app/lib/i18n';
import { useSessionActivity } from '@core/agent-session/session-activity';
import type { AgentSessionEntity } from '@entity/types/entity';
import WarningIcon from '@icon/system/regular/warning-circle.svg';
import { queryReadyGate } from '@queries/gate';
import { cn, DrawnCheck } from '@ui';
import { createMemo, Match, Show, Switch } from 'solid-js';
import type { SessionStanding } from '../core/session-standing';
import { useSessionStepsQuery } from '../queries/session-steps';

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function useSteps(session: () => AgentSessionEntity) {
  const query = useSessionStepsQuery(
    () => session().id,
    () => session().turnState ?? session().status,
    () => session().turnState === 'running'
  );
  return createMemo(() =>
    queryReadyGate(query) ? (query.data ?? undefined) : undefined
  );
}

/** A ring filled by the known share of the plan, dashed while it is unknown. */
function ProgressRing(props: { share?: number }) {
  return (
    <svg viewBox="0 0 16 16" class="size-4 -rotate-90" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r={RING_RADIUS}
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        opacity={props.share === undefined ? 0.75 : 0.25}
        stroke-dasharray={props.share === undefined ? '2.1 2.6' : undefined}
      />
      <Show when={props.share}>
        {(share) => (
          <circle
            cx="8"
            cy="8"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-dasharray={`${share() * RING_LENGTH} ${RING_LENGTH}`}
          />
        )}
      </Show>
    </svg>
  );
}

function RunningMark(props: { session: AgentSessionEntity }) {
  const steps = useSteps(() => props.session);
  const share = () => {
    const known = steps();
    return known ? known.done / known.total : undefined;
  };
  return <ProgressRing share={share()} />;
}

/** How a session stands, by shape first and color second. */
export function HomeSessionMark(props: {
  session: AgentSessionEntity;
  standing: SessionStanding;
  /** It finished while the list was on screen. */
  justFinished?: boolean;
}) {
  return (
    <Switch>
      <Match when={props.standing === 'finished'}>
        <DrawnCheck justDone={props.justFinished} class="text-success" />
      </Match>
      <Match when={props.standing === 'failed'}>
        <WarningIcon class="size-4 text-failure" aria-hidden="true" />
      </Match>
      <Match when={props.standing === 'waiting'}>
        <span
          class="flex size-4 items-center justify-center rounded-full border-[1.5px] border-alert-ink text-alert-ink"
          aria-hidden="true"
        >
          <span class="size-1.5 rounded-full bg-current" />
        </span>
      </Match>
      <Match when={props.standing === 'working'}>
        <RunningMark session={props.session} />
      </Match>
    </Switch>
  );
}

/** What a running session is doing now, and how much of its plan is done. */
export function HomeSessionStep(props: { session: AgentSessionEntity }) {
  const steps = useSteps(() => props.session);
  const activity = useSessionActivity(() => props.session.id);
  const text = () => activity() ?? steps()?.current ?? t('home.sessionWorking');
  // The step that is on screen first stands still.
  let isShown = false;
  const isNextStep = () => {
    const before = isShown;
    isShown = true;
    return before;
  };
  const amount = () => {
    const known = steps();
    if (!known) return undefined;
    const number = new Intl.NumberFormat(formatLocale());
    return t('home.countOf', {
      shown: number.format(known.done),
      total: number.format(known.total),
    });
  };
  return (
    <span class="flex items-baseline gap-2 text-xs text-ink-muted">
      <Show when={text()} keyed>
        {(shown) => (
          <span
            class={cn(
              'ph-no-capture min-w-0 truncate',
              isNextStep() && 'motion-safe:animate-agent-step-in'
            )}
          >
            {shown}
          </span>
        )}
      </Show>
      <Show when={amount()}>
        {(known) => <span class="shrink-0 tabular-nums">{known()}</span>}
      </Show>
    </span>
  );
}
