import { expect, type Page, type Route, test } from '@playwright/test';
import type {
  GithubIssue,
  SearchGithubIssuesRequest,
} from '../../src/lib/service-clients/service-auth/generated/schemas';

const NAMES = ['acme/web', 'acme/api', 'globex/site'];

const issue = (name: string, number: number, title: string): GithubIssue => {
  const [owner = '', repo = ''] = name.split('/');
  return {
    owner,
    repo,
    number,
    title,
    state: 'open',
    url: `https://github.com/${name}/issues/${number}`,
    authorLogin: 'octocat',
    assigneeLogins: [],
    labels: [{ name: 'bug', color: 'd73a4a' }],
    comments: 2,
    createdAt: '2026-01-02T10:00:00Z',
    updatedAt: '2026-01-03T10:00:00Z',
  };
};
const ISSUES = [
  issue('acme/web', 12, 'Menu closes too early'),
  issue('acme/api', 7, 'Slow answers'),
  issue('globex/site', 3, 'Broken link in the footer'),
];

type Options = {
  /** The answer of the issue search; the fixture's issues by default. */
  issuesStatus?: number;
  /** Whether the list of reachable repositories can be read. */
  repositoriesFail?: boolean;
  linkStatus?: number;
};

/** Serves the view's reads and records every issue search. */
async function openReviews(page: Page, options: Options = {}) {
  const searches: SearchGithubIssuesRequest[] = [];
  const state = { ...options };
  await page.addInitScript(() => localStorage.setItem('macro:login', 'true'));
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('**/*', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() !== 'fetch' && request.resourceType() !== 'xhr')
      return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    if (url.pathname.endsWith('/user/legacy_user_permissions'))
      return route.fulfill({
        json: {
          userId: 'macro|tester@example.test',
          email: 'tester@example.test',
          permissions: [],
          tutorialComplete: true,
        },
      });
    if (url.pathname.endsWith('/link/github/status'))
      return route.fulfill(
        state.linkStatus
          ? { status: state.linkStatus, json: {} }
          : { json: { username: 'octocat', userId: '1' } }
      );
    if (url.pathname.endsWith('/agent-repositories'))
      return route.fulfill(
        state.repositoriesFail
          ? { status: 403, json: {} }
          : {
              json: {
                repositories: NAMES.map((name) => ({
                  url: `https://github.com/${name}`,
                  defaultBranch: 'main',
                })),
              },
            }
      );
    if (url.pathname.endsWith('/github_pull_requests/facets'))
      return route.fulfill({
        json: {
          repositories: [{ repositoryId: '1', repository: 'acme/web' }],
          authors: [],
          assignees: [],
          labels: [],
        },
      });
    if (url.pathname.endsWith('/github_issues/search')) {
      const search: SearchGithubIssuesRequest = request.postDataJSON();
      searches.push(search);
      if (state.issuesStatus)
        return route.fulfill({ status: state.issuesStatus, json: {} });
      const names = search.repositories.map(
        ({ owner, repo }) => `${owner}/${repo}`
      );
      const issues = ISSUES.filter((found) =>
        names.includes(`${found.owner}/${found.repo}`)
      );
      return route.fulfill({
        json: { issues, totalCount: issues.length, nextPage: null },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tests/functional/reviews-repositories/index.html', {
    waitUntil: 'commit',
  });
  await page
    .getByRole('navigation', { name: 'Pull request views' })
    .getByRole('button', { name: 'GitHub issues' })
    .click();
  return { searches, state };
}

const repositories = (page: Page) =>
  page.getByRole('navigation', { name: 'Repositories' });
const issues = (page: Page) =>
  page.getByRole('region', { name: 'GitHub issues' }).getByRole('link');

test('shows the issues of every repository, of one, and of all again', async ({
  page,
}) => {
  const { searches } = await openReviews(page);
  await expect(issues(page)).toHaveCount(3);
  // A row says which repository it belongs to.
  await expect(issues(page).first()).toContainText('web');
  await expect(repositories(page).getByRole('button')).toHaveText([
    'All repositories',
    /^api\s*acme$/,
    /^web\s*acme$/,
    /^site\s*globex$/,
    'Connect repositories',
  ]);

  await repositories(page).getByRole('button', { name: 'acme/api' }).click();
  await expect(issues(page)).toHaveCount(1);
  await expect(issues(page)).toContainText('Slow answers');
  expect(searches.at(-1)?.repositories).toEqual([
    { owner: 'acme', repo: 'api' },
  ]);

  await repositories(page)
    .getByRole('button', { name: 'All repositories' })
    .click();
  await expect(issues(page)).toHaveCount(3);
});

test('keeps the chosen repository after a reload', async ({ page }) => {
  await openReviews(page);
  await repositories(page).getByRole('button', { name: 'globex/site' }).click();
  await expect(issues(page)).toHaveCount(1);

  await page.reload();
  await page.getByRole('button', { name: 'GitHub issues' }).first().click();
  await expect(issues(page)).toHaveCount(1);
  await expect(issues(page)).toContainText('Broken link in the footer');
});

test('says which repositories could not be read and still shows the rest', async ({
  page,
}) => {
  const { state } = await openReviews(page, { repositoriesFail: true });
  await expect(
    page.getByText('Some repositories could not be loaded.')
  ).toBeVisible();
  await expect(issues(page)).toHaveCount(1);

  state.repositoriesFail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(issues(page)).toHaveCount(3);
});

test('offers another try when GitHub refuses the search', async ({ page }) => {
  const { state } = await openReviews(page, { issuesStatus: 503 });
  await expect(page.getByRole('alert')).toContainText('GitHub is limiting');

  state.issuesStatus = undefined;
  await page.getByRole('alert').getByRole('button').click();
  await expect(issues(page)).toHaveCount(3);
});

test('asks to connect GitHub instead of searching without an account', async ({
  page,
}) => {
  const { searches } = await openReviews(page, { linkStatus: 404 });
  await expect(
    page.getByRole('button', { name: 'Connect GitHub' })
  ).toHaveCount(1);
  expect(searches).toEqual([]);
});
