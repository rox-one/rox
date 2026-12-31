import { formatLocale, t } from '@app/lib/i18n';
import { EmphasizedText } from '@core/component/EmphasizedText';
import BellSlash from '@icon/system/regular/bell-slash.svg';
import BellZ from '@icon/system/regular/bell-z.svg';
import Check from '@icon/system/regular/check.svg';
import List from '@icon/system/regular/list.svg';
import type { ListNotifications as ListNotificationsTool } from '@service-cognition/generated/tools/types';
import { Show } from 'solid-js';
import { match } from 'ts-pattern';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';
import { entityTypeLabel } from './tool-labels';

type NotificationState = NonNullable<ListNotificationsTool['states']>[number];
type NotificationFilterType = NonNullable<
  ListNotificationsTool['includeTypes']
>[number];

const NOTIFICATION_TYPE_LABELS: Record<NotificationFilterType, string> = {
  get email() {
    return t('chatTools.typesEmail');
  },
  get message() {
    return t('chatTools.typesMessage');
  },
  get channel() {
    return t('chatTools.typesChannel');
  },
  get document() {
    return t('chatTools.typesDocument');
  },
  get project() {
    return t('chatTools.typesFolder');
  },
  get chat() {
    return t('chatTools.typesChat');
  },
  get call() {
    return t('chatTools.typesCall');
  },
  get task() {
    return t('chatTools.typesTask');
  },
  github: 'GitHub',
  get reminder() {
    return t('chatTools.typesReminder');
  },
  get calendar() {
    return t('chatTools.typesCalendar');
  },
  get agent() {
    return t('chatTools.typesAgent');
  },
};

const formatList = (items: string[], type: 'conjunction' | 'disjunction') =>
  new Intl.ListFormat(formatLocale(), { type }).format(items);

const stateLabel = (state: NotificationState) =>
  match(state)
    .with('unseen', () => t('chatTools.stateUnseen'))
    .with('seen', () => t('chatTools.stateSeen'))
    .with('done', () => t('chatTools.stateDone'))
    .exhaustive((unknown) => String(unknown));

const formatNotificationFilters = (filters: ListNotificationsTool) => {
  const states = filters.states ?? ['unseen', 'seen'];
  const parts = [
    states.length
      ? t('chatTools.filteredByStates', {
          states: formatList(states.map(stateLabel), 'disjunction'),
        })
      : t('chatTools.allStates'),
  ];

  if (filters.includeTypes?.length) {
    parts.push(
      t('chatTools.filteredTypes', {
        types: formatList(
          filters.includeTypes.map((type) => NOTIFICATION_TYPE_LABELS[type]),
          'conjunction'
        ),
      })
    );
  }

  if (filters.entities?.length) {
    parts.push(
      t('chatTools.filteredEntities', { count: filters.entities.length })
    );
  }

  return parts.join(' ');
};

const listNotificationsHandler = createToolRenderer({
  name: 'ListNotifications',
  render: (ctx) => {
    const count = () => ctx.response?.data.notifications.length ?? 0;
    const statusText = () => {
      if (!ctx.response) return undefined;
      if (count() === 0) return t('chatTools.noNotificationsRead');
      return t('chatTools.notificationsRead', { count: count() });
    };

    return (
      <BaseTool
        align="start"
        icon={List}
        renderContext={ctx.renderContext}
        type="call"
      >
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex min-w-0 items-center justify-between gap-3 overflow-hidden">
            <span class="min-w-0 truncate">
              {t('chatTools.readNotifications')}
            </span>
            <Show when={statusText()}>
              {(text) => (
                <span class="shrink-0 whitespace-nowrap text-xs text-ink-extra-muted">
                  {text()}
                </span>
              )}
            </Show>
          </div>
          <div class="min-w-0 truncate text-xs text-ink-placeholder">
            {formatNotificationFilters(ctx.tool.data)}
          </div>
        </div>
      </BaseTool>
    );
  },
});

const markNotificationsSeenHandler = createToolRenderer({
  name: 'MarkNotificationsSeen',
  render: (ctx) => (
    <BaseTool icon={Check} renderContext={ctx.renderContext} type="call">
      <EmphasizedText
        text={(em) =>
          t('chatTools.markSeen', {
            count: ctx.tool.data.notificationIds.length,
            shown: em(String(ctx.tool.data.notificationIds.length)),
          })
        }
      />
    </BaseTool>
  ),
});

const markNotificationsDoneHandler = createToolRenderer({
  name: 'MarkNotificationsDone',
  render: (ctx) => (
    <BaseTool icon={Check} renderContext={ctx.renderContext} type="call">
      <EmphasizedText
        text={(em) => {
          const count = ctx.tool.data.notificationIds.length;
          const shown = em(String(count));
          return ctx.tool.data.done
            ? t('chatTools.markDone', { count, shown })
            : t('chatTools.markNotDone', { count, shown });
        }}
      />
    </BaseTool>
  ),
});

const muteNotificationsHandler = createToolRenderer({
  name: 'MuteNotifications',
  render: (ctx) => {
    const label = () => {
      const done = !!ctx.response;
      switch (ctx.tool.data.action) {
        case 'mute':
          return done ? t('chatTools.muted') : t('chatTools.mute');
        case 'snooze':
          return done ? t('chatTools.snoozed') : t('chatTools.snooze');
        case 'unmute':
          return done ? t('chatTools.unmuted') : t('chatTools.unmute');
      }
    };
    const until = () => {
      const value = ctx.tool.data.snoozeUntil;
      return value ? new Date(value).toLocaleString(formatLocale()) : undefined;
    };

    return (
      <BaseTool
        icon={ctx.tool.data.action === 'snooze' ? BellZ : BellSlash}
        renderContext={ctx.renderContext}
        type="call"
      >
        <div class="min-w-0 flex-1">
          {t('chatTools.notificationsAbout', {
            action: label(),
            type: entityTypeLabel(ctx.tool.data.entityType),
          })}{' '}
          <Show when={until()}>
            {(time) => <> {t('chatTools.snoozedUntil', { time: time() })}</>}
          </Show>
        </div>
      </BaseTool>
    );
  },
});

export {
  listNotificationsHandler,
  markNotificationsDoneHandler,
  markNotificationsSeenHandler,
  muteNotificationsHandler,
};
