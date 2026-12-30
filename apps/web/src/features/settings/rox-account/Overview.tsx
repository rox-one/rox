import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { Button } from '@ui';
import { createSignal, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { BotsRow } from '../../usage/components/bots-row';
import type { BotsToday } from '../../usage/core/bot-limit';
import { fetchBotsToday } from '../../usage/queries/bot-limit';
import { SettingsCard, SettingsRow, SettingsSection } from '../primitives';
import {
  type ScopedQueryResult,
  useAccountScope,
  useScopedQuery,
} from './AccountScopeContext';
import { StorageMeter } from './StorageMeter';
import type { OverviewSnapshot } from './types';

type LoadBots = (signal: AbortSignal) => Promise<BotsToday>;

export type OverviewTab =
  | 'Security & Devices'
  | 'Drive Storage'
  | 'Token Usage'
  | 'Inference Keys'
  | 'Email';

export function useOverviewQuery(): ScopedQueryResult<OverviewSnapshot> {
  const scope = useAccountScope();
  return useScopedQuery<OverviewSnapshot>(
    () => 'overview',
    (ctx) => scope.client().fetchOverview(ctx)
  );
}

function BotsLimit(props: { load: LoadBots }) {
  // Spend moves all day, so each opening reads it again rather than what the
  // scope kept from the last one.
  const openedAt = Date.now();
  const query = useScopedQuery<BotsToday>(
    () => `bots-today:${openedAt}`,
    (ctx) => props.load(ctx.signal)
  );

  return (
    <BotsRow
      today={query.data()}
      failed={query.error() !== undefined}
      onRetry={query.refetch}
    />
  );
}

/** Says that setting the account up takes longer than usual, with a retry. */
export function SetupDelayNotice(props: {
  query: ScopedQueryResult<OverviewSnapshot>;
}) {
  const scope = useAccountScope();
  const [retrying, setRetrying] = createSignal(false);

  const retry = async () => {
    if (retrying()) return;
    setRetrying(true);
    const req = scope.beginScopedRequest();
    try {
      const updated = await scope.client().retryProvisioning(req.context);
      if (!req.context.signal.aborted && scope.scopeEpoch() === req.epoch) {
        props.query.mutateLocal(updated);
      }
    } catch {
      props.query.refetch();
    } finally {
      req.finish();
      setRetrying(false);
    }
  };

  return (
    <Show when={props.query.data()?.delayNotice}>
      {(notice) => (
        <SettingsCard>
          <div
            role="status"
            class="flex flex-wrap items-center justify-between gap-3 bg-alert-bg p-4 text-alert-ink"
          >
            <div class="flex min-w-0 flex-col gap-1">
              <span class="text-sm font-medium">
                {t('roxAccount.overviewDelayBannerTitle')}
              </span>
              <span class="text-xs">{notice().reason}</span>
              <span class="font-mono text-xs opacity-80">
                {t('roxAccount.referenceCodeLabel', {
                  code: notice().referenceCode,
                })}
              </span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={retrying()}
              onClick={() => fireAndForget(retry(), 'rox-overview-retry')}
            >
              {t('roxAccount.retrySafe')}
            </Button>
          </div>
        </SettingsCard>
      )}
    </Show>
  );
}

/** Disk, model keys, the bots' day and, for a person, their model limits. */
export function OverviewSections(props: {
  data: OverviewSnapshot;
  onNavigateTab?: (tab: OverviewTab) => void;
  /** Reads what the account's bots spent; the app's own services by default. */
  loadBots?: LoadBots;
}) {
  return (
    <>
      <SettingsSection
        title={t('roxAccount.overviewStorageSection')}
        target="Storage used"
        description={
          props.data.storage.pilotPoolNote
            ? t('roxAccount.overviewStoragePilotNote')
            : undefined
        }
      >
        <SettingsCard>
          <StorageMeter
            quotaBytes={props.data.storage.quotaBytes}
            usedPersonalBytes={props.data.storage.usedPersonalBytes}
            teamUsedBytes={props.data.storage.teamUsedFromMyShareBytes}
            freeBytes={props.data.storage.freeBytes}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title={t('roxAccount.overviewModelsSection')}
        target="Model keys and reset"
      >
        <SettingsCard>
          <SettingsRow label={t('roxAccount.overviewModelKeyLabel')}>
            <div class="flex flex-wrap items-center gap-2 text-sm">
              {match(props.data.inferenceKeySummary)
                .with({ state: 'ready_to_claim' }, () => (
                  <>
                    <span class="text-ink">
                      {t('roxAccount.overviewModelKeyReadyToClaim')}
                    </span>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => props.onNavigateTab?.('Inference Keys')}
                    >
                      {t('roxAccount.overviewActionClaimFirstKey')}
                    </Button>
                  </>
                ))
                .with({ state: 'active' }, ({ activeCount }) => (
                  <span class="text-ink">
                    {t('roxAccount.overviewModelKeyActive', {
                      count: activeCount,
                    })}
                  </span>
                ))
                .with({ state: 'not_configured' }, () => (
                  <span class="text-ink-muted">
                    {t('roxAccount.overviewModelKeyNotConfigured')}
                  </span>
                ))
                .exhaustive()}
            </div>
          </SettingsRow>
          <BotsLimit load={props.loadBots ?? fetchBotsToday} />
        </SettingsCard>
      </SettingsSection>
    </>
  );
}
