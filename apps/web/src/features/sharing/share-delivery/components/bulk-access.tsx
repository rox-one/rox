import { formatLocale, t } from '@app/lib/i18n';
import { CustomScrollbar } from '@core/component/CustomScrollbar';
import { ShareCard } from '@core/component/TopBar/ShareDialogFrame';
import { ScrollIndicators } from '@core/component/VerticalScrollIndicators';
import { isMobile } from '@core/mobile/isMobile';
import UserCircle from '@icon/system/regular/user-circle.svg';
import UsersIcon from '@icon/system/regular/users.svg';
import { Key } from '@solid-primitives/keyed';
import { Button, cn, Skeleton } from '@ui';
import { createSignal, For, type JSX, Match, Show, Switch } from 'solid-js';
import { match } from 'ts-pattern';
import type {
  AccessAction,
  AccessItem,
  AccessOutcome,
  AccessSummary,
  BulkAccessStatus,
  LinkScope,
  Recipient,
  RecipientSummary,
} from '../core/bulk-access';
import type { ChannelAccessLevel } from '../core/share-item';

const LEVEL_LABELS = {
  get view() {
    return t('roxAccount.shareCanView');
  },
  get comment() {
    return t('roxAccount.shareCanComment');
  },
  get edit() {
    return t('roxAccount.shareCanEdit');
  },
  get mixed() {
    return t('sharingBulk.levelMixed');
  },
} as const satisfies Record<ChannelAccessLevel | 'mixed', string>;

const LINK_LABELS = {
  get PUBLIC() {
    return t('roxAccount.shareLinkPublicLabel');
  },
  get TEAM() {
    return t('roxAccount.shareLinkTeamLabel');
  },
  get mixed() {
    return t('sharingBulk.linkMixed');
  },
} as const satisfies Record<LinkScope | 'mixed', string>;

/**
 * Who has the selected items and the controls that take access away: a
 * recipient from every item that has them, link or team sharing, or all of it.
 */
export function BulkAccess(props: {
  summary: AccessSummary;
  status: BulkAccessStatus;
  /** The share form is sending; nothing here starts until it settles. */
  locked: boolean;
  recipientLabel: (recipient: Recipient) => JSX.Element;
  /** None while it is loading or unknown: a recipient is removed by name. */
  recipientName: (recipient: Recipient) => string | undefined;
  /** People trying again would remove beyond what was first confirmed. */
  retrySweeps: number;
  /** Channel names are loading: Restrict waits so it removes only what it lists. */
  namesLoading: boolean;
  onRun: (action: AccessAction) => void;
  onRetry: () => void;
}) {
  const [confirming, setConfirming] = createSignal<
    'link-off' | 'restrict' | 'retry' | undefined
  >();
  const [scrollRef, setScrollRef] = createSignal<HTMLElement>();
  const applying = () => props.status.t === 'applying';
  // Acting on access that is being read again could act on what has changed.
  const disabled = () => props.locked || applying() || props.summary.refreshing;
  const total = () => props.summary.total;
  // Restrict removes channels whose names couldn't be read, which have no
  // Remove of their own; its confirmation says so.
  const unnamedChannels = () =>
    props.summary.recipients.filter(
      ({ recipient }) =>
        recipient.t === 'channel' &&
        props.recipientName(recipient) === undefined
    ).length;
  const run = (action: AccessAction) => {
    setConfirming(undefined);
    props.onRun(action);
  };
  const turnOffLink = () => {
    if (props.summary.link.sweeps.documents > 0) setConfirming('link-off');
    else run({ t: 'link-off' });
  };
  const retry = () => {
    setConfirming(undefined);
    props.onRetry();
  };
  const hasGeneral = () =>
    props.summary.link.applicable > 0 ||
    props.summary.team.applicable > 0 ||
    props.summary.shared.length > 0;

  return (
    <ShareCard
      header={
        <h3 class="min-w-0 truncate text-sm font-medium">
          {t('sharingBulk.currentAccess')}
        </h3>
      }
    >
      <div class="relative">
        <ScrollIndicators scrollRef={scrollRef} noBorderStart noBorderEnd />
        <CustomScrollbar scrollContainer={scrollRef} />
        {/* Below the share card, the dialog doesn't scroll: this card does,
            within what is left of the window. The drawer scrolls itself. */}
        <section
          ref={setScrollRef}
          aria-label={t('sharingBulk.currentAccess')}
          class={cn(
            'grid gap-4 overflow-y-auto scrollbar-hidden p-4 text-sm text-ink',
            !isMobile() && 'max-h-[max(12rem,calc(100dvh-32rem))]'
          )}
        >
          <AccessNotices summary={props.summary} />

          <div class="grid gap-3">
            <h4 class="text-xs font-medium text-ink-muted">
              {t('sharingBulk.peopleWithAccess')}
            </h4>
            <Switch>
              <Match when={props.summary.loading}>
                <AccessSkeleton />
              </Match>
              <Match when={props.summary.recipients.length > 0}>
                <ul
                  class="grid gap-3"
                  aria-label={t('sharingBulk.peopleWithAccess')}
                >
                  {/* Keyed by recipient, so a row and its focus survive a refresh. */}
                  <Key each={props.summary.recipients} by="key">
                    {(summary) => (
                      <RecipientRow
                        summary={summary()}
                        total={total()}
                        label={props.recipientLabel(summary().recipient)}
                        name={props.recipientName(summary().recipient)}
                        disabled={disabled()}
                        onRemove={(name) =>
                          run({
                            t: 'remove',
                            recipient: summary().recipient,
                            name,
                          })
                        }
                      />
                    )}
                  </Key>
                </ul>
              </Match>
              <Match when={props.summary.loaded > 0}>
                <p class="text-ink-muted">{t('sharingBulk.nobodyElse')}</p>
              </Match>
            </Switch>
          </div>

          <Show when={!props.summary.loading && hasGeneral()}>
            <div class="grid gap-3 border-t border-edge-muted pt-4">
              <h4 class="text-xs font-medium text-ink-muted">
                {t('sharingBulk.generalAccess')}
              </h4>
              <Show when={props.summary.link.applicable > 0}>
                <Show
                  when={confirming() === 'link-off'}
                  fallback={
                    <SettingRow
                      title={t('sharingBulk.linkSharing')}
                      state={linkState(props.summary)}
                      action={
                        <Show when={props.summary.link.on.length > 0}>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={disabled()}
                            onClick={turnOffLink}
                          >
                            {t('sharingBulk.linkOff')}
                          </Button>
                        </Show>
                      }
                    />
                  }
                >
                  <ConfirmAction
                    label={t('sharingBulk.linkOffLabel')}
                    keep={t('sharingBulk.linkKeep')}
                    confirm={t('sharingBulk.linkOff')}
                    disabled={disabled()}
                    onKeep={() => setConfirming(undefined)}
                    onConfirm={() => run({ t: 'link-off' })}
                  >
                    {t('sharingBulk.linkOffQuestion', {
                      count: props.summary.link.on.length,
                    })}{' '}
                    {props.summary.link.sweeps.items > 0
                      ? t('sharingBulk.linkOffSweepsKnown', {
                          people: peopleCount(props.summary.link.sweeps.people),
                          items: itemCount(props.summary.link.sweeps.items),
                        })
                      : t('sharingBulk.linkOffSweeps')}
                  </ConfirmAction>
                </Show>
              </Show>
              <Show when={props.summary.team.applicable > 0}>
                <SettingRow
                  title={t('roxAccount.shareTeamAccess')}
                  state={teamState(props.summary)}
                  action={
                    <Show when={props.summary.team.on.length > 0}>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={disabled()}
                        onClick={() => run({ t: 'team-off' })}
                      >
                        {t('sharingBulk.teamOff')}
                      </Button>
                    </Show>
                  }
                />
              </Show>
              <Show when={props.summary.shared.length > 0}>
                <Show
                  when={confirming() === 'restrict'}
                  fallback={
                    <SettingRow
                      title={t('sharingBulk.restrict')}
                      state={t('sharingBulk.restrictState')}
                      action={
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={disabled() || props.namesLoading}
                          onClick={() => setConfirming('restrict')}
                        >
                          {t('sharingBulk.restrict')}
                        </Button>
                      }
                    />
                  }
                >
                  <ConfirmAction
                    label={t('sharingBulk.restrictLabel')}
                    keep={t('sharingBulk.restrictKeep')}
                    confirm={t('sharingBulk.restrictConfirm', {
                      count: props.summary.shared.length,
                    })}
                    disabled={disabled() || props.namesLoading}
                    onKeep={() => setConfirming(undefined)}
                    onConfirm={() => run({ t: 'restrict' })}
                  >
                    {t('sharingBulk.restrictQuestion', {
                      count: props.summary.shared.length,
                    })}
                    <Show when={props.summary.link.sweeps.documents > 0}>
                      {' '}
                      {t('sharingBulk.restrictSweeps')}
                    </Show>
                    <Show when={unnamedChannels() > 0}>
                      {' '}
                      {t('sharingBulk.restrictUnnamed', {
                        count: unnamedChannels(),
                      })}
                    </Show>
                  </ConfirmAction>
                </Show>
              </Show>
            </div>
          </Show>

          <AccessStatus
            status={props.status}
            disabled={disabled()}
            confirmingRetry={confirming() === 'retry'}
            retrySweeps={props.retrySweeps}
            onRetry={() =>
              props.retrySweeps > 0 ? setConfirming('retry') : retry()
            }
            onKeep={() => setConfirming(undefined)}
            onConfirmRetry={retry}
          />
        </section>
      </div>
    </ShareCard>
  );
}

/** A channel or conversation an item is shared with, as its Share dialog lists it. */
export function ChannelRecipientLabel(props: {
  /** None while it is loading. */
  name: string | undefined;
  direct: boolean;
}) {
  return (
    <>
      <Show
        when={props.direct}
        fallback={<UsersIcon class="size-4 shrink-0" />}
      >
        <UserCircle class="size-4 shrink-0" />
      </Show>
      <Show
        when={props.name}
        fallback={
          <Skeleton.Root
            label={t('sharingBulk.loadingName')}
            class="w-32 min-w-0"
          >
            <Skeleton.Line width="full" />
          </Skeleton.Root>
        }
      >
        {(name) => <span class="truncate font-medium">{name()}</span>}
      </Show>
    </>
  );
}

/** Asks before an action that takes more away than its button says. */
function ConfirmAction(props: {
  label: string;
  keep: string;
  confirm: string;
  disabled: boolean;
  onKeep: () => void;
  onConfirm: () => void;
  children: JSX.Element;
}) {
  return (
    <div
      role="group"
      aria-label={props.label}
      class="grid gap-2 rounded-xl border border-edge-muted p-3"
    >
      <p>{props.children}</p>
      <div class="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => props.onKeep()}>
          {props.keep}
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={props.disabled}
          onClick={() => props.onConfirm()}
        >
          {props.confirm}
        </Button>
      </div>
    </div>
  );
}

function RecipientRow(props: {
  summary: RecipientSummary;
  total: number;
  label: JSX.Element;
  name: string | undefined;
  disabled: boolean;
  onRemove: (name: string) => void;
}) {
  const count = () => props.summary.items.length;
  const remove = () => {
    if (props.name) props.onRemove(props.name);
  };
  return (
    <li class="flex items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2">{props.label}</div>
      <div class="flex shrink-0 items-center gap-3">
        <span class="text-xs text-ink-muted">
          {count() === props.total
            ? t('sharingBulk.allItems', { count: props.total })
            : t('sharingBulk.someItems', {
                count: count(),
                total: props.total,
              })}
        </span>
        <span class="text-xs text-ink-muted">
          {LEVEL_LABELS[props.summary.level]}
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={props.disabled || !props.name}
          aria-label={t('sharingBulk.removeFrom', {
            count: count(),
            name: props.name ?? t('sharingBulk.recipient'),
          })}
          onClick={remove}
        >
          {t('sharingBulk.remove')}
        </Button>
      </div>
    </li>
  );
}

function SettingRow(props: {
  title: string;
  state: string;
  action: JSX.Element;
}) {
  return (
    <div class="flex items-center justify-between gap-3">
      <div class="grid min-w-0 gap-0.5">
        <span class="font-medium">{props.title}</span>
        <span class="text-xs text-ink-muted">{props.state}</span>
      </div>
      <div class="shrink-0">{props.action}</div>
    </div>
  );
}

function AccessNotices(props: { summary: AccessSummary }) {
  return (
    <Show
      when={
        props.summary.locked.length > 0 ||
        props.summary.failed.length > 0 ||
        props.summary.cascadingFolders > 0
      }
    >
      <ul class="grid gap-1 text-ink-muted">
        <Show when={props.summary.locked.length > 0}>
          <li>
            {t('sharingBulk.locked', {
              count: props.summary.locked.length,
              total: props.summary.total,
              names: itemNames(props.summary.locked),
            })}
          </li>
        </Show>
        <Show when={props.summary.failed.length > 0}>
          <li>
            {t('sharingBulk.loadFailed', {
              count: props.summary.failed.length,
              names: itemNames(props.summary.failed),
            })}
          </li>
        </Show>
        <Show when={props.summary.cascadingFolders > 0}>
          <li>{t('sharingBulk.folderCascade')}</li>
        </Show>
      </ul>
    </Show>
  );
}

function AccessStatus(props: {
  status: BulkAccessStatus;
  disabled: boolean;
  confirmingRetry: boolean;
  retrySweeps: number;
  onRetry: () => void;
  onKeep: () => void;
  onConfirmRetry: () => void;
}) {
  return (
    <div role="status" class="empty:hidden">
      {match(props.status)
        .with({ t: 'idle' }, () => null)
        .with({ t: 'applying' }, () => (
          <p class="text-ink-muted">{t('sharingBulk.changing')}</p>
        ))
        .with({ t: 'done' }, ({ outcome }) => (
          <div class="grid gap-3 border-t border-edge-muted pt-4">
            <div class="flex items-center justify-between gap-3">
              <p
                class={
                  outcome.failed.length > 0 ? 'text-ink' : 'text-ink-muted'
                }
              >
                {outcomeText(outcome)}
              </p>
              <Show when={outcome.failed.length > 0 && !props.confirmingRetry}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={props.disabled}
                  onClick={() => props.onRetry()}
                >
                  {t('common.tryAgain')}
                </Button>
              </Show>
            </div>
            <Show when={outcome.failed.length > 0 && props.confirmingRetry}>
              <ConfirmAction
                label={t('sharingBulk.retryLabel')}
                keep={t('sharingBulk.retryKeep')}
                confirm={t('common.tryAgain')}
                disabled={props.disabled}
                onKeep={() => props.onKeep()}
                onConfirm={() => props.onConfirmRetry()}
              >
                {t('sharingBulk.retryQuestion', { count: props.retrySweeps })}
              </ConfirmAction>
            </Show>
          </div>
        ))
        .exhaustive()}
    </div>
  );
}

function AccessSkeleton() {
  return (
    <Skeleton.Root label={t('sharingBulk.loadingAccess')}>
      <div class="grid gap-3">
        <For each={[0, 1]}>
          {() => (
            <div class="flex min-h-7 items-center justify-between gap-2 touch:min-h-9">
              <div class="flex items-center gap-2">
                <Skeleton.Box radius="sm" class="size-4" />
                <Skeleton.Line width={128} />
              </div>
              <Skeleton.Line size="xs" width={96} />
            </div>
          )}
        </For>
      </div>
    </Skeleton.Root>
  );
}

function linkState(summary: AccessSummary): string {
  const { on, applicable, scope } = summary.link;
  if (on.length === 0 || scope === undefined)
    return applicable === 1
      ? t('sharingBulk.off')
      : t('sharingBulk.offAll', { count: applicable });
  return `${LINK_LABELS[scope]} · ${coverage(on.length, applicable)}`;
}

function teamState(summary: AccessSummary): string {
  const { on, applicable } = summary.team;
  if (on.length === 0)
    return applicable === 1
      ? t('sharingBulk.off')
      : t('sharingBulk.offAll', { count: applicable });
  return t('sharingBulk.on', { coverage: coverage(on.length, applicable) });
}

function coverage(count: number, of: number): string {
  if (count === of)
    return of === 1
      ? itemCount(of)
      : t('sharingBulk.coverageAll', { count: of });
  return t('sharingBulk.someItems', { count, total: of });
}

function outcomeText(outcome: AccessOutcome): string {
  const count = outcome.changed.length;
  if (outcome.failed.length === 0) {
    return match(outcome.action)
      .with({ t: 'remove' }, ({ name }) =>
        t('sharingBulk.removed', { count, name })
      )
      .with({ t: 'link-off' }, () => {
        const people = new Set(outcome.changed.flatMap((c) => c.people)).size;
        return people > 0
          ? t('sharingBulk.linkTurnedOffPeople', {
              items: itemCount(count),
              people: peopleCount(people),
            })
          : t('sharingBulk.linkTurnedOff', { count });
      })
      .with({ t: 'team-off' }, () => t('sharingBulk.teamTurnedOff', { count }))
      .with({ t: 'restrict' }, () => t('sharingBulk.restricted', { count }))
      .exhaustive();
  }
  const names = itemNames(outcome.failed.map(({ change }) => change));
  const refused = outcome.failed.some(
    ({ error }) => error.kind === 'not-allowed'
  );
  const added = outcome.failed.flatMap(({ change, error }) =>
    error.kind === 'changed' ? [change] : []
  );
  // A failed item may have changed in part: one of its requests can succeed.
  return [
    t('sharingBulk.unfinished', {
      count: outcome.failed.length,
      total: outcome.attempted,
      names,
    }),
    refused ? t('sharingBulk.ownersOnly') : '',
    added.length > 0
      ? t('sharingBulk.addedSince', {
          count: added.length,
          names: itemNames(added),
        })
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function itemCount(count: number): string {
  return t('sharingBulk.itemCount', { count });
}

function peopleCount(count: number): string {
  return t('sharingBulk.peopleCount', { count });
}

function itemNames(items: readonly Pick<AccessItem, 'name'>[]): string {
  const names = items.map((item) => item.name || t('common.untitled'));
  return new Intl.ListFormat(formatLocale(), { type: 'conjunction' }).format(
    names.length > 3
      ? [
          ...names.slice(0, 2),
          t('sharingBulk.moreItems', { count: names.length - 2 }),
        ]
      : names
  );
}
