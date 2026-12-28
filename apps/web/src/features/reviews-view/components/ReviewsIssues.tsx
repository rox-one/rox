import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { thrownResultErrorHasCode } from '@core/util/result';
import { openExternalUrl } from '@core/util/url';
import EmptyStateNoFilterMatchGraphic from '@design/empty-state-no-filter-match.svg';
import { GithubLabelPills } from '@entity/components/GithubLabelPill';
import { formatTimestamp } from '@entity/utils/timestamp';
import ChatCircleIcon from '@icon/system/regular/chat-circle.svg';
import CheckCircleIcon from '@icon/system/regular/check-circle.svg';
import IssueIcon from '@icon/system/regular/record.svg';
import type { GithubLinkStatus } from '@queries/auth/github-link';
import type { GithubIssue } from '@service-auth/generated/schemas';
import { Button, EmptyStatePanel } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { For, Match, Show, Switch } from 'solid-js';
import {
  MAX_ISSUE_REPOSITORIES,
  type useGithubIssuesQuery,
} from '../queries/use-github-issues-query';
import { RepositoryPill } from './RepositoryPill';
import { ReviewsIdentityState } from './ReviewsEmptyState';

/** What to say about a search GitHub or Rox turned down. */
function issuesErrorText(error: unknown): string {
  if (thrownResultErrorHasCode(error, 'FORBIDDEN'))
    return t('reviewsView.issuesForbidden');
  // The shared GitHub handler's code for 502 and 503.
  if (thrownResultErrorHasCode(error, 'HTTP_ERROR'))
    return t('reviewsView.issuesThrottled');
  return t('reviewsView.issuesLoadError');
}

/** The link status an error reveals before the status read catches up. */
function linkStatusOf(error: unknown): GithubLinkStatus | undefined {
  if (thrownResultErrorHasCode(error, 'REAUTHENTICATION_REQUIRED'))
    return 'reauthentication_required';
  if (thrownResultErrorHasCode(error, 'NOT_FOUND')) return 'unlinked';
  return undefined;
}

function IssueRow(props: { issue: GithubIssue }) {
  const issue = () => props.issue;
  const closed = () => issue().state === 'closed';
  const state = () =>
    closed() ? t('reviewsView.issueClosed') : t('reviewsView.issueOpen');
  return (
    <a
      href={issue().url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${issue().title}, ${issue().owner}/${issue().repo}#${issue().number}, ${state()}, ${t('reviewsView.opensOnGithub')}`}
      class="flex min-h-12 min-w-0 items-start gap-3 rounded-md px-3 py-2 text-sm outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      onClick={(event) => {
        // The shells open links their own way; a new-tab click stays native.
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        openExternalUrl(issue().url);
      }}
    >
      <span class="mt-0.5 shrink-0" title={state()}>
        <Show
          when={closed()}
          fallback={<IssueIcon class="size-4 text-success" />}
        >
          <CheckCircleIcon class="size-4 text-ink-extra-muted" />
        </Show>
      </span>
      <span class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="line-clamp-2 min-w-0 break-words text-ink">
          {issue().title}
        </span>
        <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-extra-muted">
          <RepositoryPill owner={issue().owner} repo={issue().repo} />
          <span>#{issue().number}</span>
          <Show when={issue().authorLogin}>
            {(login) => <span class="ph-no-capture">{login()}</span>}
          </Show>
          <Show when={issue().assigneeLogins.length > 0}>
            <span class="ph-no-capture min-w-0 truncate">
              {t('reviewsView.issueAssignees', {
                logins: issue().assigneeLogins.join(', '),
              })}
            </span>
          </Show>
          <GithubLabelPills
            labels={issue().labels.map((label) => ({
              name: label.name,
              color: label.color ?? undefined,
            }))}
            class="flex-wrap"
          />
          <Show when={issue().comments > 0}>
            <span
              class="flex items-center gap-1"
              title={t('reviewsView.issueComments', {
                count: issue().comments,
              })}
            >
              <ChatCircleIcon class="size-3.5" />
              {issue().comments}
            </span>
          </Show>
        </span>
      </span>
      <time
        datetime={issue().updatedAt}
        title={t('reviewsView.issueUpdated', {
          date: formatTimestamp(issue().updatedAt),
        })}
        class="shrink-0 text-right text-xs font-medium text-ink-extra-muted"
      >
        {formatTimestamp(issue().updatedAt)}
      </time>
    </a>
  );
}

/** GitHub issues of the chosen repositories, or of every connected one. */
export function ReviewsIssues(props: {
  source: ReturnType<typeof useGithubIssuesQuery>;
  /** The repositories or the GitHub account are still being read. */
  isPreparing: boolean;
  githubAccountStatus?: GithubLinkStatus | 'error';
  /** How many repositories the issues should come from. */
  repositoryCount: number;
  /** The repositories could not be read, so none is not the answer. */
  repositoriesFailed: boolean;
  onRetryRepositories: () => void;
  /** Search or filters narrow the list. */
  narrowed: boolean;
  onClear: () => void;
  connect: { label: string; onClick: () => void };
  onConnectGithub: (reconnect: boolean) => void;
  onRetryGithub: () => void;
}) {
  const source = props.source;
  const accountStatus = () =>
    linkStatusOf(source.error()) ?? props.githubAccountStatus;
  const LoadError = (error: { text: string; retry: () => void }) => (
    <div
      role="alert"
      class="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-ink-muted"
    >
      <span>{error.text}</span>
      <Button variant="secondary" size="sm" onClick={error.retry}>
        {t('reviewsView.tryAgain')}
      </Button>
    </div>
  );
  return (
    <section
      aria-label={t('reviewsView.issues')}
      class="flex size-full min-h-0 flex-col"
    >
      <Switch>
        <Match when={props.isPreparing || source.isLoading()}>
          <Skeleton.Root
            label={t('reviewsView.loadingIssues')}
            class="min-h-0 flex-1 overflow-hidden px-2"
          >
            <For each={[0, 1, 2, 3, 4, 5, 6, 7]}>
              {() => <Skeleton.Row variant="entity" lines={2} width="3/5" />}
            </For>
          </Skeleton.Root>
        </Match>
        <Match when={accountStatus() !== 'linked'}>
          <ReviewsIdentityState
            tab="issues"
            githubAccountStatus={accountStatus()}
            onConnectGithub={props.onConnectGithub}
            onRetryGithub={props.onRetryGithub}
          />
        </Match>
        <Match when={props.repositoryCount === 0 && props.repositoriesFailed}>
          <LoadError
            text={t('reviewsView.repositoriesIncomplete')}
            retry={props.onRetryRepositories}
          />
        </Match>
        <Match when={props.repositoryCount === 0}>
          <EmptyStatePanel
            centered
            graphic={IssueIcon}
            graphicClass="size-20"
            title={t('reviewsView.noRepositories')}
            description={t('reviewsView.noRepositoriesDescription')}
            primaryAction={props.connect}
          />
        </Match>
        <Match when={source.issues().length === 0 && source.error()}>
          {(error) => (
            <LoadError
              text={issuesErrorText(error())}
              retry={() => fireAndForget(source.retry(), 'reviews-view.issues')}
            />
          )}
        </Match>
        <Match when={source.issues().length === 0 && props.narrowed}>
          <EmptyStatePanel
            centered
            graphic={EmptyStateNoFilterMatchGraphic}
            title={t('reviewsView.noIssuesMatch')}
            description={t('reviewsView.noIssuesMatchDescription')}
            primaryAction={{
              label: t('reviewsView.clearFilters'),
              onClick: props.onClear,
            }}
          />
        </Match>
        <Match when={source.issues().length === 0}>
          <EmptyStatePanel
            centered
            graphic={IssueIcon}
            graphicClass="size-20"
            title={t('reviewsView.noIssues')}
            description={t('reviewsView.noIssuesDescription')}
          />
        </Match>
        <Match when={true}>
          <div class="min-h-0 flex-1 overflow-auto px-2 pb-4">
            <Show when={props.repositoryCount > MAX_ISSUE_REPOSITORIES}>
              <p role="note" class="px-3 py-2 text-xs text-ink-muted">
                {t('reviewsView.issuesFirstRepositories', {
                  count: MAX_ISSUE_REPOSITORIES,
                })}
              </p>
            </Show>
            <ul>
              <For each={source.issues()}>
                {(issue) => (
                  <li>
                    <IssueRow issue={issue} />
                  </li>
                )}
              </For>
            </ul>
            <div class="flex flex-wrap items-center justify-center gap-3 p-3 text-xs text-ink-muted">
              <span role="status">
                {source.error()
                  ? t('reviewsView.moreIssuesLoadError')
                  : t('reviewsView.issuesTotal', {
                      shown: source.issues().length,
                      total: source.totalCount(),
                    })}
              </span>
              <Show when={source.hasMore()}>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={source.isLoadingMore()}
                  onClick={() =>
                    fireAndForget(source.loadMore(), 'reviews-view.issues')
                  }
                >
                  {source.error()
                    ? t('reviewsView.tryAgain')
                    : t('reviewsView.loadMorePullRequests')}
                </Button>
              </Show>
            </div>
          </div>
        </Match>
      </Switch>
    </section>
  );
}
