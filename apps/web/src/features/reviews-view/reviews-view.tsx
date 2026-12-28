import { SectionQuickBar } from '@app/components/app/section-quick-bar/SectionQuickBar';
import {
  SearchBar,
  useViewControlHotkeys,
  useViewShell,
  ViewBreadcrumbs,
  ViewShell,
  ViewSidebar,
  ViewSwitchTrigger,
} from '@app/components/view-shell';
import { CollectionPanes } from '@app/components/view-shell/CollectionPanes';
import { ListHeaderSearch } from '@app/components/view-shell/ListHeader';
import { ViewCreateMenu } from '@app/features/command/view-create-menu';
import { t } from '@app/lib/i18n';
import {
  createSearchParams,
  type SplitNavigateOptions,
  SplitRouter,
  useNavigate,
  useParams,
} from '@app/lib/split-router';
import { usePending } from '@app/observability/flow';
import {
  githubExternalUrl,
  tryOpenGithubPullRequestExternally,
} from '@app/preferences/github-pull-request-open';
import { reviewsPrRoute, reviewsSplitRoute } from '@app/routes/routes';
import { PR_ORIGIN_TOOLS } from '@block-pr/data/pr-origin';
import {
  prLinksTarget,
  usePrLinksQuery,
} from '@block-pr/queries/pr-links-query';
import { pullRequestGithubUrl } from '@block-pr/util/pr-github-url';
import { type PillTabItem, PillTabs } from '@components/app/mobile/PillTabs';
import { useSplitLayout } from '@components/app/split-layout/layout';
import type { SplitContent } from '@components/app/split-layout/layoutManager';
import { useSplitPanelOrThrow } from '@components/app/split-layout/layoutUtils';
import { SplitPanel } from '@components/app/split-panel';
import { useUserContext } from '@core/context/user';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { debouncedDependent } from '@core/util/debounce';
import { fireAndForget } from '@core/util/fireAndForget';
import {
  type GithubPullRequestEntity,
  ListEntityMetadataQueryProvider,
} from '@entity';
import { GithubLabelPill } from '@entity/components/GithubLabelPill';
import { useGithubLinkStatusQuery } from '@queries/auth/github-link';
import { readCachedPullRequest } from '@queries/storage/pr-mention';
import type { GithubIssueInvolvement } from '@service-auth/generated/schemas';
import { makePersisted } from '@solid-primitives/storage';
import { Button, EmptyStatePanel } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import {
  createEffect,
  createMemo,
  createRenderEffect,
  createSignal,
  type JSX,
  Match,
  on,
  onMount,
  Show,
  Suspense,
  Switch,
} from 'solid-js';
import { ReviewsBoard } from './components/ReviewsBoard';
import {
  activeReviewsFilterCount,
  ReviewsControls,
  ReviewsFilterDrawer,
} from './components/ReviewsControls';
import { ReviewsEmptyState } from './components/ReviewsEmptyState';
import { ReviewsFilterSummary } from './components/ReviewsFilterSummary';
import {
  ReviewsIssueControls,
  ReviewsIssueFilterDrawer,
} from './components/ReviewsIssueControls';
import { ReviewsIssues } from './components/ReviewsIssues';
import { ReviewsList } from './components/ReviewsList';
import { ReviewsSidebar } from './components/ReviewsSidebar';
import {
  getReviewsStatusTabs,
  ReviewsStatusTabs,
} from './components/ReviewsStatusTabs';
import { repositoryFullName } from './core/connected-repositories';
import { githubLinkStatusOf } from './core/github-link-error';
import {
  reviewsStatusTab,
  reviewsStatusTabSelection,
  showReviewsStatusTabs,
} from './core/reviews-status';
import { createConnectRepositories } from './primitives/create-connect-repositories';
import { createGithubConnect } from './primitives/create-github-connect';
import { createRepositorySelection } from './primitives/create-repository-selection';
import { createReviewsListController } from './primitives/create-reviews-list-controller';
import { useConnectedRepositories } from './queries/use-connected-repositories';
import {
  MAX_ISSUE_REPOSITORIES,
  useGithubIssuesQuery,
} from './queries/use-github-issues-query';
import { useReviewsFacetsQuery } from './queries/use-reviews-facets-query';
import { useReviewsMergeabilityQuery } from './queries/use-reviews-mergeability-query';
import { useReviewsQuery } from './queries/use-reviews-query';
import {
  applyReviewLinks,
  effectiveReviewsFilters,
  hasLinkFilters,
} from './reviews-filter';
import { reviewsHostedContent } from './reviews-hosted-content';
import { reviewsTabSearch, reviewsTabSearchCodec } from './reviews-tab-search';
import {
  DEFAULT_REVIEWS_FILTERS,
  REVIEWS_TABS,
  type ReviewsFilterId,
  type ReviewsFilterSelection,
  type ReviewsLayout,
  type ReviewsScope,
  type ReviewsSortId,
  type ReviewsStatusTabId,
  type ReviewsTab,
  scopeMatchesViewerGithubId,
} from './reviews-types';
import { ReviewsListHeader } from './views/ReviewsListHeader';
import { ReviewsListTopBar } from './views/ReviewsListTopBar';

const reviewTabTitle = (tab: ReviewsTab): string =>
  ({
    all: t('reviewsView.scopeAll'),
    authored: t('reviewsView.scopeAuthored'),
    assigned: t('reviewsView.scopeAssigned'),
    involving: t('reviewsView.scopeInvolving'),
    review_requests: t('reviewsView.scopeReviewRequests'),
    issues: t('reviewsView.issues'),
  })[tab];
const reviewTabs = (): PillTabItem<ReviewsTab>[] =>
  REVIEWS_TABS.map((tab) => ({ value: tab, label: reviewTabTitle(tab) }));
/** The board's status filter: open pull requests on their way, and merged ones. */
const BOARD_STATUSES = ['open', 'merged'];
/** How long typing pauses before the list asks the server for the search. */
const REVIEWS_SEARCH_DEBOUNCE_MS = 150;
/** Longer for issues: GitHub allows each person few searches a minute. */
const ISSUES_SEARCH_DEBOUNCE_MS = 400;

/** The status toggle above the list, for touch layouts and a hidden sidebar. */
function ReviewsHeaderStatusTabs(props: { children: JSX.Element }) {
  const shell = useViewShell();
  return (
    <Show
      when={
        isTouchDevice() ||
        shell.breakpoints.narrow?.() ||
        shell.aside.isCollapsed()
      }
    >
      <div class="mt-3 min-w-0 overflow-x-auto">{props.children}</div>
    </Show>
  );
}

function ReviewsRoot() {
  const panel = useSplitPanelOrThrow();
  const layout = useSplitLayout();
  createRenderEffect(() =>
    panel.handle.updateMeta?.({ splitPanelLayout: 'composable' })
  );
  const navigate = useNavigate();
  const params = useParams<{ foreignEntityId?: string }>();
  const [tabSearch] = createSearchParams(reviewsTabSearch);
  const tab = (): ReviewsTab => tabSearch.tab;
  const issuesTab = () => tab() === 'issues';
  // Pull requests aren't read on the issues tab, so any scope serves there.
  const scope = (): ReviewsScope => {
    const current = tab();
    return current === 'issues' ? 'all' : current;
  };
  const tabTitle = () => reviewTabTitle(tab());
  const [search, setSearch] = createSignal('');
  // The server searches, so the list and its empty state follow the text it
  // was last asked for rather than every keystroke.
  const searchedText = debouncedDependent(
    () => search().trim(),
    REVIEWS_SEARCH_DEBOUNCE_MS
  );
  const searchLabel = () =>
    issuesTab()
      ? t('reviewsView.searchIssues')
      : t('reviewsView.searchReviews');
  const [reviewsLayout, setReviewsLayout] = makePersisted(
    createSignal<ReviewsLayout>('list'),
    { name: 'reviews-layout' }
  );
  const boardVisible = () =>
    reviewsLayout() === 'board' && !isTouchDevice() && !issuesTab();
  const [sort, setSort] = createSignal<ReviewsSortId>('recently_updated');
  const [filters, setFilters] = createSignal<ReviewsFilterSelection>(
    DEFAULT_REVIEWS_FILTERS
  );
  const listVisible = () => !params.foreignEntityId;
  let focusSearch: (() => void) | undefined;
  useViewControlHotkeys({
    scopeId: panel.splitHotkeyScope,
    enabled: () => panel.isPanelActive() && listVisible() && !isTouchDevice(),
    search: {
      description: t('reviewsView.searchScopeDescription'),
      run: () => {
        focusSearch?.();
        return true;
      },
    },
  });
  const viewer = useUserContext();
  // The sidebar connects repositories beside an open pull request too.
  const githubLink = useGithubLinkStatusQuery();
  const authorLogin = () =>
    githubLink.isPending ? undefined : githubLink.data?.username;
  const authorId = () =>
    githubLink.isPending ? undefined : githubLink.data?.userId;
  const facets = useReviewsFacetsQuery();
  const connected = useConnectedRepositories(facets);
  const repositories = createRepositorySelection(connected, viewer.userId);
  const repositoryChosen = () => repositories.ids().length > 0;
  /** The numeric ids the server filters pull requests by. */
  const repositoryIds = createMemo(() =>
    repositories
      .repositories()
      .flatMap((repository) => repository.repositoryIds)
  );
  // No filter would show every repository, so a choice without stored pull
  // requests shows none instead of asking.
  const withoutPullRequests = () =>
    repositoryChosen() && repositoryIds().length === 0;
  const activeFilters = () => {
    const effective = {
      ...effectiveReviewsFilters(filters(), Boolean(authorId())),
      repository: repositoryIds(),
    };
    // The board lays pull requests out by status itself.
    return boardVisible()
      ? { ...effective, status: BOARD_STATUSES }
      : effective;
  };
  const listEnabled = () =>
    listVisible() &&
    !issuesTab() &&
    !withoutPullRequests() &&
    (!scopeMatchesViewerGithubId(scope()) || Boolean(authorId()));
  const query = useReviewsQuery(
    sort,
    () => ({
      scope: scope(),
      filters: activeFilters(),
      viewerGithubUserId: authorId(),
      search: searchedText(),
    }),
    listEnabled
  );
  // While a choice has no known ids, the query still holds the last answer for
  // every repository, which must not stand in for the chosen ones.
  const source: typeof query = {
    ...query,
    reviews: () => (withoutPullRequests() ? [] : query.reviews()),
    isLoading: () =>
      withoutPullRequests() ? facets.query.isLoading : query.isLoading(),
    error: () =>
      withoutPullRequests() ? (facets.query.error ?? undefined) : query.error(),
    pageError: () => (withoutPullRequests() ? null : query.pageError()),
    hasMore: () => !withoutPullRequests() && query.hasMore(),
  };
  usePending('reviews.items', source.isLoading);
  const changeFilter = (
    group: ReviewsFilterId,
    id: string,
    selected: boolean
  ) => {
    if (group === 'repository') {
      repositories.change(id, selected);
      return;
    }
    setFilters((current) => {
      const ids = current[group];
      if (selected === ids.includes(id)) return current;
      return {
        ...current,
        [group]: selected ? [...ids, id] : ids.filter((value) => value !== id),
      };
    });
  };
  const [issueStatus, setIssueStatus] =
    createSignal<ReviewsStatusTabId>('open');
  const [involvement, setInvolvement] =
    createSignal<GithubIssueInvolvement>('any');
  const resetFilters = () => {
    setFilters(DEFAULT_REVIEWS_FILTERS);
    setInvolvement('any');
  };
  const clearFilters = () => {
    resetFilters();
    repositories.clear();
  };
  const statusTab = () => reviewsStatusTab(filters().status);
  const selectStatusTab = (status: ReviewsStatusTabId) =>
    setFilters((current) => ({
      ...current,
      status: reviewsStatusTabSelection(status),
    }));
  const statusToggle = () => {
    if (issuesTab())
      return {
        value: issueStatus(),
        onChange: setIssueStatus,
        subject: 'issues' as const,
      };
    return !boardVisible() && showReviewsStatusTabs(filters().status)
      ? {
          value: statusTab(),
          onChange: selectStatusTab,
          subject: 'pull_requests' as const,
        }
      : undefined;
  };
  const clearSearch = () => setSearch('');
  const searchForTab = (tab: ReviewsTab) => ({
    [reviewsTabSearch.namespace]: reviewsTabSearchCodec.serialize({ tab }),
  });
  const openList = (options?: Pick<SplitNavigateOptions, 'replace'>) => {
    fireAndForget(
      navigate(
        { route: reviewsSplitRoute, params: {} },
        { search: searchForTab(tab()), ...options }
      ),
      'reviews-view'
    );
  };
  const selectTab = (next: ReviewsTab) =>
    navigate(
      { route: reviewsSplitRoute, params: {} },
      { search: searchForTab(next) }
    );
  const openReview = (
    foreignEntityId: string,
    newSplit: boolean,
    options?: { url?: string; forceInApp?: boolean }
  ) => {
    if (!options?.forceInApp) {
      const url =
        githubExternalUrl(options?.url) ??
        githubExternalUrl(
          source.reviews().find((review) => review.id === foreignEntityId)
            ?.metadata.url
        ) ??
        githubExternalUrl(
          pullRequestGithubUrl(
            readCachedPullRequest({ id: foreignEntityId }) ?? undefined
          )
        );
      if (tryOpenGithubPullRequestExternally(url)) {
        return;
      }
    }
    if (newSplit) {
      const tabSearchParams = reviewsTabSearchCodec.serialize({ tab: tab() });
      const content = reviewsHostedContent(
        { type: 'pr', id: foreignEntityId },
        tabSearchParams
          ? { [reviewsTabSearch.namespace]: tabSearchParams }
          : undefined
      );
      if (content)
        layout.openWithSplit(content, {
          preferNewSplit: true,
          // List and detail share the Reviews shell component identity.
          allowDuplicate: true,
        });
      return;
    }
    fireAndForget(
      navigate(
        { route: reviewsPrRoute, params: { foreignEntityId } },
        { search: searchForTab(tab()) }
      ),
      'reviews-view'
    );
  };
  const links = usePrLinksQuery(() =>
    source.reviews().map((review) => prLinksTarget(review.metadata))
  );
  const linksFor = (review: GithubPullRequestEntity) =>
    links.linksFor(prLinksTarget(review.metadata).url);
  const reviews = createMemo(() =>
    applyReviewLinks(source.reviews(), linksFor, activeFilters(), sort())
  );
  // Link filters cannot match rows before their links arrive, so an empty
  // result waits for them instead of claiming nothing matches.
  // A failed link batch can hide every row under a link filter, so the list
  // then reports it with a retry instead of an empty result.
  const linkFilterFailed = () =>
    hasLinkFilters(activeFilters()) && links.isError();
  const listSource = {
    ...source,
    isLoading: () =>
      source.isLoading() ||
      (hasLinkFilters(activeFilters()) &&
        links.isLoading() &&
        reviews().length === 0),
    error: () =>
      source.error() ??
      (linkFilterFailed() && reviews().length === 0
        ? new Error(t('reviewsView.linksLoadError'))
        : undefined),
    retry: async () => {
      if (withoutPullRequests()) {
        await facets.query.refetch();
        return;
      }
      if (links.isError()) fireAndForget(links.retry(), 'reviews-view');
      await source.retry();
    },
  };
  const openLink = (content: SplitContent, newSplit: boolean) =>
    layout.openWithSplit(content, { preferNewSplit: newSplit });
  const listController = createReviewsListController(reviews, openReview);
  // Conflicts are read live, and only for the open pull requests on the board.
  const mergeability = useReviewsMergeabilityQuery(
    () =>
      boardVisible()
        ? source
            .reviews()
            .map((review) => review.metadata)
            .filter((pullRequest) => pullRequest.status === 'open')
        : [],
    boardVisible
  );
  const loadMore = async () => {
    if (source.isLoadingMore() || !source.hasMore()) return;
    try {
      await source.loadMore();
    } catch {
      // The query owns the page error; the board keeps its Load more button.
    }
  };
  // Tools the loaded pull requests were started from, in the filter menu's order.
  const agents = createMemo(() => {
    const found = new Set(
      source.reviews().flatMap((review) => linksFor(review)?.origin?.tool ?? [])
    );
    return PR_ORIGIN_TOOLS.filter((tool) => found.has(tool));
  });
  const selectAgents = (tools: string[]) => {
    setFilters((current) => ({ ...current, origin: tools }));
    if (!listVisible()) openList();
  };
  const selectLabels = (labels: string[]) => {
    setFilters((current) => ({ ...current, label: labels }));
    if (!listVisible()) openList();
  };
  const selectRepositories = (ids: string[]) => {
    repositories.select(ids);
    if (!listVisible()) openList();
  };
  const repositoryOptions = createMemo(() =>
    connected.repositories().map((repository) => ({
      id: repository.id,
      label: repositoryFullName(repository),
    }))
  );
  const controls = () => ({
    sort: sort(),
    onSortChange: setSort,
    repositories: repositoryOptions(),
    authors: facets.authors(),
    assignees: facets.assignees(),
    labels: facets.labels().map((label) => ({
      id: label.name,
      label: label.name,
      content: () => <GithubLabelPill name={label.name} color={label.color} />,
    })),
    hasGithubIdentity: Boolean(authorId()),
    // The board's columns are its status, so Status neither shows nor counts.
    hideStatus: boardVisible(),
    selected: {
      ...activeFilters(),
      repository: repositories.ids(),
      ...(boardVisible() ? { status: [] } : {}),
    },
    onFilterChange: changeFilter,
    onClearFilters: clearFilters,
  });
  const connectGithub = createGithubConnect();
  const githubAccountStatus = () => {
    if (githubLink.isError) return 'error' as const;
    return githubLink.isPending ? undefined : githubLink.data?.status;
  };
  const connectRepositories = createConnectRepositories(githubAccountStatus);
  // Issues come from the chosen repositories, or from all of them once the
  // whole list is known, so a half-read list doesn't search twice.
  const issueRepositories = () =>
    repositoryChosen() ? repositories.repositories() : connected.repositories();
  const issuesPreparing = () =>
    githubLink.isPending ||
    (connected.isLoading() &&
      (!repositoryChosen() || issueRepositories().length === 0));
  const issueText = debouncedDependent(
    () => search().trim(),
    ISSUES_SEARCH_DEBOUNCE_MS
  );
  const issues = useGithubIssuesQuery(
    () => ({
      repositories: issueRepositories()
        .slice(0, MAX_ISSUE_REPOSITORIES)
        .map(({ owner, name }) => ({ owner, repo: name })),
      state: issueStatus(),
      involvement: involvement(),
      text: issueText() || undefined,
    }),
    () =>
      listVisible() &&
      issuesTab() &&
      githubAccountStatus() === 'linked' &&
      !issuesPreparing() &&
      issueRepositories().length > 0
  );
  usePending('reviews.issues', issues.isLoading);
  // A search GitHub refused for the account itself says so until it runs
  // again, which nothing else asks for once the account is connected anew.
  createEffect(
    on(
      () => githubLink.dataUpdatedAt,
      () => {
        if (
          githubAccountStatus() === 'linked' &&
          githubLinkStatusOf(issues.error())
        )
          fireAndForget(issues.retry(), 'reviews-view.issues');
      },
      { defer: true }
    )
  );
  const issueControls = () => ({
    repositories: repositoryOptions(),
    selectedRepositories: repositories.ids(),
    onRepositoryChange: repositories.change,
    involvement: involvement(),
    onInvolvementChange: setInvolvement,
    onClearFilters: clearFilters,
  });
  const missingIdentity = () =>
    scopeMatchesViewerGithubId(scope()) && !authorId();
  // Status is the board's columns and the list's own toggle; past those, the
  // filters the viewer chose.
  const extraFilterCount = () =>
    activeReviewsFilterCount({
      ...activeFilters(),
      status: [],
      repository: [],
    }) + (!boardVisible() && !showReviewsStatusTabs(filters().status) ? 1 : 0);
  const nothingToShow = () => missingIdentity() || reviews().length === 0;
  const hasFilters = () =>
    repositoryChosen() ||
    (boardVisible()
      ? extraFilterCount() > 0
      : activeReviewsFilterCount(activeFilters()) >
        (statusTab() === 'open' ? 1 : 0));
  /**
   * The list itself asks to connect GitHub, so the sidebar needn't. An error,
   * a page left to load, and a search or filter in a scope that isn't the
   * viewer's own say something else in its place.
   */
  const connectShown = () => {
    const status = githubAccountStatus();
    if (issuesTab()) return status !== 'linked' && status !== undefined;
    return (
      (status === 'unlinked' || status === 'reauthentication_required') &&
      !listSource.isLoading() &&
      !listSource.error() &&
      (missingIdentity() ||
        (reviews().length === 0 &&
          !source.hasMore() &&
          (scope() === 'involving' || (!searchedText() && !hasFilters()))))
    );
  };
  const emptyState = {
    onClearFilters: clearFilters,
    onClearSearch: clearSearch,
    onConnectGithub: (reconnect: boolean) =>
      fireAndForget(connectGithub(reconnect), 'reviews-view.github'),
    onRetryGithub: () => fireAndForget(githubLink.refetch(), 'reviews-view'),
  };
  const clearAll = () => {
    clearFilters();
    clearSearch();
  };
  let summary: HTMLDivElement | undefined;
  // A card promises one view, so filters left from before don't narrow it, and
  // focus lands on the line that names what shows now. The repositories stay:
  // they say where the viewer works, and the line names them.
  const openQuickView = async (next: ReviewsScope) => {
    resetFilters();
    clearSearch();
    await selectTab(next);
    summary?.focus();
  };
  const summaryRepositories = () => {
    if (!repositoryChosen()) return t('reviewsView.allRepositories');
    return (
      repositories.singleName() ??
      t('reviewsView.chosenRepositories', { count: repositories.ids().length })
    );
  };
  const summaryStatus = () => {
    if (boardVisible()) return t('reviewsView.summaryBoardStatus');
    const status = statusToggle();
    if (!status || status.value === 'all') return undefined;
    return getReviewsStatusTabs(status.subject).find(
      (option) => option.value === status.value
    )?.label;
  };
  const list = () => (
    <>
      <Show
        when={isTouchDevice()}
        fallback={
          <ReviewsListHeader
            scope={
              <ViewBreadcrumbs.Outlet
                aria-label={t('reviewsView.reviewLocation')}
              />
            }
            status={statusToggle()}
          >
            <Show
              when={!issuesTab()}
              fallback={<ReviewsIssueControls {...issueControls()} />}
            >
              <ReviewsControls
                {...controls()}
                layout={reviewsLayout()}
                onLayoutChange={setReviewsLayout}
              />
            </Show>
            <ViewCreateMenu presentation="toolbar" />
            <ListHeaderSearch
              label={searchLabel()}
              value={search()}
              onValueChange={setSearch}
              focusResults={() => panel.panelRef()?.focus()}
              registerFocus={(focus) => (focusSearch = focus)}
            />
          </ReviewsListHeader>
        }
      >
        <ReviewsListTopBar />
        <ViewShell.Header>
          <div class="flex min-w-0 flex-col gap-3">
            <div class="flex h-10 min-w-0 flex-1 items-center gap-2">
              <PillTabs
                scrollable
                leading={
                  <ViewSidebar.Toggle action="expand" presentation="pill" />
                }
                items={reviewTabs()}
                value={tab()}
                onChange={selectTab}
              />
              <Show
                when={!issuesTab()}
                fallback={<ReviewsIssueFilterDrawer {...issueControls()} />}
              >
                <ReviewsFilterDrawer {...controls()} />
              </Show>
            </div>
            <SearchBar
              label={searchLabel()}
              value={search()}
              onValueChange={setSearch}
              placeholder={searchLabel()}
            />
          </div>
          {/* The sidebar holds the toggle; without one it sits above the list. */}
          <Show when={statusToggle()}>
            {(status) => (
              <ReviewsHeaderStatusTabs>
                <ReviewsStatusTabs
                  value={status().value}
                  onChange={status().onChange}
                  subject={status().subject}
                  class="h-auto max-w-sm"
                />
              </ReviewsHeaderStatusTabs>
            )}
          </Show>
        </ViewShell.Header>
      </Show>
      <ViewShell.Content class="flex flex-col">
        <SectionQuickBar
          sectionId="reviews"
          class="shrink-0"
          actions={{
            'filter-pending': () =>
              fireAndForget(openQuickView('review_requests'), 'reviews-view'),
            'filter-mine': () =>
              fireAndForget(openQuickView('authored'), 'reviews-view'),
          }}
        />
        <ReviewsFilterSummary
          ref={(element) => (summary = element)}
          scope={tabTitle()}
          repositories={summaryRepositories()}
          repositoriesChosen={repositoryChosen()}
          status={summaryStatus()}
          filterCount={
            issuesTab() ? Number(involvement() !== 'any') : extraFilterCount()
          }
          search={search()}
          onClear={clearAll}
        />
        <Switch
          fallback={
            <ReviewsList
              list={listController}
              source={listSource}
              links={{
                linksFor,
                companyName: links.companyName,
                onOpen: openLink,
              }}
              scope={scope()}
              sort={sort()}
              authorLogin={authorLogin()}
              authorId={authorId()}
              viewerName={viewer.userInfo()?.name ?? undefined}
              githubIdentityLoading={githubLink.isPending}
              githubAccountStatus={githubAccountStatus()}
              search={searchedText()}
              fillViewport={hasLinkFilters(activeFilters())}
              hasFilters={hasFilters()}
              {...emptyState}
              onOpen={openReview}
            />
          }
        >
          <Match when={issuesTab()}>
            <ReviewsIssues
              source={issues}
              isPreparing={issuesPreparing()}
              githubAccountStatus={githubAccountStatus()}
              repositoryCount={issueRepositories().length}
              repositoriesFailed={connected.isError()}
              onRetryRepositories={connected.retry}
              narrowed={
                repositoryChosen() ||
                involvement() !== 'any' ||
                issueStatus() !== 'all' ||
                Boolean(issueText())
              }
              onClear={() => {
                clearAll();
                setIssueStatus('all');
              }}
              connect={{
                label: connectRepositories.label(),
                onClick: connectRepositories.run,
              }}
              onConnectGithub={emptyState.onConnectGithub}
              onRetryGithub={emptyState.onRetryGithub}
            />
          </Match>
          <Match when={boardVisible()}>
            <Switch>
              <Match
                when={
                  listSource.isLoading() ||
                  (missingIdentity() && githubLink.isPending)
                }
              >
                <Skeleton.Board
                  label={t('reviewsView.loadingPullRequests')}
                  class="size-full"
                />
              </Match>
              <Match when={listSource.error()}>
                <div
                  role="alert"
                  class="flex size-full flex-col items-center justify-center gap-3 text-sm text-ink-muted"
                >
                  <span>{t('reviewsView.reviewsLoadError')}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      fireAndForget(listSource.retry(), 'reviews-view')
                    }
                  >
                    {t('reviewsView.tryAgain')}
                  </Button>
                </div>
              </Match>
              <Match
                when={nothingToShow() && !missingIdentity() && source.hasMore()}
              >
                <EmptyStatePanel
                  centered
                  title={t('reviewsView.boardNoneLoaded')}
                  description={
                    source.pageError()
                      ? t('reviewsView.boardLoadMoreError')
                      : t('reviewsView.boardNoneLoadedDescription')
                  }
                  primaryAction={{
                    label: source.isLoadingMore()
                      ? t('reviewsView.searchingMorePullRequests')
                      : t('reviewsView.loadMorePullRequests'),
                    onClick: () => fireAndForget(loadMore(), 'reviews-view'),
                  }}
                />
              </Match>
              <Match when={nothingToShow()}>
                <ReviewsEmptyState
                  scope={scope()}
                  search={search()}
                  hasFilters={hasFilters()}
                  hasAuthorIdentity={Boolean(authorId())}
                  githubAccountStatus={githubAccountStatus()}
                  {...emptyState}
                />
              </Match>
              <Match when={true}>
                <ReviewsBoard
                  reviews={reviews()}
                  mergeability={mergeability.mergeability}
                  links={{
                    linksFor,
                    companyName: links.companyName,
                    onOpen: openLink,
                  }}
                  scope={JSON.stringify([
                    scope(),
                    activeFilters(),
                    searchedText(),
                  ])}
                  hasMore={source.hasMore()}
                  isLoadingMore={source.isLoadingMore()}
                  loadMoreFailed={Boolean(source.pageError())}
                  onLoadMore={() => fireAndForget(loadMore(), 'reviews-view')}
                  onOpen={openReview}
                />
              </Match>
            </Switch>
          </Match>
        </Switch>
      </ViewShell.Content>
    </>
  );

  onMount(() => panel.handle.setDisplayName(t('reviewsView.reviewsTitle')));
  return (
    <ViewBreadcrumbs.Root
      value={
        params.foreignEntityId ? `pr:${params.foreignEntityId}` : 'reviews-view'
      }
      onChange={(next) => {
        if (next === 'reviews-view') openList();
      }}
    >
      <ViewBreadcrumbs.Item
        value="reviews-view"
        order={0}
        metadata={{ type: 'reviews' }}
      >
        {(item) => {
          const button = () => (
            <ViewBreadcrumbs.ReturnButton
              isActive={item.isActive()}
              onClick={item.onSelect}
              tooltip={tabTitle()}
            >
              {tabTitle()}
            </ViewBreadcrumbs.ReturnButton>
          );
          // At the list itself the name switches views; deeper, it returns here.
          return (
            <Show when={item.isActive()} fallback={button()}>
              <ViewSwitchTrigger fallback={button()}>
                {tabTitle()}
              </ViewSwitchTrigger>
            </Show>
          );
        }}
      </ViewBreadcrumbs.Item>
      <SplitPanel.Root>
        <SplitPanel.Body>
          <ViewShell.Root
            contentLayout="collection"
            asidePreferenceKey="reviews"
            resizable
            aside={{ preserveDuringResize: false }}
            main={{ preferredWidth: 640 }}
          >
            <ViewShell.Aside>
              <ReviewsSidebar
                status={statusToggle()}
                search={search()}
                searchLabel={searchLabel()}
                onSearchChange={setSearch}
                tab={tab()}
                onTabChange={selectTab}
                repositories={{
                  repositories: connected.repositories(),
                  selected: repositories.ids(),
                  onSelectedChange: selectRepositories,
                  incomplete: connected.isError(),
                  onRetry: connected.retry,
                  connect:
                    listVisible() && connectShown()
                      ? undefined
                      : {
                          label: connectRepositories.label(),
                          onClick: connectRepositories.run,
                        },
                }}
                // Labels and agents belong to pull requests.
                labels={issuesTab() ? [] : facets.labels()}
                activeLabels={filters().label}
                onActiveLabelsChange={selectLabels}
                agents={issuesTab() ? [] : agents()}
                activeAgents={filters().origin}
                onActiveAgentsChange={selectAgents}
                onOpenReview={openReview}
                activeForeignEntityId={params.foreignEntityId}
              />
            </ViewShell.Aside>
            <CollectionPanes
              hasDetail={!!params.foreignEntityId}
              list={list()}
              onBack={() => openList({ replace: true })}
              returnToList={() => openList({ replace: true })}
            >
              <Suspense
                fallback={
                  <Skeleton.List
                    label={t('reviewsView.loadingReviews')}
                    variant="entity"
                    class="size-full px-2"
                  />
                }
              >
                <SplitRouter.Outlet />
              </Suspense>
            </CollectionPanes>
          </ViewShell.Root>
        </SplitPanel.Body>
      </SplitPanel.Root>
    </ViewBreadcrumbs.Root>
  );
}

export function ReviewsView() {
  return (
    <ListEntityMetadataQueryProvider>
      <ReviewsRoot />
    </ListEntityMetadataQueryProvider>
  );
}
