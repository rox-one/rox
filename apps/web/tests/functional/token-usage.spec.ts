import { expect, type Page, test } from '@playwright/test';

const fixture = '/tests/functional/token-usage/index.html';
const NOW = '2026-12-28T12:30:00Z';

const NONE = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  audioMs: 0,
  costNanoUsd: 0,
  browserCostNanoUsd: 0,
  unpricedCalls: 0,
  ownKeyCalls: 0,
};
const CHAT = {
  ...NONE,
  calls: 10,
  inputTokens: 250_000,
  outputTokens: 50_000,
  cachedTokens: 100_000,
  costNanoUsd: 1_500_000_000,
};
const AGENTS = {
  ...NONE,
  calls: 20,
  inputTokens: 600_000,
  outputTokens: 100_000,
  costNanoUsd: 3_000_000_000,
};
const TOTAL = {
  ...NONE,
  calls: 30,
  inputTokens: 850_000,
  outputTokens: 150_000,
  cachedTokens: 100_000,
  costNanoUsd: 4_500_000_000,
};
const RESOURCES = [
  { resource: { feature: 'agent_session', model: 'model-a' }, used: AGENTS },
  { resource: { feature: 'chat', model: 'model-b' }, used: CHAT },
];

const SINCE: Record<string, string> = {
  '24h': '2026-12-27T12:30:00Z',
  '7d': '2026-12-21T12:30:00Z',
  '30d': '2026-11-28T12:30:00Z',
};

function own(window: string) {
  const hourly = window === '24h';
  return {
    window,
    step: hourly ? 'hour' : 'day',
    since: SINCE[window],
    readAt: NOW,
    used: {
      total: TOTAL,
      steps: [
        {
          start: hourly ? '2026-12-27T20:00:00Z' : '2026-12-24T00:00:00Z',
          used: CHAT,
        },
        {
          start: hourly ? '2026-12-28T09:00:00Z' : '2026-12-27T00:00:00Z',
          used: AGENTS,
        },
      ],
      resources: RESOURCES,
    },
  };
}
const team = (window: string) => ({
  ...own(window),
  recordedSince: '2026-01-01T00:00:00Z',
  members: [
    { userId: 'macro|boris@example.test', seat: 'former', used: AGENTS },
    { userId: 'macro|anna@example.test', seat: 'current', used: CHAT },
  ],
});
const EMPTY = { total: NONE, steps: [], resources: [] };

type Site = {
  me: { status: number; json: object };
  profile?: object;
};
const SIGNED_OUT: Site = { me: { status: 401, json: {} } };
const SIGNED_IN: Site = {
  me: { status: 200, json: { user: { handle: 'anna', role: 'user' } } },
  profile: {
    rank: 7,
    updatedAt: '2026-12-28T09:00:00Z',
    profile: { isSelf: true, metrics: { tokensTotal: 1_250_000 } },
  },
};

/** Opens the page at 12:30 UTC on 28 December 2026, in a browser in UTC. */
async function open(
  page: Page,
  {
    role = 'owner',
    site = SIGNED_IN,
    answer = (ready) => ready,
    query = '',
  }: {
    /** Undefined for someone on no team. */
    role?: 'owner' | 'admin' | 'member' | 'none';
    site?: Site;
    answer?: (ready: object) => object | number;
    query?: string;
  } = {}
) {
  const asked: string[] = [];
  await page.clock.setFixedTime(NOW);
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('https://**', (route) => route.abort());
  await page.route('**/__macro_dev/**', (route) => route.abort());
  const consumption = (path: string, report: (window: string) => object) =>
    page.route(`**${path}?*`, (route) => {
      const window =
        new URL(route.request().url()).searchParams.get('window') ?? '';
      asked.push(`${path} ${window}`);
      const said = answer(report(window));
      return typeof said === 'number'
        ? route.fulfill({ status: said, json: { message: 'no' } })
        : route.fulfill({ json: said });
    });
  await consumption('/user/consumption', own);
  await consumption('/team/consumption/recent', team);
  await page.route(/\/team$/, (route) =>
    role === 'none'
      ? route.fulfill({ status: 204 })
      : route.fulfill({
          json: {
            team: { id: 'team-1', name: 'Team' },
            members: [
              { user_id: 'macro|anna@example.test', team_id: 'team-1', role },
            ],
          },
        })
  );
  const cors = {
    'access-control-allow-origin': String(test.info().project.use.baseURL),
    'access-control-allow-credentials': 'true',
  };
  await page.route('https://stats.rox.one/api/v1/auth/me', (route) =>
    route.fulfill({ ...site.me, headers: cors })
  );
  await page.route('https://stats.rox.one/api/v1/stats/profiles/*', (route) =>
    site.profile
      ? route.fulfill({ json: site.profile, headers: cors })
      : route.fulfill({ status: 404, json: {}, headers: cors })
  );
  await page.goto(`${fixture}?${query}`, { waitUntil: 'commit' });
  await expect(page.locator('[data-settings-page]')).toBeVisible({
    timeout: 30_000,
  });
  return asked;
}

const total = (page: Page) => page.locator('[data-token-total]');
const share = (page: Page, name: string) =>
  page.locator(`[data-token-share="${name}"]`);
const stats = (page: Page) => page.locator('[data-public-stats]');

test('adds up 30 days by day, kind of work and model', async ({ page }) => {
  await open(page);
  await expect(total(page)).toHaveText('1,000,000');
  // 28 November to 28 December, with the days nothing was used on.
  const bars = page.getByRole('group', { name: 'By day' }).getByRole('button');
  await expect(bars).toHaveCount(31);
  await expect(share(page, 'Agents')).toContainText('70%');
  await expect(share(page, 'Chat')).toContainText('30%');
  await expect(share(page, 'model-a')).toContainText('$3.00');
  await expect(share(page, 'model-b')).toContainText('250K input');
});

test('tells a day in words by pointer and by keyboard', async ({ page }) => {
  await open(page);
  const readout = page.locator('[data-token-readout]');
  await expect(readout).toContainText('Busiest: Dec 27: tokens 700K');
  const bars = page.getByRole('group', { name: 'By day' }).getByRole('button');
  await bars.nth(26).hover();
  await expect(readout).toContainText('Dec 24: tokens 300K');
  await expect(readout).toContainText('$1.50');
  await bars.nth(26).focus();
  await page.keyboard.press('ArrowRight');
  await expect(bars.nth(27)).toBeFocused();
  await expect(readout).toContainText('Dec 25: tokens 0');
});

test('shows the same amounts as a table', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Show as a table' }).click();
  const rows = page.getByRole('table').getByRole('row');
  await expect(rows.nth(1)).toContainText('Dec 24');
  await expect(rows.last()).toContainText('$4.50');
});

test('reads each period once, the day by hours', async ({ page }) => {
  const asked = await open(page);
  await expect(total(page)).toBeVisible();
  await page.getByText('24 hours', { exact: true }).click();
  await expect(
    page.getByRole('group', { name: 'By hour' }).getByRole('button')
  ).toHaveCount(25);
  await page.getByText('7 days', { exact: true }).click();
  await expect(
    page.getByRole('group', { name: 'By day' }).getByRole('button')
  ).toHaveCount(8);
  await page.getByText('30 days', { exact: true }).click();
  await expect(total(page)).toBeVisible();
  expect(asked).toEqual([
    '/user/consumption 30d',
    '/user/consumption 24h',
    '/user/consumption 7d',
  ]);
});

test('shows the owner their team by person', async ({ page }) => {
  await open(page);
  await page.getByText('Team', { exact: true }).click();
  await expect(share(page, 'boris@example.test')).toContainText(
    'No longer on the team'
  );
  await expect(share(page, 'anna@example.test')).toContainText('30%');
  // Their own row in the ranking has nothing to do with the team.
  await expect(stats(page)).toHaveCount(0);
});

test('never asks for the team’s usage for anyone but its owner', async ({
  page,
}) => {
  const asked = await open(page, { role: 'admin' });
  await page.getByText('Team', { exact: true }).click();
  await expect(page.getByText(/Only the team’s owner sees/)).toBeVisible();
  await expect(total(page)).toHaveCount(0);
  expect(asked).toEqual(['/user/consumption 30d']);
});

test('offers someone on no team only their own usage', async ({ page }) => {
  await open(page, { role: 'none' });
  await expect(total(page)).toBeVisible();
  await expect(page.getByText('Team', { exact: true })).toHaveCount(0);
});

test('puts the row on stats.rox.one next to the app’s number', async ({
  page,
}) => {
  await open(page);
  await expect(stats(page)).toContainText('1,000,000');
  await expect(stats(page)).toContainText('1,250,000');
  await expect(stats(page)).toContainText('Place in the ranking: 7');
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open my row' }).click();
  expect((await popup).url()).toMatch(
    /^(https:\/\/rox\.one\/@anna|about:blank|chrome-error:)/
  );
});

test('says what is missing on stats.rox.one and never guesses', async ({
  page,
}) => {
  await open(page, { site: SIGNED_OUT });
  await expect(stats(page)).toContainText('doesn’t recognize you yet');
  await expect(total(page)).toHaveText('1,000,000');
});

test('never shows a namesake’s row as the reader’s', async ({ page }) => {
  await open(page, {
    site: {
      ...SIGNED_IN,
      profile: {
        rank: 1,
        profile: { isSelf: false, metrics: { tokensTotal: 9_999_999 } },
      },
    },
  });
  await expect(stats(page)).toContainText('has no row of yours yet');
  await expect(page.getByText('9,999,999')).toHaveCount(0);
});

test('tells an empty period from a failed one', async ({ page }) => {
  let said: object | number = 503;
  await open(page, {
    answer: (ready) => (said === 0 ? { ...ready, used: EMPTY } : said),
  });
  await expect(page.getByRole('alert')).toContainText('Choose a shorter one');
  said = 0;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByText('No usage was recorded in this period.')
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('keeps the report on screen when a refresh fails', async ({ page }) => {
  let failing = false;
  await open(page, { answer: (ready) => (failing ? 500 : ready) });
  await expect(total(page)).toBeVisible();
  failing = true;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t refresh');
  await expect(total(page)).toHaveText('1,000,000');
});

test('opens from the profile card', async ({ page }) => {
  await open(page, { query: 'card' });
  const card = page.getByRole('button', { name: /Tokens in 30 days/ });
  await expect(card).toContainText('1M');
  await card.click();
  await expect(page.getByRole('status')).toHaveText('Token Usage');
});

for (const query of ['phone&lang=ru', 'phone&lang=ru&card']) {
  test(`fits a phone (${query})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, { query });
    await expect(
      query.endsWith('card') ? page.getByText('1 млн') : total(page)
    ).toBeVisible();
    const overflow = await page
      .locator('[data-settings-page]')
      .evaluate((root) => root.scrollWidth - root.clientWidth);
    expect(overflow).toBe(0);
  });
}
