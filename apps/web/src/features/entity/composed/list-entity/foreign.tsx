import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import ArrowSquareOut from '@icon/system/regular/arrow-square-out.svg';
import ChatCircle from '@icon/system/regular/chat-circle.svg';
import Check from '@icon/system/regular/check.svg';
import CircleDashed from '@icon/system/regular/circle-dashed.svg';
import MinusCircle from '@icon/system/regular/minus-circle.svg';
import X from '@icon/system/regular/x.svg';
import { Popover } from '@kobalte/core/popover';
import CheckCircle from '@phosphor-icons/core/assets/fill/check-circle-fill.svg?component-solid';
import XCircle from '@phosphor-icons/core/assets/fill/x-circle-fill.svg?component-solid';
import { Button, cn, Layer, Spinner, Surface } from '@ui';
import {
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { rowPillClasses } from '../../components/row-pill';
import type { GithubPullRequestEntity } from '../../types/entity';
import { PrAgentSessionsChip } from '../../views/PrAgentSessionsChip';

type PillProps = {
  children: JSX.Element;
  class?: string;
  title?: string;
};

function Pill(props: PillProps) {
  return (
    <span title={props.title} class={rowPillClasses(props.class)}>
      {props.children}
    </span>
  );
}

function checkFailed(conclusion: string | null | undefined): boolean {
  return (
    conclusion === 'failure' ||
    conclusion === 'timed_out' ||
    conclusion === 'cancelled' ||
    conclusion === 'startup_failure' ||
    conclusion === 'action_required'
  );
}

type CheckCounts = {
  total: number;
  successful: number;
  failed: number;
  skipped: number;
  pending: number;
};

function checkCounts(entity: GithubPullRequestEntity): CheckCounts {
  let successful = 0;
  let failed = 0;
  let skipped = 0;
  let pending = 0;

  for (const check of entity.metadata.checks) {
    if (check.conclusion === 'skipped') {
      skipped += 1;
      continue;
    }

    if (checkFailed(check.conclusion)) {
      failed += 1;
    }

    if (check.conclusion === 'success') {
      successful += 1;
    }

    if (
      !check.conclusion &&
      !check.completedAt &&
      check.status !== 'completed'
    ) {
      pending += 1;
    }
  }

  return {
    total: entity.metadata.checks.length - skipped,
    successful,
    failed,
    skipped,
    pending,
  };
}

function checkOverviewTitle(counts: CheckCounts) {
  if (counts.total === 0) return t('prPage.noChecks');

  if (counts.failed > 0) {
    return counts.failed === counts.total
      ? t('reviewsView.allFailed')
      : t('reviewsView.someFailed');
  }
  if (counts.pending > 0) return t('prPage.checksPending');
  if (counts.successful === counts.total) return t('prPage.allChecksPassed');
  return t('reviewsView.checksComplete');
}

function checkOverviewTitleClass(state: CheckVisualState): string {
  switch (state) {
    case 'success':
      return 'text-success';
    case 'failure':
      return 'text-failure';
    case 'pending':
      return 'text-alert-ink';
    default:
      return 'text-ink';
  }
}

function showCheckCountSummary(counts: CheckCounts) {
  return counts.failed > 0 || counts.pending > 0;
}

const CHECK_RUN_STATE_LABELS = new Map<string, TranslationKey>([
  ['action_required', 'reviewsView.checkActionRequired'],
  ['cancelled', 'reviewsView.checkCancelled'],
  ['completed', 'reviewsView.checkCompleted'],
  ['failure', 'reviewsView.checkFailure'],
  ['in_progress', 'reviewsView.checkInProgress'],
  ['neutral', 'reviewsView.checkNeutral'],
  ['pending', 'reviewsView.checkPending'],
  ['queued', 'reviewsView.checkQueued'],
  ['requested', 'reviewsView.checkRequested'],
  ['skipped', 'reviewsView.checkSkipped'],
  ['stale', 'reviewsView.checkStale'],
  ['startup_failure', 'reviewsView.checkStartupFailure'],
  ['success', 'reviewsView.checkSuccess'],
  ['timed_out', 'reviewsView.checkTimedOut'],
  ['waiting', 'reviewsView.checkWaiting'],
]);

type CheckVisualState =
  | 'success'
  | 'failure'
  | 'pending'
  | 'running'
  | 'skipped'
  | 'none';

function checkState(entity: GithubPullRequestEntity): CheckVisualState {
  const counts = checkCounts(entity);
  if (counts.total === 0) return 'none';
  if (counts.failed > 0) return 'failure';
  if (counts.pending > 0) return 'pending';
  if (counts.successful === counts.total) return 'success';
  return 'pending';
}

function checkRunState(
  check: GithubPullRequestEntity['metadata']['checks'][number]
): CheckVisualState {
  if (check.conclusion === 'skipped') return 'skipped';

  if (checkFailed(check.conclusion)) return 'failure';

  if (!check.conclusion && !check.completedAt && check.status !== 'completed') {
    return 'pending';
  }

  if (check.conclusion === 'success') return 'success';

  return 'none';
}

function checkStatusText(
  check: GithubPullRequestEntity['metadata']['checks'][number]
) {
  const state = check.conclusion ?? check.status;
  const key = CHECK_RUN_STATE_LABELS.get(state);
  return key ? t(key) : state.replaceAll('_', ' ');
}

function formatDuration(milliseconds: number): string | undefined {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return undefined;

  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours >= 24)
    return t('reviewsView.daysHours', {
      days: Math.floor(hours / 24),
      hours: hours % 24,
    });

  if (hours > 0) return t('reviewsView.hoursMinutes', { hours, minutes });

  if (minutes > 0) return t('reviewsView.minutesSeconds', { minutes, seconds });

  return t('reviewsView.seconds', { seconds });
}

export function checkDurationText(
  check: GithubPullRequestEntity['metadata']['checks'][number],
  now: number
): string | undefined {
  if (check.conclusion === 'skipped' || !check.startedAt) return undefined;

  const started = Date.parse(check.startedAt);
  if (!Number.isFinite(started)) return undefined;

  if (check.status === 'completed' || check.conclusion || check.completedAt) {
    if (!check.completedAt) return undefined;

    const completed = Date.parse(check.completedAt);
    if (!Number.isFinite(completed)) return undefined;

    return formatDuration(completed - started);
  }

  // Queued/waiting runs can carry a creation timestamp, not an active start.
  if (check.status !== 'in_progress') return undefined;
  return formatDuration(now - started);
}

export function CheckStateIcon(props: {
  state: CheckVisualState;
  circle?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Running indicators animate by default; filter tabs use a static state marker. */
  animated?: boolean;
  class?: string;
}) {
  const iconSize = (normal: string) => {
    if (props.size === 'lg') return 'size-4.5';
    if (props.size === 'md') return 'size-4';
    if (props.size === 'sm') return 'size-3.5';
    if (props.size === 'xs') return 'size-3';
    return normal;
  };
  return (
    <span
      class={cn(
        'relative inline-flex shrink-0 items-center justify-center',
        props.class
      )}
    >
      <Show when={props.state === 'success'}>
        <Show
          when={props.circle}
          fallback={<Check class={cn(iconSize('size-3'), 'text-success')} />}
        >
          <CheckCircle class={cn(iconSize('size-5'), 'text-success')} />
        </Show>
      </Show>
      <Show when={props.state === 'failure'}>
        <Show
          when={props.circle}
          fallback={<X class={cn(iconSize('size-3'), 'text-failure')} />}
        >
          <XCircle class={cn(iconSize('size-5'), 'text-failure')} />
        </Show>
      </Show>
      <Show when={props.state === 'running'}>
        <Spinner
          decorative
          animated={props.animated}
          track="current"
          class={cn(iconSize('size-5'), 'text-alert-ink')}
        />
      </Show>
      <Show when={props.state === 'pending'}>
        <div class="relative size-full inline-flex items-center justify-center">
          <span
            class={cn(
              'size-4 rounded-full',
              props.circle && [
                'size-5',
                'animate-spin',
                'bg-[conic-gradient(from_0deg,var(--color-alert-ink)_0deg,var(--color-alert-ink)_60deg,rgb(from_var(--color-alert-ink)_r_g_b/0.2)_120deg,transparent_260deg,transparent_360deg)]',
                '[mask:radial-gradient(farthest-side,transparent_calc(100%-1.5px),#000_calc(100%-1.5px))]',
              ]
            )}
          />

          <span
            class={cn(
              'absolute rounded-full bg-alert-ink',
              props.circle ? 'size-2' : 'size-1.5'
            )}
          />
        </div>
      </Show>
      <Show when={props.state === 'skipped'}>
        <MinusCircle
          class={cn(iconSize('size-5'), 'text-ink-extra-muted/50')}
        />
      </Show>
      <Show when={props.state === 'none'}>
        <div
          class={cn(
            'relative inline-flex items-center justify-center',
            iconSize('size-4')
          )}
        >
          <span class="size-1.5 rounded-full bg-ink-muted/40" />
        </div>
      </Show>
    </span>
  );
}

function GithubPullRequestChecksPopover(props: {
  entity: GithubPullRequestEntity;
}) {
  const checks = () => props.entity.metadata.checks;
  const counts = () => checkCounts(props.entity);
  const [now, setNow] = createSignal(Date.now());

  onMount(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    onCleanup(() => clearInterval(interval));
  });

  return (
    <div class="w-full flex flex-col gap-0.5 text-left">
      <div class="flex items-start gap-2 py-2 pl-4 border-b border-b-edge">
        <CheckStateIcon
          state={checkState(props.entity)}
          size="md"
          class="mt-1"
        />
        <div class="flex min-w-0 flex-col">
          <div
            class={cn(
              'text-base font-semibold',
              checkOverviewTitleClass(checkState(props.entity))
            )}
          >
            {checkOverviewTitle(counts())}
          </div>
          <Show when={showCheckCountSummary(counts())}>
            <div class="max-w-sm text-xs text-ink-extra-muted tabular-nums">
              {t('prPage.checksBreakdown', {
                passed: counts().successful,
                failed: counts().failed,
                running: counts().pending,
                skipped: counts().skipped,
              })}
            </div>
          </Show>
        </div>
      </div>
      <div class="max-h-56 p-2 overflow-y-auto">
        <Show
          when={checks().length > 0}
          fallback={
            <div class="flex flex-col items-center gap-2 px-4 py-6 text-center">
              <CircleDashed class="size-6 text-ink-extra-muted" />
              <div class="flex flex-col gap-1">
                <div class="text-sm font-medium text-ink">
                  {t('reviewsView.noRuns')}
                </div>
                <div class="max-w-56 text-xs text-ink-extra-muted">
                  {t('reviewsView.noRunsDescription')}
                </div>
              </div>
            </div>
          }
        >
          <div class="flex flex-col gap-0.5">
            <For each={checks()}>
              {(check) => {
                const hasUrl = () => !!check.url;
                return (
                  <Dynamic
                    component={hasUrl() ? 'a' : 'button'}
                    type={!hasUrl() ? 'button' : undefined}
                    class={cn(
                      'group/check-card relative flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs font-medium outline-none',
                      hasUrl()
                        ? 'cursor-default hover:bg-active focus-visible:bg-ink/5'
                        : 'cursor-not-allowed opacity-50'
                    )}
                    href={check.url ? check.url : undefined}
                    disabled={!hasUrl() ? true : undefined}
                  >
                    <CheckStateIcon
                      state={checkRunState(check)}
                      circle={true}
                    />
                    <div class="min-w-0 flex flex-1 items-center gap-2">
                      <span class="truncate font-semibold text-ink">
                        {check.name}
                      </span>{' '}
                      <span class="shrink-0 text-ink-extra-muted/70">
                        {checkStatusText(check)}
                      </span>
                    </div>
                    <Show when={checkDurationText(check, now())}>
                      {(duration) => (
                        <span
                          class="min-w-[7ch] shrink-0 text-right tabular-nums text-ink-extra-muted/70"
                          title={
                            check.status === 'completed'
                              ? t('reviewsView.duration')
                              : t('reviewsView.elapsed')
                          }
                        >
                          {duration()}
                        </span>
                      )}
                    </Show>
                    <Layer depth={4}>
                      <span
                        class={cn(
                          'absolute right-1.5 top-1/2 z-10 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md border border-edge-muted bg-active text-ink-extra-muted opacity-0 shadow-sm',
                          hasUrl() && 'group-hover/check-card:opacity-100'
                        )}
                      >
                        <ArrowSquareOut class="size-3" />
                      </span>
                    </Layer>
                  </Dynamic>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}

export function GithubPullRequestChecksIndicator(props: {
  entity: GithubPullRequestEntity;
}) {
  return (
    <Popover placement="bottom-start" gutter={4} flip={true}>
      <Popover.Trigger
        as={Button}
        aria-label={checkOverviewTitle(checkCounts(props.entity))}
        type="button"
        variant="ghost"
        size="icon-sm"
        class="shrink-0"
        onClick={(event) => event.stopPropagation()}
      >
        <CheckStateIcon state={checkState(props.entity)} size="md" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          class="z-tool-tip max-w-[calc(100vw-32px)] min-w-80"
          onClick={(event) => event.stopPropagation()}
        >
          <Surface
            class="menu-surface flex items-stretch justify-start w-full"
            depth={3}
            hideBorder
          >
            <GithubPullRequestChecksPopover entity={props.entity} />
          </Surface>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}

export function GithubAuthorBadge(props: {
  entity: GithubPullRequestEntity;
  displayName?: string;
}) {
  const login = () =>
    props.entity.metadata.authorLogin?.replace(/\[bot\]$/, '');
  const name = () =>
    props.displayName || login() || t('reviewsView.githubUser');
  const avatarUrl = () => {
    const id = props.entity.metadata.authorId;
    if (id !== undefined)
      return `https://avatars.githubusercontent.com/u/${id}?s=48&v=4`;
    const githubLogin = login();
    return githubLogin
      ? `https://github.com/${encodeURIComponent(githubLogin)}.png?size=48`
      : undefined;
  };
  return (
    <span
      class="inline-flex min-w-0 items-center gap-1.5"
      title={t('reviewsView.authoredBy', { name: name() })}
    >
      <Show when={avatarUrl()}>
        {(url) => (
          <img
            src={url()}
            alt=""
            loading="lazy"
            class="size-4 shrink-0 rounded-full"
          />
        )}
      </Show>
      <span data-pill-text class="min-w-0 truncate">
        {name()}
      </span>
    </span>
  );
}
export function GithubPullRequestPills(props: {
  entity: GithubPullRequestEntity;
  authorDisplayName?: string;
}) {
  const additions = () => props.entity.metadata.additions;
  const deletions = () => props.entity.metadata.deletions;
  const largestChanges = () =>
    additions() > deletions() ? 'additions' : 'deletions';

  return (
    <>
      <Show
        when={
          props.entity.metadata.status === 'open' &&
          props.entity.metadata.hasConflicts
        }
      >
        <Pill
          class="text-failure"
          title={t('reviewsView.stageConflictsDescription')}
        >
          {t('reviewsView.stageConflicts')}
        </Pill>
      </Show>
      <Show
        when={
          props.entity.metadata.authorLogin || props.entity.metadata.authorId
        }
      >
        <Pill class="max-w-32 text-ink-muted">
          <GithubAuthorBadge
            entity={props.entity}
            displayName={props.authorDisplayName}
          />
        </Pill>
      </Show>
      <Pill class="tabular-nums">
        <span
          class={cn(
            'text-success/70 group-hover/entity:text-success font-normal',
            largestChanges() === 'additions' && 'font-semibold'
          )}
        >
          +{additions().toLocaleString(formatLocale())}
        </span>
        <span
          class={cn(
            'text-failure/70 group-hover/entity:text-failure font-normal',
            largestChanges() === 'deletions' && 'font-semibold'
          )}
        >
          −{deletions().toLocaleString(formatLocale())}
        </span>
      </Pill>
      <Pill class="text-ink-muted tabular-nums">
        <ChatCircle class="size-3 shrink-0" />
        {props.entity.metadata.comments.length.toLocaleString(formatLocale())}
      </Pill>
      <PrAgentSessionsChip url={props.entity.metadata.url} />
    </>
  );
}
