import { formatLocale, interfaceLanguage, Language } from '@app/lib/i18n';
import { Button } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createMemo, For, Match, Show, Switch } from 'solid-js';
import { limitPercent } from '../../usage/core/limit-meter';
import { SettingsCard, SettingsRow, SettingsSection } from '../primitives';
import { useAccountScope, useScopedQuery } from './AccountScopeContext';

const labels = {
  ru: {
    title: 'Личные лимиты моделей',
    refresh: 'Обновить лимиты',
    loading: 'Загружаем лимиты моделей…',
    error: 'Не удалось загрузить лимиты моделей',
    empty: 'Нет данных о лимитах моделей',
    remaining: 'Осталось',
    limit: 'Лимит',
    period: 'Период',
    reset: 'Сброс',
    resetMissing: 'Время сброса не указано',
    noPeriodicReset: 'Без регулярного сброса',
    unknownUnit: 'Единица измерения неизвестна',
    ruHelp:
      'RU — взвешенные единицы запросов. Разные модели могут расходовать разное число RU за запрос.',
    fallback: 'Режим бесплатных моделей',
    fallbackActive: 'Режим бесплатных моделей активен',
    fallbackStandby: 'Доступен, но не активен',
    fallbackUnavailable: 'Недоступен',
    fallbackForFamily: 'Включён резерв бесплатных моделей',
    paused: 'Доступ к моделям приостановлен',
    units: { usd: 'USD', ru: 'RU', rpm: 'запр./мин' },
    periods: { '5h': '5 ч', '24h': '24 ч', '7d': '7 дней', '30d': '30 дней' },
  },
  en: {
    title: 'Personal model limits',
    refresh: 'Refresh limits',
    loading: 'Loading model limits…',
    error: 'Could not load model limits',
    empty: 'No model limit data',
    remaining: 'Remaining',
    limit: 'Limit',
    period: 'Period',
    reset: 'Reset',
    resetMissing: 'Reset time is not available',
    noPeriodicReset: 'No periodic reset',
    unknownUnit: 'Unknown unit',
    ruHelp:
      'RU are weighted request units. Different models may use different amounts of RU per request.',
    fallback: 'Free model mode',
    fallbackActive: 'Free model mode is active',
    fallbackStandby: 'Available but inactive',
    fallbackUnavailable: 'Unavailable',
    fallbackForFamily: 'Free model fallback is active',
    paused: 'Model access is paused',
    units: { usd: 'USD', ru: 'RU', rpm: 'req/min' },
    periods: { '5h': '5 hr', '24h': '24 hr', '7d': '7 days', '30d': '30 days' },
  },
};

function publicQuotaLabel(labels: Record<string, string>, value: string) {
  return Object.hasOwn(labels, value) ? labels[value] : undefined;
}

/** What is left of a limit. The amounts beside it say the same in words. */
function RemainingBar(props: { percent: number }) {
  return (
    <span
      aria-hidden="true"
      class="mt-1.5 flex h-1.5 w-full min-w-40 overflow-hidden rounded-full bg-active"
    >
      <span
        class="h-full rounded-full bg-accent transition-[width] duration-300 ease-out motion-reduce:transition-none"
        style={{ width: `${props.percent}%` }}
      />
    </span>
  );
}

/** Both personal settings tabs use this view and the same account-scoped snapshot. */
export function AccountQuotaSection() {
  const scope = useAccountScope();
  const canFetch = () => Boolean(scope.client().fetchAccountQuotas);
  const query = useScopedQuery(
    () => 'account-quotas',
    async (ctx) => scope.client().fetchAccountQuotas?.(ctx) ?? null,
    { enabled: canFetch }
  );
  const copy = () => labels[interfaceLanguage() === Language.ru ? 'ru' : 'en'];
  const amountFormat = createMemo(
    () =>
      new Intl.NumberFormat(formatLocale(), { maximumSignificantDigits: 21 })
  );
  const resetFormat = createMemo(
    () =>
      new Intl.DateTimeFormat(formatLocale(), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      })
  );

  return (
    <SettingsSection
      title={copy().title}
      description={
        query.data()?.pools.some((pool) => pool.unit === 'ru')
          ? copy().ruHelp
          : undefined
      }
      actions={
        <Show when={canFetch()}>
          <Button
            variant="secondary"
            size="sm"
            aria-disabled={query.loading()}
            onClick={() => {
              if (!query.loading()) query.refetch();
            }}
          >
            {copy().refresh}
          </Button>
        </Show>
      }
    >
      <SettingsCard>
        <Switch
          fallback={
            <p role="status" class="p-4 text-sm text-ink-muted">
              {copy().empty}
            </p>
          }
        >
          <Match when={query.loading()}>
            <Skeleton.Root label={copy().loading} class="p-4">
              <Skeleton.Line size="base" width="1/2" />
              <Skeleton.Line size="base" />
              <Skeleton.Line size="base" width="4/5" />
            </Skeleton.Root>
          </Match>
          <Match when={query.error()}>
            <p role="alert" class="p-4 text-sm text-failure">
              {copy().error}
            </p>
          </Match>
          <Match when={query.data()?.pools.length ? query.data() : undefined}>
            {(snapshot) => (
              <>
                <Show when={snapshot().aiPaused}>
                  <p role="status" class="px-4 py-3 text-sm text-ink">
                    {copy().paused}
                  </p>
                </Show>
                <SettingsRow label={copy().fallback} stackOnNarrow>
                  <span role="status" class="text-sm text-ink">
                    {snapshot().anyFallbackActive
                      ? copy().fallbackActive
                      : snapshot().freeFallbackEnabled
                        ? copy().fallbackStandby
                        : copy().fallbackUnavailable}
                  </span>
                </SettingsRow>
                <For each={snapshot().pools}>
                  {(pool) => {
                    const unit = () =>
                      publicQuotaLabel(copy().units, pool.unit);
                    const period = () =>
                      publicQuotaLabel(copy().periods, pool.windowKind);
                    const resetTime = pool.resetAt
                      ? Date.parse(pool.resetAt)
                      : NaN;
                    return (
                      <SettingsRow
                        label={pool.familyLabel}
                        align="start"
                        stackOnNarrow
                        description={
                          <>
                            <Show when={period()}>
                              {(periodLabel) => (
                                <div>
                                  {copy().period}: {periodLabel()}
                                </div>
                              )}
                            </Show>
                            <div>
                              <Show
                                when={Number.isFinite(resetTime)}
                                fallback={
                                  pool.windowKind === 'unlimited'
                                    ? copy().noPeriodicReset
                                    : copy().resetMissing
                                }
                              >
                                {copy().reset}:{' '}
                                <time dateTime={pool.resetAt ?? undefined}>
                                  {resetFormat().format(resetTime)}
                                </time>
                              </Show>
                            </div>
                            <Show when={pool.fallbackActive}>
                              <div>{copy().fallbackForFamily}</div>
                            </Show>
                          </>
                        }
                      >
                        <Show
                          when={unit()}
                          fallback={
                            <span class="text-sm text-ink-muted">
                              {copy().unknownUnit}
                            </span>
                          }
                        >
                          {(unitLabel) => (
                            <div class="flex flex-col gap-0.5 text-sm tabular-nums">
                              <div class="font-medium text-ink">
                                {copy().remaining}:{' '}
                                {amountFormat().format(pool.remainingAmount)}{' '}
                                {unitLabel()}
                              </div>
                              <div class="text-ink-muted">
                                {copy().limit}:{' '}
                                {amountFormat().format(pool.limitAmount)}{' '}
                                {unitLabel()}
                              </div>
                              <Show when={pool.limitAmount > 0}>
                                <RemainingBar
                                  percent={limitPercent(
                                    pool.remainingAmount,
                                    pool.limitAmount
                                  )}
                                />
                              </Show>
                            </div>
                          )}
                        </Show>
                      </SettingsRow>
                    );
                  }}
                </For>
              </>
            )}
          </Match>
        </Switch>
      </SettingsCard>
    </SettingsSection>
  );
}
