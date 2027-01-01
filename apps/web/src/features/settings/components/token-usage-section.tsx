import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import type { Consumption } from '@service-auth/generated/schemas/consumption';
import type { MemberRecentConsumption } from '@service-auth/generated/schemas/memberRecentConsumption';
import type { OwnRecentConsumption } from '@service-auth/generated/schemas/ownRecentConsumption';
import type { RecentWindow } from '@service-auth/generated/schemas/recentWindow';
import type { TeamRecentConsumption } from '@service-auth/generated/schemas/teamRecentConsumption';
import { Button, Skeleton, Tabs } from '@ui';
import {
  createMemo,
  createSignal,
  For,
  type JSX,
  Match,
  Show,
  Switch,
} from 'solid-js';
import { match } from 'ts-pattern';
import type { PublicStatsRow } from '../core/public-stats-row';
import { isNothingUsed } from '../core/team-consumption';
import {
  BROWSER_TIME,
  byKind,
  byModel,
  COMPUTER_TIME,
  fillSteps,
  tokensOf,
  type WorkKind,
} from '../core/token-usage';
import { SettingsSection } from '../primitives';
import { AmountsTable, costText, whole } from './consumption-breakdown';
import type { MemberIdentity } from './team-consumption-section';
import { stepText, TokenUsageChart } from './token-usage-chart';
import { compactNumber, UsageFigure } from './usage-figures';

const KIND_NAMES: Record<WorkKind, TranslationKey> = {
  chat: 'tokenUsage.kindChat',
  agents: 'tokenUsage.kindAgents',
  automations: 'tokenUsage.kindAutomations',
  other: 'tokenUsage.kindOther',
};

const moment = (iso: string) =>
  new Intl.DateTimeFormat(formatLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));

const percent = (share: number) =>
  new Intl.NumberFormat(formatLocale(), {
    style: 'percent',
    maximumFractionDigits: share > 0 && share < 0.01 ? 1 : 0,
  }).format(share);

export type TokenUsageScope = 'mine' | 'team';

export type TokenUsageReport = OwnRecentConsumption | TeamRecentConsumption;

/** What is known of the chosen period. */
export type TokenUsageState =
  | { status: 'loading' }
  | { status: 'error' }
  /** The server gave up adding the period up. */
  | { status: 'tooSlow' }
  /** The viewer is on the team and doesn't own it. */
  | { status: 'onlyOwner' }
  | { status: 'ready'; report: TokenUsageReport };

/** A model by its name; the time of a bot's machine in words. */
function resourceName(model: string): string {
  if (model === BROWSER_TIME) return t('tokenUsage.browser');
  if (model === COMPUTER_TIME) return t('tokenUsage.computer');
  return model;
}

function Figures(props: { used: Consumption }) {
  return (
    <div class="flex flex-col gap-4">
      <div>
        <div class="text-sm text-ink-muted">{t('tokenUsage.total')}</div>
        <div
          class="text-3xl font-medium tracking-tight tabular-nums text-ink"
          data-token-total
        >
          {whole(tokensOf(props.used))}
        </div>
      </div>
      <dl class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-3">
        <UsageFigure
          label={t('tokenUsage.input')}
          value={compactNumber(props.used.inputTokens)}
          detail={t('tokenUsage.cached', {
            count: compactNumber(props.used.cachedTokens),
          })}
        />
        <UsageFigure
          label={t('tokenUsage.output')}
          value={compactNumber(props.used.outputTokens)}
        />
        <UsageFigure
          label={t('tokenUsage.calls')}
          value={whole(props.used.calls)}
          detail={
            props.used.ownKeyCalls > 0
              ? t('teamConsumption.ownKey', { count: props.used.ownKeyCalls })
              : undefined
          }
        />
        <UsageFigure
          label={t('tokenUsage.cost')}
          value={costText(props.used)}
          detail={
            props.used.unpricedCalls > 0
              ? t('teamConsumption.costUnpriced', {
                  count: props.used.unpricedCalls,
                })
              : undefined
          }
        />
      </dl>
    </div>
  );
}

/** One part of the whole: its name, its share as a bar, and its amounts. */
function ShareRow(props: {
  name: string;
  detail?: string;
  used: Consumption;
  total: number;
}) {
  const share = () =>
    props.total > 0 ? tokensOf(props.used) / props.total : 0;
  return (
    <li class="flex min-w-0 flex-col gap-1.5" data-token-share={props.name}>
      <div class="flex items-baseline justify-between gap-3 text-sm text-ink">
        <span class="min-w-0 wrap-anywhere">{props.name}</span>
        <span class="shrink-0 tabular-nums">
          {compactNumber(tokensOf(props.used))}{' '}
          <span class="text-ink-muted">{percent(share())}</span>
        </span>
      </div>
      <div
        class="h-1.5 overflow-hidden rounded-full bg-ink/8"
        aria-hidden="true"
      >
        <div
          class="h-full rounded-full bg-accent"
          style={{ width: `${share() * 100}%` }}
        />
      </div>
      <div class="text-xs tabular-nums text-ink-muted">
        {[
          props.detail,
          t('tokenUsage.inputOf', {
            count: compactNumber(props.used.inputTokens),
          }),
          t('tokenUsage.outputOf', {
            count: compactNumber(props.used.outputTokens),
          }),
          t('tokenUsage.callsOf', { count: whole(props.used.calls) }),
          costText(props.used),
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
    </li>
  );
}

function Block(props: {
  title: string;
  actions?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <SettingsSection title={props.title} actions={props.actions}>
      {props.children}
    </SettingsSection>
  );
}

function OverTime(props: { report: TokenUsageReport }) {
  const [asTable, setAsTable] = createSignal(false);
  const steps = createMemo(() => fillSteps(props.report));
  const title = () =>
    t(props.report.step === 'hour' ? 'tokenUsage.byHour' : 'tokenUsage.byDay');
  return (
    <Block
      title={title()}
      actions={
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setAsTable(!asTable())}
        >
          {t(asTable() ? 'tokenUsage.showChart' : 'tokenUsage.showTable')}
        </Button>
      }
    >
      <Show
        when={asTable()}
        fallback={<TokenUsageChart steps={steps()} step={props.report.step} />}
      >
        <AmountsTable
          caption={title()}
          first={t('tokenUsage.time')}
          rows={props.report.used.steps}
          name={(row) => stepText(row.start, props.report.step)}
          total={props.report.used.total}
        />
      </Show>
    </Block>
  );
}

function People(props: {
  members: readonly MemberRecentConsumption[];
  total: number;
  identityOf: (userId: string) => MemberIdentity;
  onDetails: () => void;
}) {
  return (
    <Block
      title={t('tokenUsage.people')}
      actions={
        <Button variant="ghost" size="sm" onClick={props.onDetails}>
          {t('tokenUsage.peopleDetails')}
        </Button>
      }
    >
      <ul class="flex flex-col gap-4">
        <For each={props.members}>
          {(member) => {
            const identity = () => props.identityOf(member.userId);
            return (
              <ShareRow
                name={identity().name}
                detail={
                  member.seat === 'former'
                    ? t('tokenUsage.formerMember')
                    : undefined
                }
                used={member.used}
                total={props.total}
              />
            );
          }}
        </For>
      </ul>
    </Block>
  );
}

function Report(props: {
  report: TokenUsageReport;
  identityOf: (userId: string) => MemberIdentity;
  onPeopleDetails: () => void;
}) {
  const total = () => tokensOf(props.report.used.total);
  const members = () =>
    'members' in props.report ? props.report.members : undefined;
  const recordedSince = () => {
    if (!('recordedSince' in props.report)) return undefined;
    const since = props.report.recordedSince;
    return since && Date.parse(since) > Date.parse(props.report.since)
      ? since
      : undefined;
  };
  return (
    <>
      <SettingsSection>
        <Figures used={props.report.used.total} />
        <Show when={recordedSince()}>
          {(since) => (
            <p class="text-sm text-ink-muted">
              {t('tokenUsage.recordedSince', { when: moment(since()) })}
            </p>
          )}
        </Show>
      </SettingsSection>
      <Show
        when={!isNothingUsed(props.report.used.total)}
        fallback={
          <p class="text-sm text-ink-muted">{t('tokenUsage.nothing')}</p>
        }
      >
        <OverTime report={props.report} />
        <Block title={t('tokenUsage.byKind')}>
          <ul class="flex flex-col gap-4">
            <For each={byKind(props.report.used.resources)}>
              {({ key, used }) => (
                <ShareRow
                  name={t(KIND_NAMES[key])}
                  detail={
                    key === 'other'
                      ? t('tokenUsage.kindOtherDetail')
                      : undefined
                  }
                  used={used}
                  total={total()}
                />
              )}
            </For>
          </ul>
        </Block>
        <Block title={t('tokenUsage.byModel')}>
          <ul class="flex flex-col gap-4">
            <For each={byModel(props.report.used.resources)}>
              {({ key, used }) => (
                <ShareRow
                  name={resourceName(key)}
                  used={used}
                  total={total()}
                />
              )}
            </For>
          </ul>
        </Block>
        <Show when={members()}>
          {(people) => (
            <People
              members={people()}
              total={total()}
              identityOf={props.identityOf}
              onDetails={props.onPeopleDetails}
            />
          )}
        </Show>
      </Show>
      <p class="text-xs text-ink-muted">
        <Show when={!members()}>{t('tokenUsage.mineNote')} </Show>
        {t(
          props.report.step === 'hour'
            ? 'tokenUsage.hoursLocal'
            : 'tokenUsage.daysUtc'
        )}{' '}
        {t('tokenUsage.costNote')}
      </p>
    </>
  );
}

/** The person's own usage, or their team's, over a recent period. */
export function TokenUsageSection(props: {
  scope: TokenUsageScope;
  /** Undefined for someone on no team, who has only their own. */
  onScope: ((scope: TokenUsageScope) => void) | undefined;
  window: RecentWindow;
  onWindow: (window: RecentWindow) => void;
  state: TokenUsageState;
  refreshing: boolean;
  /** The report on screen is older: reading it again failed. */
  refreshFailed: boolean;
  onRefresh: () => void;
  identityOf: (userId: string) => MemberIdentity;
  onPeopleDetails: () => void;
}) {
  const ready = () =>
    props.state.status === 'ready' ? props.state.report : undefined;
  const failure = () =>
    match(props.state)
      .with({ status: 'error' }, () => t('tokenUsage.failed'))
      .with({ status: 'tooSlow' }, () => t('tokenUsage.tooSlow'))
      .otherwise(() => undefined);
  return (
    <>
      <div class="flex flex-wrap items-center gap-3">
        <Show when={props.onScope}>
          {(onScope) => (
            <Tabs
              aria-label={t('tokenUsage.whose')}
              size="sm"
              touch="pills"
              value={props.scope}
              onChange={onScope()}
              options={[
                { value: 'mine', label: t('tokenUsage.mine') },
                { value: 'team', label: t('tokenUsage.team') },
              ]}
            />
          )}
        </Show>
        <Tabs
          aria-label={t('tokenUsage.period')}
          size="sm"
          touch="pills"
          value={props.window}
          onChange={props.onWindow}
          options={[
            { value: '24h', label: t('tokenUsage.window24h') },
            { value: '7d', label: t('tokenUsage.window7d') },
            { value: '30d', label: t('tokenUsage.window30d') },
          ]}
        />
      </div>
      <Switch
        fallback={
          <Skeleton.Root
            label={t('tokenUsage.loading')}
            class="flex flex-col gap-6"
          >
            <Skeleton.Box class="h-36 w-full" />
            <Skeleton.Box class="h-72 w-full" />
          </Skeleton.Root>
        }
      >
        <Match when={props.state.status === 'onlyOwner'}>
          <p class="text-sm text-ink">{t('tokenUsage.onlyOwner')}</p>
        </Match>
        <Match when={failure()}>
          {(message) => (
            <div role="alert" class="flex flex-wrap items-center gap-2">
              <span class="text-sm text-ink">{message()}</span>
              <Button variant="ghost" size="sm" onClick={props.onRefresh}>
                {t('tokenUsage.retry')}
              </Button>
            </div>
          )}
        </Match>
        <Match when={ready()}>
          {(report) => (
            <>
              <div class="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span role="status">
                  {t('tokenUsage.readAt', { when: moment(report().readAt) })}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={props.refreshing}
                  onClick={props.onRefresh}
                >
                  {t('tokenUsage.refresh')}
                </Button>
                <Show when={props.refreshFailed}>
                  <span role="alert" class="text-ink">
                    {t('tokenUsage.refreshFailed')}
                  </span>
                </Show>
              </div>
              <Report
                report={report()}
                identityOf={props.identityOf}
                onPeopleDetails={props.onPeopleDetails}
              />
            </>
          )}
        </Match>
      </Switch>
    </>
  );
}

/** The same 30 days here and on stats.rox.one, side by side. */
export function PublicStatsSection(props: {
  /** Undefined while it is being read. */
  row: PublicStatsRow | undefined;
  /** The person's own tokens in the app; undefined while unknown. */
  ownTokens: number | undefined;
  onOpen: (handle: string | undefined) => void;
}) {
  const found = () => (props.row?.state === 'found' ? props.row : undefined);
  const notice = () =>
    match(props.row)
      .with({ state: 'signedOut' }, () => t('tokenUsage.statsSignedOut'))
      .with({ state: 'none' }, () => t('tokenUsage.statsNone'))
      .with({ state: 'unreachable' }, () => t('tokenUsage.statsUnreachable'))
      .otherwise(() => undefined);
  const about = (row: { rank?: number; updatedAt?: string }) =>
    [
      row.rank !== undefined && t('tokenUsage.statsRank', { rank: row.rank }),
      row.updatedAt &&
        t('tokenUsage.statsUpdated', { when: moment(row.updatedAt) }),
    ]
      .filter(Boolean)
      .join('. ');
  return (
    <SettingsSection
      title={t('tokenUsage.statsTitle')}
      description={t('tokenUsage.statsDescription')}
      actions={
        <Button
          variant="ghost"
          size="sm"
          onClick={() => props.onOpen(found()?.handle)}
        >
          {t(found() ? 'tokenUsage.statsOpenRow' : 'tokenUsage.statsOpenSite')}
        </Button>
      }
    >
      <div data-public-stats={props.row?.state}>
        <Switch
          fallback={
            <Skeleton.Root label={t('tokenUsage.statsLoading')}>
              <Skeleton.Line size="base" width="1/2" />
            </Skeleton.Root>
          }
        >
          <Match when={notice()}>
            <p class="text-sm text-ink">{notice()}</p>
          </Match>
          <Match when={found()}>
            {(row) => (
              <dl class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-3">
                <Show when={props.ownTokens !== undefined}>
                  <UsageFigure
                    label={t('tokenUsage.statsHere')}
                    value={whole(props.ownTokens ?? 0)}
                  />
                </Show>
                <UsageFigure
                  label={t('tokenUsage.statsThere')}
                  value={whole(row().tokens)}
                  detail={about(row())}
                />
              </dl>
            )}
          </Match>
        </Switch>
      </div>
      <p class="text-xs text-ink-muted">{t('tokenUsage.statsNote')}</p>
    </SettingsSection>
  );
}
