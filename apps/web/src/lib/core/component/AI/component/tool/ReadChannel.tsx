import { formatLocale, t } from '@app/lib/i18n';
import { EmphasizedText } from '@core/component/EmphasizedText';
import { useChannelName } from '@core/context/channels';
import EyeIcon from '@icon/system/regular/eye.svg';
import {
  addDays,
  isEqual,
  isSameDay,
  isSameYear,
  isToday,
  isValid,
  isYesterday,
  startOfDay,
  subMilliseconds,
} from 'date-fns';
import { match, P } from 'ts-pattern';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

function parseDate(value: string | null | undefined) {
  if (!value) return undefined;
  const date = new Date(value);
  return isValid(date) ? date : undefined;
}

function formatDay(date: Date) {
  if (isToday(date)) return t('chatTools.today');
  if (isYesterday(date)) return t('chatTools.yesterday');

  const now = new Date();
  return date.toLocaleDateString(formatLocale(), {
    month: 'short',
    day: 'numeric',
    year: isSameYear(date, now) ? undefined : 'numeric',
  });
}

function formatTime(date: Date) {
  return date.toLocaleTimeString(formatLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDateTime(date: Date) {
  return `${formatDay(date)}, ${formatTime(date)}`;
}

function formatTimeRange(
  fromValue: string | null | undefined,
  toValue: string | null | undefined
) {
  const from = parseDate(fromValue);
  const to = parseDate(toValue);

  if (from && to) {
    if (isEqual(from, startOfDay(from)) && isEqual(to, startOfDay(to))) {
      if (isEqual(to, addDays(from, 1))) return formatDay(from);

      const inclusiveEnd = subMilliseconds(to, 1);
      return `${formatDay(from)} → ${formatDay(inclusiveEnd)}`;
    }

    if (isSameDay(from, to)) {
      return `${formatDay(from)}, ${formatTime(from)}–${formatTime(to)}`;
    }

    return `${formatDateTime(from)} → ${formatDateTime(to)}`;
  }

  if (from) return t('chatTools.afterTime', { time: formatDateTime(from) });
  if (to) return t('chatTools.beforeTime', { time: formatDateTime(to) });
  return t('chatTools.timeRange');
}

function formatReadChannelWindow(args: {
  windowType: 'latest' | 'timeRange' | 'aroundMessage' | 'page' | 'messages';
  from?: string | null;
  to?: string | null;
  direction?: 'older' | 'newer' | null;
}) {
  return match(args)
    .with({ windowType: 'timeRange' }, ({ from, to }) =>
      t('chatTools.filteredByActivity', { range: formatTimeRange(from, to) })
    )
    .with(
      { windowType: 'page', direction: P.union('older', 'newer') },
      ({ direction }) =>
        direction === 'older'
          ? t('chatTools.pageOlder')
          : t('chatTools.pageNewer')
    )
    .with({ windowType: 'page' }, () => t('chatTools.page'))
    .with({ windowType: 'aroundMessage' }, () => t('chatTools.aroundMessage'))
    .with({ windowType: 'messages' }, () => t('chatTools.specificMessages'))
    .with({ windowType: 'latest' }, () => t('chatTools.latest'))
    .exhaustive(() => t('chatTools.latest'));
}

export const readChannelMessagesHandler = createToolRenderer({
  name: 'ReadChannelMessages',
  render: (ctx) => {
    const name = useChannelName(ctx.tool.data.channelId);
    const channelName = () => name() ?? t('chatTools.channel');
    const messageCount = () => ctx.response?.data.messages?.length ?? 0;
    const windowLabel = () =>
      formatReadChannelWindow({
        windowType:
          ctx.response?.data.window.windowType ?? ctx.tool.data.windowType,
        from: ctx.response?.data.window.from ?? ctx.tool.data.from,
        to: ctx.response?.data.window.to ?? ctx.tool.data.to,
        direction:
          ctx.response?.data.window.direction ?? ctx.tool.data.direction,
      });

    return (
      <BaseTool
        type="call"
        align="start"
        icon={EyeIcon}
        renderContext={ctx.renderContext}
      >
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex min-w-0 items-center justify-between gap-3 overflow-hidden">
            <span class="min-w-0 truncate">
              {t('chatTools.readMessages')}{' '}
              <span class="text-ink">{channelName()}</span>
            </span>
            {ctx.response && (
              <span class="shrink-0 whitespace-nowrap text-xs text-ink-extra-muted">
                {t('chatTools.messages', { count: messageCount() })}
              </span>
            )}
          </div>
          <div class="truncate text-xs text-ink-placeholder">
            {windowLabel()}
          </div>
        </div>
      </BaseTool>
    );
  },
});

export const readChannelMessageContextHandler = createToolRenderer({
  name: 'ReadChannelMessageContext',
  render: (ctx) => {
    const name = useChannelName(ctx.tool.data.channelId);
    const channelName = () => name() ?? t('chatTools.channel');

    return (
      <BaseTool type="call" icon={EyeIcon} renderContext={ctx.renderContext}>
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden">
          <span class="min-w-0 truncate">
            <EmphasizedText
              text={(em) =>
                t('chatTools.readMessageContext', {
                  channel: em(channelName()),
                })
              }
            />
          </span>
        </div>
      </BaseTool>
    );
  },
});

export const readChannelThreadHandler = createToolRenderer({
  name: 'ReadChannelThread',
  render: (ctx) => {
    const name = useChannelName(ctx.tool.data.channelId);
    const channelName = () => name() ?? t('chatTools.channel');
    const replyCount = () => ctx.response?.data.replies?.length ?? 0;

    return (
      <BaseTool type="call" icon={EyeIcon} renderContext={ctx.renderContext}>
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden">
          <span class="min-w-0 truncate">
            <EmphasizedText
              text={(em) =>
                t('chatTools.readChannelThread', { channel: em(channelName()) })
              }
            />
          </span>
          {ctx.response && (
            <span class="shrink-0 whitespace-nowrap text-xs text-ink-extra-muted">
              {t('chatTools.replies', { count: replyCount() })}
            </span>
          )}
        </div>
      </BaseTool>
    );
  },
});
