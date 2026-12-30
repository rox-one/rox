import { t } from '@app/lib/i18n';
import { usePending } from '@app/observability/flow';
import { useSettingsState } from '@core/constant/SettingsState';
import { getDisplayName, getShownEmail, tryRoxId } from '@core/user';
import { thrownResultErrorHasCode } from '@core/util/result';
import { openExternalUrl } from '@core/util/url';
import { useOwnConsumptionQuery } from '@queries/auth/consumption';
import { useTeamRecentConsumptionQuery } from '@queries/team/consumption';
import { useCurrentTeamQuery, useIsTeamOwner } from '@queries/team/teams';
import type { RecentWindow } from '@service-auth/generated/schemas/recentWindow';
import { createSignal, Show } from 'solid-js';
import { PUBLIC_STATS_ORIGIN } from '../usage/core/public-stats';
import type { MemberIdentity } from './components/team-consumption-section';
import {
  PublicStatsSection,
  type TokenUsageScope,
  TokenUsageSection,
  type TokenUsageState,
} from './components/token-usage-section';
import { SHARED_WINDOW } from './core/public-stats-row';
import { tokensOf } from './core/token-usage';
import { SettingsPage } from './primitives';
import { usePublicStatsRowQuery } from './queries/public-stats-row';
import { publicProfileUrl } from './rox-account/public-profile';

function identityOf(userId: string): MemberIdentity {
  const id = tryRoxId(userId);
  const name = getDisplayName(id);
  const email = getShownEmail(id);
  return email === name ? { name } : { name, email };
}

/** Tokens the person used, their team's for its owner, and the public row. */
export function TokenUsage() {
  const { openSettings } = useSettingsState();
  const [chosenScope, setScope] = createSignal<TokenUsageScope>('mine');
  const [window, setWindow] = createSignal<RecentWindow>(SHARED_WINDOW);
  const team = useCurrentTeamQuery();
  const isOwner = useIsTeamOwner();
  const teamId = () => (team.isPending ? undefined : team.data?.team.id);
  // Someone who left the team while the page was open is back to their own.
  const scope = () => (teamId() ? chosenScope() : 'mine');
  // The team's view needs only the shared window of the person's own usage.
  const own = useOwnConsumptionQuery(() =>
    scope() === 'mine' ? window() : SHARED_WINDOW
  );
  const ofTeam = useTeamRecentConsumptionQuery(
    () => (scope() === 'team' && isOwner() ? teamId() : undefined),
    window
  );
  const shared = useOwnConsumptionQuery(() => SHARED_WINDOW);
  const stats = usePublicStatsRowQuery();
  const query = () => (scope() === 'team' ? ofTeam : own);
  const onlyOwner = () => scope() === 'team' && !isOwner();
  usePending('settings.token_usage', () => !onlyOwner() && query().isPending);

  const state = (): TokenUsageState => {
    if (onlyOwner()) return { status: 'onlyOwner' };
    const current = query();
    if (current.isPending) return { status: 'loading' };
    // A failed refresh keeps the report that was read before it.
    if (current.data) return { status: 'ready', report: current.data };
    return thrownResultErrorHasCode(current.error, 'TOO_SLOW')
      ? { status: 'tooSlow' }
      : { status: 'error' };
  };
  const statsRow = () => {
    if (stats.isPending) return undefined;
    return stats.data ?? { state: 'unreachable' as const };
  };
  const ownTokens = () => {
    if (shared.isPending || !shared.data) return undefined;
    return tokensOf(shared.data.used.total);
  };

  return (
    <SettingsPage
      title={t('tokenUsage.title')}
      description={t('tokenUsage.description')}
    >
      <TokenUsageSection
        scope={scope()}
        onScope={teamId() ? setScope : undefined}
        window={window()}
        onWindow={setWindow}
        state={state()}
        refreshing={query().isFetching}
        refreshFailed={query().isRefetchError}
        onRefresh={() => query().refetch()}
        identityOf={identityOf}
        onPeopleDetails={() => openSettings('Team Members')}
      />
      <Show when={scope() === 'mine'}>
        <PublicStatsSection
          row={statsRow()}
          ownTokens={ownTokens()}
          onOpen={(handle) =>
            openExternalUrl(
              handle
                ? publicProfileUrl(encodeURIComponent(handle))
                : PUBLIC_STATS_ORIGIN
            )
          }
        />
      </Show>
    </SettingsPage>
  );
}
