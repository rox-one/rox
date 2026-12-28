import { useCalendarPreferences } from '@app/features/calendar/utils/preferences';
import { useHasActiveChannelsCall } from '@app/features/channels-view/use-has-active-call';
import { Match, Suspense, Switch } from 'solid-js';
import type { useNavigationUnread } from '../use-navigation-unread';
import { ListNav, type ListNavProps } from './list-nav';
import type { SidebarNextNavItem } from './nav-items';
import { useNextMeetingBadge } from './queries/use-next-meeting-badge';

function ChannelsListNav(props: Omit<ListNavProps, 'activeCall'>) {
  const hasActiveCall = useHasActiveChannelsCall();
  return <ListNav {...props} activeCall={hasActiveCall()} />;
}

function CalendarListNav(props: Omit<ListNavProps, 'badge'>) {
  const badge = useNextMeetingBadge();
  return <ListNav {...props} badge={badge()?.label} />;
}

/** One section's button, with what its section adds: a live call, the next meeting. */
export function NavSection(props: {
  item: SidebarNextNavItem;
  unread: ReturnType<typeof useNavigationUnread>;
}) {
  const [calendarPreferences] = useCalendarPreferences();
  const Plain = () => (
    <ListNav
      item={props.item}
      unread={props.unread.has(props.item.id)}
      unreadCount={props.unread.count(props.item.id)}
    />
  );

  return (
    <Switch fallback={<Plain />}>
      <Match when={props.item.id === 'channels'}>
        <Suspense fallback={<Plain />}>
          <ChannelsListNav
            item={props.item}
            unread={props.unread.has(props.item.id)}
            unreadCount={props.unread.count(props.item.id)}
          />
        </Suspense>
      </Match>
      <Match
        when={
          props.item.id === 'calendar' &&
          calendarPreferences.showNextMeetingBadge
        }
      >
        <Suspense fallback={<Plain />}>
          <CalendarListNav item={props.item} />
        </Suspense>
      </Match>
    </Switch>
  );
}
