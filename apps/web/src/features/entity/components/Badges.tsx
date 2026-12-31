import { formatLocale, t } from '@app/lib/i18n';
import { formatTimeZoneAbbreviation } from '@core/util/date';
import ClockIcon from '@icon/system/regular/clock.svg';
import HashIcon from '@icon/system/regular/hash.svg';
import UserPlus from '@icon/system/regular/user-plus.svg';
import { cn, HoverCard } from '@ui';
import { differenceInCalendarDays } from 'date-fns/differenceInCalendarDays';
import { isThisYear } from 'date-fns/isThisYear';
import { isToday } from 'date-fns/isToday';
import { isTomorrow } from 'date-fns/isTomorrow';
import type { ParentProps } from 'solid-js';
import { OwnerLabel } from '../owner/owner-display';
import type { CallStatus } from '../types/entity';

function Badge(props: ParentProps<{ class?: string; title?: string }>) {
  return (
    <div
      class={cn(
        'font-mono font-medium select-none uppercase flex items-center p-0.5 gap-1 text-xxs rounded-full border',
        props.class
      )}
      title={props.title}
    >
      {props.children}
    </div>
  );
}

export function SharedBadge(props: { ownerId: string }) {
  return (
    <Badge class="text-ink-extra-muted border-edge-muted pr-2 max-w-48 min-w-0">
      <span class="flex min-w-0 normal-case font-sans">
        <OwnerLabel ownerId={props.ownerId} userAvatarOnly />
      </span>{' '}
      {t('smallPages.sharedBadge')}{' '}
    </Badge>
  );
}

export function SharedBadgeSmall(props: { ownerId: string }) {
  return (
    <HoverCard
      content={
        <div class="flex items-center gap-1.5 text-xs">
          <OwnerLabel
            ownerId={props.ownerId}
            suppressClick
            showTooltip={false}
          />
          <span>{t('smallPages.sharedWithYou')}</span>
        </div>
      }
    >
      <div class="text-ink-extra-muted/50 p-1">
        <UserPlus class="size-4" />
      </div>
    </HoverCard>
  );
}

export function CreatedByBadgeSmall(props: { ownerId: string }) {
  return (
    <HoverCard
      content={
        <div class="flex items-center gap-1.5 text-xs">
          <span>{t('itemLists.createdBy')}</span>
          <OwnerLabel
            ownerId={props.ownerId}
            suppressClick
            showTooltip={false}
          />
        </div>
      }
    >
      <div class="text-ink-extra-muted/50 p-1">
        <UserPlus class="size-4" />
      </div>
    </HoverCard>
  );
}

export function DraftBadge() {
  return (
    <Badge class="text-warning border-edge-muted px-2">
      {t('itemLists.draft')}
    </Badge>
  );
}

const clockTime = (time: Date) =>
  time.toLocaleTimeString(formatLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  });

const calendarDate = (time: Date, options: Intl.DateTimeFormatOptions) =>
  time.toLocaleDateString(formatLocale(), options);

function scheduledSendLabel(time: Date): string {
  const clock = clockTime(time);
  if (isToday(time)) return t('itemLists.sendsToday', { time: clock });
  if (isTomorrow(time)) return t('itemLists.sendsTomorrow', { time: clock });
  // Only an upcoming send reads as a weekday; an overdue one keeps its date.
  const daysAway = differenceInCalendarDays(time, new Date());
  if (daysAway > 0 && daysAway < 7)
    return `${calendarDate(time, { weekday: 'short' })}, ${clock}`;
  if (isThisYear(time))
    return `${calendarDate(time, { month: 'short', day: 'numeric' })}, ${clock}`;
  return calendarDate(time, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** When a scheduled row sends; list layouts show it in the timestamp slot. */
export function ScheduledBadge(props: { sendTime: string }) {
  const sendTime = () => new Date(props.sendTime);
  const overdue = () => sendTime().getTime() <= Date.now();
  return (
    <Badge
      class={cn(
        'ml-auto w-fit shrink-0 px-2',
        overdue()
          ? 'text-failure border-failure/20'
          : 'text-accent border-accent/20'
      )}
      title={[
        overdue() ? t('itemLists.overdueSend') : t('itemLists.scheduledSend'),
        t('itemLists.dateAtTime', {
          date: calendarDate(sendTime(), {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }),
          time: clockTime(sendTime()),
        }),
        formatTimeZoneAbbreviation(sendTime()),
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <ClockIcon class="size-3" />
      <span class="whitespace-nowrap">{scheduledSendLabel(sendTime())}</span>
    </Badge>
  );
}

function _ImportantBadge() {
  return (
    <Badge class="text-accent bg-accent/10 px-2 border-accent/10">
      important
    </Badge>
  );
}

type CallStatusBadgeConfig = {
  class: string;
  label: string;
};

function getCallStatusBadgeConfig(status: CallStatus): CallStatusBadgeConfig {
  switch (status) {
    case 'ATTENDED':
      return {
        class: 'text-ink-extra-muted border-transparent bg-ink/5 px-2',
        label: t('callsView.badgeAttended'),
      };
    case 'MISSED':
      return {
        class: 'text-warning border-transparent bg-warning/10 px-2',
        label: t('callsView.badgeMissed'),
      };
    case 'UNATTENDED':
      return {
        class: 'text-ink-extra-muted/70 border-transparent bg-ink/5 px-2',
        label: t('callsView.badgeUnattended'),
      };
  }
}

export function CallStatusBadge(props: { status: CallStatus }) {
  const config = () => getCallStatusBadgeConfig(props.status);

  return <Badge class={config().class}>{config().label}</Badge>;
}

export function CallChannelNameBadge(props: { channelName: string }) {
  return (
    <Badge
      class="ph-no-capture max-w-32 min-w-0 shrink-0 normal-case font-sans text-ink-extra-muted border-transparent bg-ink/5 px-2"
      title={props.channelName}
    >
      <HashIcon class="size-3 shrink-0" />
      <span class="truncate">{props.channelName}</span>
    </Badge>
  );
}

export function CallDurationBadge(props: { duration: string }) {
  return (
    <Badge class="normal-case text-ink-extra-muted border-transparent bg-ink/5 px-2">
      {props.duration}
    </Badge>
  );
}

export function AttendanceBadge(props: { attended: boolean }) {
  return (
    <CallStatusBadge status={props.attended ? 'ATTENDED' : 'UNATTENDED'} />
  );
}
