import { isApprover } from '@app/features/agent-permissions';
import { conversationState } from '@app/features/agents-view/core/conversation-state';
import {
  describeToolCall,
  owners,
  yours,
} from '@app/features/block-agent/state/tool-approval-wording';
import { t } from '@app/lib/i18n';
import { useEmail, useUserId } from '@core/context/user';
import { getDisplayName, tryRoxId } from '@core/user';
import type { EntityData } from '@entity';
import { queryReadyGate } from '@queries/gate';
import { cn } from '@ui';
import { type Accessor, createMemo, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { AskStatus, SessionAskPrompt } from './bento/widgets/SessionAskPrompt';
import { useHomeSurface } from './context/home-surface-context';
import { answerPhase } from './core/session-answer';
import type { AskedAction, SessionAsk } from './core/session-ask';
import { useHomeNavigation } from './home-navigation';
import { HOME_SESSIONS_INPUT } from './queries/home-widget-inputs';
import {
  type SessionReview,
  useAnswerSessionAsk,
  useSessionReviewQuery,
} from './queries/session-outcomes';
import { useHomeEntities } from './queries/use-home-lists';

/** Changes with the session, so its history is read again. */
export const sessionRevision = (entity: EntityData): string =>
  entity.type === 'agent_session'
    ? `${entity.updatedAt ? new Date(entity.updatedAt).getTime() : ''}:${entity.turnState ?? ''}`
    : '';

/** What the agent wants, and whose access it would spend. */
function askSentence(action: AskedAction, mine: boolean): string {
  return match(action)
    .with({ kind: 'command' }, () => t('homeWidgets.askCommand'))
    .with({ kind: 'read' }, () => t('homeWidgets.askRead'))
    .with({ kind: 'delete' }, () => t('homeWidgets.askDelete'))
    .with({ kind: 'tool' }, ({ name, server }) =>
      t('homeWidgets.askTool', {
        tool: server ? `${name} (${server})` : name,
      })
    )
    .with({ kind: 'held' }, ({ server, tool, requestedBy }) => {
      const wants = describeToolCall(server, tool, mine ? yours() : owners());
      if (!requestedBy) return t('agentSession.agentWants', { action: wants });
      const person = tryRoxId(requestedBy);
      return t('agentSession.askedAgent', {
        name: person ? getDisplayName(person) : t('agentSession.aBot'),
        action: wants,
      });
    })
    .exhaustive();
}

/**
 * The request a session waits on, if this person may answer it, and their
 * answer. A permission is for the session's owner: an agent can run with the
 * owner's access, and the session itself tells the other cases apart.
 */
export function createSessionAsk(source: {
  widget: string;
  sessionId: Accessor<string>;
  review: Accessor<SessionReview | undefined>;
}) {
  const surface = useHomeSurface();
  const userId = useUserId();
  const userEmail = useEmail();
  const answer = useAnswerSessionAsk();

  const mine = () => {
    const ownerId = source.review()?.ownerId;
    return ownerId !== undefined && ownerId === userId();
  };
  const ask = createMemo((): SessionAsk | undefined => {
    const review = source.review();
    const waiting = review?.outcome.ask;
    if (!waiting) return undefined;
    const allowed = match(waiting.target)
      .with({ kind: 'permission' }, () => mine() && review.canEdit)
      .with({ kind: 'tool_approval' }, ({ approver }) =>
        isApprover({
          approver,
          ownerId: review.ownerId,
          userId: userId(),
          userEmail: userEmail(),
        })
      )
      .exhaustive();
    return allowed ? waiting : undefined;
  });
  const phase = () => {
    const outcome = source.review()?.outcome;
    return answerPhase(
      {
        status: answer.status,
        result: answer.data,
        messageKey: answer.variables?.ask.key,
      },
      outcome && { kind: outcome.kind, messageKey: outcome.ask?.key }
    );
  };
  return {
    ask,
    phase,
    sentence: (of: SessionAsk) => askSentence(of.action, mine()),
    respond: (allow: boolean) => {
      const waiting = ask();
      if (!waiting || answer.isPending) return;
      if (allow) surface.count(source.widget, 'approve');
      answer.mutate({ sessionId: source.sessionId(), ask: waiting, allow });
    },
  };
}

/** The request of one session in a list, under its row. */
export function SessionAskRow(props: {
  id: string;
  /** The widget that lists it, for the count of what is used. */
  widget: string;
  /** Inside a card that opens the session itself, in line with its text. */
  inCard?: boolean;
}) {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const list = useHomeEntities(
    () => HOME_SESSIONS_INPUT,
    () => (entity) => entity.type === 'agent_session'
  );
  const session = createMemo(() =>
    list.entities().find(({ id }) => id === props.id)
  );
  const review = useSessionReviewQuery(
    () => props.id,
    () => {
      const entity = session();
      return entity ? sessionRevision(entity) : '';
    }
  );
  const asking = createSessionAsk({
    widget: props.widget,
    sessionId: () => props.id,
    review: () =>
      !review.isError && queryReadyGate(review) ? review.data : undefined,
  });
  const open = () => {
    const entity = session();
    surface.count(props.widget, 'open_item');
    if (entity) navigation.openEntity(entity);
    else navigation.openContent({ type: 'agent', id: props.id });
  };
  return (
    <div
      class={cn(
        'empty:hidden',
        props.inCard ? 'px-3 pb-3' : 'px-2 pb-2 mercury:pl-8'
      )}
    >
      <Show
        when={asking.ask()}
        fallback={
          <Show when={asking.phase() !== 'idle'}>
            <AskStatus phase={asking.phase()} />
          </Show>
        }
      >
        {(ask) => (
          <SessionAskPrompt
            name={session()?.name || t('home.untitled')}
            sentence={asking.sentence(ask())}
            text={ask().text}
            phase={asking.phase()}
            onAnswer={asking.respond}
            onOpen={props.inCard ? undefined : open}
          />
        )}
      </Show>
    </div>
  );
}

const drawAsk = (id: string) => (
  <SessionAskRow id={id} widget="recent-sessions" />
);

/** What a waiting session asks, for the row that lists it. */
export const askBelow = (entity: EntityData) =>
  entity.type === 'agent_session' &&
  conversationState(entity.status, entity.turnState) === 'waiting'
    ? drawAsk
    : undefined;
