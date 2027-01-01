import { compactAge } from '@app/features/agents-view/core/format-age';
import { formatLocale, t } from '@app/lib/i18n';
import { useSettingsState } from '@core/constant/SettingsState';
import { useUserId } from '@core/context/user';
import { getDisplayName, tryRoxId } from '@core/user';
import { fireAndForget } from '@core/util/fireAndForget';
import { useOpenDirectMessage } from '@core/util/open-direct-message';
import { queryReadyGate } from '@queries/gate';
import { useTeamPresenceQuery } from '@queries/team/activity';
import { useCurrentTeamQuery } from '@queries/team/teams';
import { createMemo } from 'solid-js';
import { HomeWidgetFrame, HomeWidgetList } from './bento/HomeWidgetFrame';
import type { HomeListState } from './bento/types';
import { HomeFace } from './components/HomeFace';
import { byPresence } from './core/team-online';
import { LIST_ROWS } from './primitives/list-rows';
import { createTeamRows } from './primitives/team-rows';

/** Who on the team is online. Agents aren't counted. */
export function TeamOnlineWidget() {
  const viewerId = useUserId();
  const { openSettings } = useSettingsState();
  const openDirectMessage = useOpenDirectMessage();
  const team = useCurrentTeamQuery();
  const teamId = () => (queryReadyGate(team) ? team.data?.team.id : undefined);
  const presence = useTeamPresenceQuery(teamId);
  const people = createMemo(() =>
    queryReadyGate(presence) ? byPresence(presence.data.members) : []
  );
  const withoutTeam = () => queryReadyGate(team) && !team.data;

  const rows = createTeamRows({
    people: () => people().slice(0, LIST_ROWS),
    viewerId,
    nameOf: (userId) => getDisplayName(tryRoxId(userId)),
    lastSeen: (at) =>
      compactAge(new Date(at).getTime(), Date.now(), formatLocale()),
    face: (person) => (
      <HomeFace userId={person.userId} online={person.online} />
    ),
    open: (userId) => fireAndForget(openDirectMessage(userId), 'home'),
  });
  const checkedAt = () =>
    queryReadyGate(presence) ? new Date(presence.data.checkedAt) : undefined;
  const status = (): HomeListState['status'] => {
    if (withoutTeam() || queryReadyGate(presence)) return 'ready';
    return team.isError || presence.isError ? 'error' : 'loading';
  };
  const openMembers = () =>
    openSettings(withoutTeam() ? 'Team' : 'Team Members');

  return (
    <HomeWidgetFrame
      id="team-online"
      meta={
        people().length > 0
          ? t('home.countOf', {
              shown: people().filter(({ online }) => online).length,
              total: people().length,
            })
          : undefined
      }
      checkedAt={checkedAt()}
      actions={
        withoutTeam()
          ? undefined
          : [{ label: t('home.teamOnlineAction'), onClick: openMembers }]
      }
    >
      <HomeWidgetList
        state={{
          status: status(),
          items: rows(),
          stale: presence.isError,
          retry: () => (team.isError ? team.refetch() : presence.refetch()),
        }}
        empty={t('home.teamOnlineEmpty')}
        emptyAction={{
          label: t('home.teamOnlineEmptyAction'),
          onClick: openMembers,
        }}
      />
    </HomeWidgetFrame>
  );
}
