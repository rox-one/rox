import { t } from '@app/lib/i18n';
import { StaticMarkdown } from '@core/component/LexicalMarkdown/component/core/StaticMarkdown';
import { singleLineMarkdownTheme } from '@core/component/LexicalMarkdown/theme';
import {
  type EntityData,
  EntityRowIcon,
  getTaskDueDate,
  isTaskEntity,
} from '@entity';
import { DisplayName } from '@entity/components/DisplayName';
import { TaskPropertyControl } from '@entity/extractors-property/task-property-control';
import type {
  ChannelEntity,
  TaskEntityWithProperties,
} from '@entity/types/entity';
import { getTaskPriorityOptionId } from '@entity/utils/task-properties';
import PriorityHighIcon from '@icon/wide-priority-high.svg';
import PriorityLowIcon from '@icon/wide-priority-low.svg';
import PriorityMediumIcon from '@icon/wide-priority-medium.svg';
import PriorityUrgentIcon from '@icon/wide-priority-urgent.svg';
import { PROPERTY_OPTION_IDS } from '@property/identifiers';
import type { Component, JSX } from 'solid-js';
import { Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { match, P } from 'ts-pattern';
import type { HomeLedgerParts } from './bento/types';
import {
  HomeSessionMark,
  HomeSessionStep,
} from './components/HomeSessionProgress';
import { sessionStanding } from './core/session-standing';

const PRIORITIES: Record<
  string,
  { icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>; label: () => string }
> = {
  [PROPERTY_OPTION_IDS.PRIORITY.URGENT]: {
    icon: PriorityUrgentIcon,
    label: () => t('home.priorityUrgent'),
  },
  [PROPERTY_OPTION_IDS.PRIORITY.HIGH]: {
    icon: PriorityHighIcon,
    label: () => t('home.priorityHigh'),
  },
  [PROPERTY_OPTION_IDS.PRIORITY.MEDIUM]: {
    icon: PriorityMediumIcon,
    label: () => t('home.priorityMedium'),
  },
  [PROPERTY_OPTION_IDS.PRIORITY.LOW]: {
    icon: PriorityLowIcon,
    label: () => t('home.priorityLow'),
  },
};

const EntityMark = (props: { entity: EntityData }) => (
  <span
    class={
      props.entity.type === 'channel' &&
      props.entity.channelType === 'direct_message'
        ? 'size-5 overflow-hidden rounded-full'
        : 'size-4'
    }
    aria-hidden="true"
  >
    <EntityRowIcon
      entity={props.entity}
      class="text-current mercury:[.rounded-full_&]:text-surface"
      suppressClick
    />
  </span>
);

function TaskPriority(props: { task: TaskEntityWithProperties }) {
  const priority = () => {
    const id = getTaskPriorityOptionId(props.task);
    return id ? PRIORITIES[id] : undefined;
  };
  return (
    <Show when={priority()}>
      {(known) => (
        <span role="img" aria-label={known().label()} class="size-4 shrink-0">
          <Dynamic
            component={known().icon}
            class="size-full text-ink-extra-muted"
          />
        </span>
      )}
    </Show>
  );
}

function SessionState(props: { standing: 'waiting' | 'failed' }) {
  return (
    <span
      class={
        props.standing === 'failed'
          ? 'shrink-0 text-xs font-medium text-failure mercury:text-failure-ink'
          : 'shrink-0 text-xs font-medium text-alert-ink'
      }
    >
      {props.standing === 'failed'
        ? t('home.sessionFailed')
        : t('home.sessionWaiting')}
    </span>
  );
}

/** The last message of a chat, after its sender where more people write. */
function LastMessage(props: { channel: ChannelEntity }) {
  return (
    <Show when={props.channel.latestMessage}>
      {(message) => (
        <>
          <Show when={props.channel.channelType !== 'direct_message'}>
            <span class="ph-no-capture shrink-0">
              <DisplayName id={message().senderId} format="firstName" />:
            </span>
          </Show>
          <span class="ph-no-capture min-w-0 truncate">
            <Show
              when={message().content?.trim()}
              fallback={t('home.chatFiles')}
            >
              <StaticMarkdown
                inert
                theme={singleLineMarkdownTheme}
                markdown={message().content}
                singleLine
              />
            </Show>
          </span>
        </>
      )}
    </Show>
  );
}

const startOfToday = () => new Date().setHours(0, 0, 0, 0);

/** The columns of one entity's row in a Home list. */
export function homeLedgerParts(
  entity: EntityData,
  justFinished = false
): HomeLedgerParts {
  const lead = () => <EntityMark entity={entity} />;
  if (isTaskEntity(entity)) {
    const task = entity as TaskEntityWithProperties;
    const due = getTaskDueDate(task);
    return {
      lead: () => <TaskPropertyControl entity={task} property="status" />,
      leadActs: true,
      mark: () => <TaskPriority task={task} />,
      late: Boolean(due && new Date(due).getTime() < startOfToday()),
    };
  }
  return match(entity)
    .with({ type: 'channel' }, (channel) => ({
      lead,
      note: channel.latestMessage
        ? () => <LastMessage channel={channel} />
        : undefined,
      fresh: channel.unreadNotifications?.some(
        ({ state }) => state === 'unseen'
      ),
    }))
    .with({ type: 'email' }, (letter) => ({
      lead,
      note:
        letter.senderName || letter.senderEmail
          ? () => (
              <span class="ph-no-capture truncate">
                {letter.senderName || letter.senderEmail}
              </span>
            )
          : undefined,
      fresh: !letter.isRead,
    }))
    .with({ type: 'agent_session' }, (session) => {
      const standing = sessionStanding(session) ?? 'finished';
      return {
        lead: () => (
          <HomeSessionMark
            session={session}
            standing={standing}
            justFinished={justFinished}
          />
        ),
        state:
          standing === 'waiting' || standing === 'failed'
            ? () => <SessionState standing={standing} />
            : undefined,
        below:
          standing === 'working'
            ? () => <HomeSessionStep session={session} />
            : undefined,
      };
    })
    .with(P._, () => ({ lead }))
    .exhaustive();
}
