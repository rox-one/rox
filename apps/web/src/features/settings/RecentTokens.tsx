import { t } from '@app/lib/i18n';
import { useOwnConsumptionQuery } from '@queries/auth/consumption';
import { Skeleton } from '@ui';
import { Match, Switch } from 'solid-js';
import { compactNumber } from './components/usage-figures';
import { SHARED_WINDOW } from './core/public-stats-row';
import { tokensOf } from './core/token-usage';

/** The person's own tokens over the last 30 days, for the profile card. */
export function RecentTokens() {
  const query = useOwnConsumptionQuery(() => SHARED_WINDOW);
  const total = () =>
    query.isPending || !query.data ? undefined : query.data.used.total;
  return (
    <Switch fallback={t('tokenUsage.cardUnknown')}>
      <Match when={query.isPending}>
        <Skeleton.Root label={t('tokenUsage.loading')} class="w-16 py-1">
          <Skeleton.Line size="base" />
        </Skeleton.Root>
      </Match>
      <Match when={total()}>{(used) => compactNumber(tokensOf(used()))}</Match>
    </Switch>
  );
}
