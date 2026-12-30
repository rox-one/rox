import { expect, type Page, test } from '@playwright/test';
import { ONBOARDING_STEPS } from '../../../src/features/onboarding/core/steps';
import { fixtureConnectorIcon } from '../../../src/features/onboarding/tests/connector-icons';
import {
  accentSwatch,
  expectLanded,
  fakeEvents,
  fakeWorld,
  heading,
  openFixture,
} from './fixture-page';

test('a new user signs up, connects everything, and finishes on Free', async ({
  page,
}) => {
  await openFixture(page, '/?view=signup', { viewer: null });

  await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
  await accentSwatch(page, 'Коралловый').click();
  await expect(page.getByRole('radio', { name: 'Коралловый' })).toBeChecked();
  await page.getByRole('button', { name: 'Начать' }).click();

  // Google sign-up leaves the page; the account exists when it returns.
  await page.getByRole('button', { name: 'Продолжить с Google' }).click();
  await expect(heading(page, /Подключите рабочую/)).toBeVisible();
  expect((await fakeWorld(page)).accent).toBe('#f77d67');

  // Inbox OAuth is a full-page round-trip back into the same step.
  await page
    .getByRole('button', { name: 'Импортировать рабочую почту' })
    .click();
  await expect(page.getByText('ada@acme.com')).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить' }).click();

  await expect(heading(page, /Добавьте личную/)).toBeVisible();
  await page.getByRole('button', { name: 'Пропустить пока' }).click();

  await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
  await page.getByLabel('Поиск интеграций и MCP').fill('lin');
  await expect(page.getByRole('button', { name: /Notion/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Подключить Linear' }).click();
  await expect(
    page.getByRole('button', { name: 'Подключено: Linear' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить' }).click();

  await expect(heading(page, 'Создайте организацию.')).toBeVisible();
  await expect(page.locator('#team-name')).toHaveValue('Acme');
  await expect(page.getByLabel('Почта коллеги 1')).toHaveValue(
    'grace@acme.com'
  );
  await page
    .getByRole('button', { name: 'Создать организацию и пригласить 2' })
    .click();
  await expect(page.getByText('Вы в команде Acme')).toBeVisible();
  await page
    .getByRole('button', { name: 'Скопировать ссылку-приглашение' })
    .click();
  await expect
    .poll(async () => (await fakeEvents(page)).map((e) => e.data))
    .toContainEqual({ action: 'invite_link_copied' });
  await page.getByRole('button', { name: 'Продолжить' }).click();

  // No features, trial, or Pro screen: the team step finishes onboarding free.
  await expect(
    heading(page, 'Which features do you want to try first?')
  ).toHaveCount(0);
  await expect(heading(page, 'Claude и GPT бесплатно на 30 дней.')).toHaveCount(
    0
  );
  await expectLanded(page, 'Entered Rox at /home');
  const world = await fakeWorld(page);
  expect(world.viewer).toMatchObject({
    tutorialComplete: true,
    licensed: false,
  });
  // The team the viewer created is their own.
  expect(world.teams).toEqual([{ name: 'Acme', ownerId: world.viewer?.id }]);
  expect(world.connectors).toEqual([{ slug: 'linear', status: 'connected' }]);
  expect(await fakeEvents(page)).toContainEqual({
    event: 'onboarding_v4_completed',
    data: expect.objectContaining({ plan: 'free' }),
  });
});

test('a deep link survives the inbox OAuth round-trip', async ({ page }) => {
  await openFixture(page, '/?view=flow&next=/channel/launch');
  await page.getByRole('button', { name: 'Начать' }).click();

  await page
    .getByRole('button', { name: 'Импортировать рабочую почту' })
    .click();
  await expect(page.getByText('ada@acme.com')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('next')).toBeNull();

  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page.getByRole('button', { name: 'Пропустить пока' }).click();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page
    .getByRole('button', { name: 'Создать организацию и пригласить 2' })
    .click();
  await page.getByRole('button', { name: 'Продолжить' }).click();

  await expectLanded(page, 'Entered Rox at /channel/launch');
});

test('a removed step link resumes at the team step without a Pro screen', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow&step=plan', {
    emailAccounts: [
      {
        address: 'ada@acme.com',
        isPrimary: true,
        ownerId: 'macro|ada@acme.com',
      },
    ],
  });
  await expect(heading(page, 'Создайте организацию.')).toBeVisible();
  await expect(heading(page, 'Claude и GPT бесплатно на 30 дней.')).toHaveCount(
    0
  );
  await expect(heading(page, 'Больше возможностей с Pro.')).toHaveCount(0);

  await page.evaluate(() => {
    localStorage.setItem(
      'onboarding-flow-step',
      JSON.stringify({ user: 'macro|ada@acme.com', step: 'plan' })
    );
  });
  await page.reload();
  await expect(heading(page, 'Создайте организацию.')).toBeVisible();

  await page
    .getByRole('button', { name: 'Вернуться на предыдущий шаг' })
    .click();
  await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
});

test('a work-email link shows the inbox that is already connected', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow&step=work', {
    emailAccounts: [
      {
        address: 'ada@acme.com',
        isPrimary: true,
        ownerId: 'macro|ada@acme.com',
      },
    ],
  });
  await expect(heading(page, /Подключите рабочую/)).toBeVisible();
  await expect(page.getByText('Рабочая почта подключена')).toBeVisible();
  await expect(page.getByText('ada@acme.com')).toBeVisible();
});

test('an unknown step link starts at welcome', async ({ page }) => {
  await openFixture(page, '/?view=flow&step=not-a-step');
  await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
});

// Screenshots for the change's proof page, when PROOF_DIR is set.
async function proofShot(page: Page, name: string) {
  const directory = process.env.PROOF_DIR;
  if (!directory) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    animations: 'disabled',
    path: `${directory}/${name}.png`,
  });
}

/** Every page heading the document shows from its first load on. */
async function recordHeadings(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenHeadings: seen });
    new MutationObserver(() => {
      for (const element of document.querySelectorAll('h1')) {
        const text = element.textContent?.trim();
        if (text && !seen.includes(text)) seen.push(text);
      }
    }).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { seenHeadings: string[] }).seenHeadings
    );
}

test('someone who joined a team is welcomed to it, never to workspace creation', async ({
  page,
}) => {
  const seenHeadings = await recordHeadings(page);
  // The team list arrives after the rest of the flow, as a fresh read does.
  await openFixture(page, '/?view=flow&teamsLatency=800', {
    teams: [{ name: 'Northwind', ownerId: 'macro|owner@example.com' }],
  });

  await expect(heading(page, 'Добро пожаловать в Northwind')).toBeVisible();
  await expect(
    page.getByText(
      'Выберите акцентный цвет. Дальше вы подключите свои аккаунты и инструменты.'
    )
  ).toBeVisible();
  await expect(page.getByText(/пригласите коллег/)).toHaveCount(0);
  expect(await seenHeadings()).toEqual(['Добро пожаловать в Northwind']);
  await proofShot(page, 'teammate-welcome-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await proofShot(page, 'teammate-welcome-phone');

  await page.getByRole('button', { name: 'Начать' }).click();
  await expect(heading(page, /Подключите рабочую/)).toBeVisible();
});

test('a long team name wraps inside a phone screen', async ({ page }) => {
  const name = 'Northwindtradingcompanyinternational';
  await page.setViewportSize({ width: 390, height: 844 });
  await openFixture(page, '/?view=flow', {
    teams: [{ name, ownerId: 'macro|owner@example.com' }],
  });
  const welcome = heading(page, `Добро пожаловать в ${name}`);
  await expect(welcome).toBeVisible();
  const fit = await welcome.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      overflows: element.scrollWidth > element.clientWidth,
      left: box.left,
      right: box.right,
      viewport: window.innerWidth,
    };
  });
  expect(fit.overflows).toBe(false);
  expect(fit.left).toBeGreaterThanOrEqual(0);
  expect(fit.right).toBeLessThanOrEqual(fit.viewport);
  await proofShot(page, 'teammate-long-name-phone');
});

test('a team list that cannot be read promises neither a team nor a workspace', async ({
  page,
}) => {
  const seenHeadings = await recordHeadings(page);
  // Offline, or the read failed: the viewer may have joined a team.
  await openFixture(page, '/?view=flow&teamsLatency=800', {
    teams: [{ name: 'Northwind', ownerId: 'macro|owner@example.com' }],
    failures: { teams: 'Offline' },
  });
  await expect(heading(page, 'Добро пожаловать в Rox')).toBeVisible();
  await expect(
    page.getByText(
      'Выберите акцентный цвет. Дальше вы подключите свои аккаунты и инструменты.'
    )
  ).toBeVisible();
  expect(await seenHeadings()).toEqual(['Добро пожаловать в Rox']);
  await proofShot(page, 'unread-teams-welcome-desktop');
});

test('a new user without a team still creates a workspace', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow&teamsLatency=800');
  await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
  await expect(
    page.getByText(
      'Выберите цвет рабочего пространства. Дальше вы подключите аккаунты и пригласите коллег.'
    )
  ).toBeVisible();
  await proofShot(page, 'new-user-welcome-desktop');
});

test('a legacy checkout return cannot open a Pro or trial screen', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow&subscriptionSuccess=true&type=premium');
  await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
  await expect(heading(page, 'Рабочее пространство готово.')).toHaveCount(0);
  await expect(heading(page, 'Больше возможностей с Pro.')).toHaveCount(0);
  await expect(heading(page, 'Claude и GPT бесплатно на 30 дней.')).toHaveCount(
    0
  );
  await expect(
    page.getByRole('button', { name: 'Начать 30 дней бесплатно' })
  ).toHaveCount(0);
});

test('an existing team member just confirms and starts on Free', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow', {
    teams: [{ name: 'Acme', ownerId: 'macro|owner@example.com' }],
  });
  await page.evaluate(() => {
    localStorage.setItem(
      'onboarding-flow-step',
      JSON.stringify({ user: 'macro|ada@acme.com', step: 'team' })
    );
  });
  await page.reload();
  await expect(page.getByText('Вы в команде Acme')).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expectLanded(page, 'Entered Rox at /home');
  const world = await fakeWorld(page);
  expect(world.record.status).toBe('completed');
  expect(world.viewer?.licensed).toBe(false);
  expect(await fakeEvents(page)).toContainEqual({
    event: 'onboarding_v4_completed',
    data: expect.objectContaining({ plan: 'free' }),
  });
});

test('a personal address names its own organization', async ({ page }) => {
  await openFixture(page, '/?view=flow', {
    record: { status: 'active', suggestedTeamDomain: undefined },
  });
  await page.evaluate(() => {
    localStorage.setItem(
      'onboarding-flow-step',
      JSON.stringify({ user: 'macro|ada@acme.com', step: 'team' })
    );
  });
  await page.reload();
  await expect(heading(page, 'Создайте организацию.')).toBeVisible();
  // No domain to share, so nobody can be let in by address.
  await expect(page.getByRole('switch')).toHaveCount(0);
  const create = page.getByRole('button', { name: 'Создать организацию' });
  await expect(create).toBeDisabled();
  expect((await fakeWorld(page)).teams).toEqual([]);

  await page.getByLabel('Название организации').fill('Студия Рокс');
  await expect(page.getByText('https://rox.one/@studiya-roks')).toBeVisible();
  await create.click();
  await expect(page.getByText('Вы в команде Студия Рокс')).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expectLanded(page, 'Entered Rox at /home');
  const world = await fakeWorld(page);
  expect(world.teams).toEqual([
    { name: 'Студия Рокс', ownerId: world.viewer?.id },
  ]);
});

test('an account without a handle claims one before it can start', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow', {
    viewer: {
      id: 'macro|grace@acme.com',
      email: 'grace@acme.com',
      tutorialComplete: false,
      licensed: false,
    },
  });
  await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
  const start = page.getByRole('button', { name: 'Начать' });
  await expect(start).toBeDisabled();
  await page.getByLabel('Имя пользователя').fill('grace');
  await start.click();
  await expect(heading(page, /Подключите рабочую/)).toBeVisible();
  expect((await fakeWorld(page)).viewer?.handle).toBe('grace');
});

test('a finished user is sent straight into the app', async ({ page }) => {
  await openFixture(page, '/?view=flow&next=/md/doc', {
    viewer: {
      id: 'macro|ada@acme.com',
      email: 'ada@acme.com',
      tutorialComplete: true,
      licensed: false,
    },
  });
  await expectLanded(page, 'Entered Rox at /md/doc');
});

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('a click lands as soon as the next slide appears, not after its animation', async ({
    page,
  }) => {
    await openFixture(page, '/?view=signup', { viewer: null });
    const steps: [string, string | RegExp][] = [
      ['Начать', /Продолжите с рабочей/],
      ['Вернуться на предыдущий шаг', 'Создайте рабочее пространство'],
      // Back sits outside the slide; this one is inside the slide in flight.
      ['Начать', /Продолжите с рабочей/],
    ];
    await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
    for (const [button, next] of steps) {
      // A person clicks once the slide is visible, well before its flight ends.
      await page.waitForTimeout(400);
      const box = await page
        .getByRole('button', { name: button })
        .last()
        .boundingBox();
      if (!box) throw new Error(`${button} is not on screen`);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(heading(page, next)).toBeVisible({ timeout: 1_000 });
    }
  });

  test('the story handoffs finish and leave the next step interactive', async ({
    page,
  }) => {
    await openFixture(page, '/?view=flow');
    await page.getByRole('button', { name: 'Начать' }).click();
    await expect(
      page.getByRole('button', { name: 'Импортировать рабочую почту' })
    ).toBeEnabled();
    await expect(page.locator('[inert]')).toHaveCount(0);
  });
});

test.describe('on a phone-sized screen', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });

  test('the steps fit without horizontal scrolling', async ({ page }) => {
    await openFixture(page, '/?view=flow');
    const overflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
    await expect(heading(page, 'Создайте рабочее пространство')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Начать' }).click();
    await expect(heading(page, /Подключите рабочую/)).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Пропустить пока' }).click();
    await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
});

// Onboarding keeps one light palette whatever the app or system theme is.
const LIGHT_BACKGROUND = 'rgb(232, 238, 246)';
const LIGHT_INK = 'rgb(35, 43, 53)';

for (const width of [1440, 390]) {
  for (const theme of ['cream', 'dark'] as const) {
    test(`${theme} onboarding stays readable across all steps at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFixture(page, `/?view=flow&theme=${theme}`, {
        routineSuggestionsEnabled: true,
        routineSuggestions: { status: 'none', suggestions: [] },
      });
      for (const step of ONBOARDING_STEPS) {
        await page.evaluate((step) => {
          localStorage.setItem(
            'onboarding-flow-step',
            JSON.stringify({ user: 'macro|ada@acme.com', step })
          );
        }, step);
        await page.reload();
        await expect(page.locator('.onboarding-flow')).toHaveCSS(
          'background-color',
          LIGHT_BACKGROUND
        );
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
          'color',
          LIGHT_INK
        );
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        ).toBe(true);
      }
      // The palette holds after a simulated Google redirect that drops query params.
      await page.evaluate(() =>
        localStorage.setItem(
          'onboarding-flow-step',
          JSON.stringify({ user: 'macro|ada@acme.com', step: 'work' })
        )
      );
      await page.reload();
      await page
        .getByRole('button', { name: 'Импортировать рабочую почту' })
        .click();
      await expect(page.getByText('ada@acme.com')).toBeVisible();
      await expect(page.locator('.onboarding-flow')).toHaveCSS(
        'background-color',
        LIGHT_BACKGROUND
      );
    });
  }
}

test('system theme changes keep the current onboarding step and selected accent', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openFixture(page, '/?view=flow');
  await accentSwatch(page, 'Коралловый').click();
  await page.getByRole('button', { name: 'Начать' }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(heading(page, /Подключите рабочую/)).toBeVisible();
  await expect(page.locator('.onboarding-flow')).toHaveCSS(
    'background-color',
    LIGHT_BACKGROUND
  );
  expect((await fakeWorld(page)).accent).toBe('#f77d67');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(heading(page, /Подключите рабочую/)).toBeVisible();
  await expect(page.locator('.onboarding-flow')).toHaveCSS(
    'background-color',
    LIGHT_BACKGROUND
  );
});

test('tools keep Drive and Sheets, hide excluded Google apps and preserve native connections', async ({
  page,
}, testInfo) => {
  await openFixture(page, '/?view=flow&theme=cream', {
    catalog: [
      ['gmail', 'Gmail'],
      ['google_sheets', 'Google Sheets'],
      ['google_drive', 'Google Drive'],
      ['google_calendar', 'Google Calendar'],
      ['linear', 'Linear'],
      ['notion', 'Notion'],
      ['mysql', 'MySQL'],
      ['supabase', 'Supabase'],
      ['quickbooks', 'QuickBooks'],
      ['stripe', 'Stripe'],
      ['posthog', 'PostHog'],
      ['github', 'GitHub'],
      ['figma', 'Figma'],
      ['intercom', 'Intercom'],
      ['hubspot', 'HubSpot'],
      ['airtable_oauth', 'Airtable'],
      ['xero_accounting_api', 'Xero'],
      ['shopify', 'Shopify'],
      ['mailchimp', 'Mailchimp'],
      ['zendesk', 'Zendesk'],
      ['calendly_v2', 'Calendly'],
      ['asana', 'Asana'],
      ['trello', 'Trello'],
      ['slack', 'Slack'],
      ['linear', 'Linear'],
    ].map(([slug, name]) => ({
      slug,
      name,
      iconUrl: fixtureConnectorIcon(slug),
    })),
    connectors: [{ slug: 'linear', status: 'connected' }],
  });
  await page.evaluate(() =>
    localStorage.setItem(
      'onboarding-flow-step',
      JSON.stringify({ user: 'macro|ada@acme.com', step: 'tools' })
    )
  );
  await page.reload();
  await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
  for (const name of ['Gmail', 'Google Calendar']) {
    await expect(
      page.getByRole('button', { name: `Подключить ${name}`, exact: true })
    ).toHaveCount(0);
  }
  await expect(
    page.getByRole('button', { name: 'Подключено: Linear' })
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Подключить Notion' })
  ).toBeEnabled();
  const cards = page
    .getByRole('region', { name: 'Доступные интеграции' })
    .getByRole('button');
  await expect(cards).toHaveCount(22);
  expect(
    await cards.evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('aria-label'))
    )
  ).toEqual([
    'Подключено: Linear',
    'Подключить Notion',
    'Подключить Slack',
    'Подключить PostHog',
    'Подключить Stripe',
    'Подключить GitHub',
    'Подключить Figma',
    'Подключить Intercom',
    'Подключить HubSpot',
    'Подключить Airtable',
    'Подключить QuickBooks',
    'Подключить Xero',
    'Подключить Shopify',
    'Подключить Mailchimp',
    'Подключить Zendesk',
    'Подключить Calendly',
    'Подключить Asana',
    'Подключить Trello',
    'Подключить Google Sheets',
    'Подключить Google Drive',
    'Подключить MySQL',
    'Подключить Supabase',
  ]);
  // Exercise directory logos, including apps without a bundled native icon.
  await expect(cards.locator('img')).toHaveCount(21);
  await expect(
    page
      .getByRole('button', { name: 'Подключить Notion', exact: true })
      .locator('img')
  ).toHaveCSS('filter', /invert\(0\)/);
  const stripeIcon = page
    .getByRole('button', { name: 'Подключить Stripe', exact: true })
    .locator('img');
  await expect
    .poll(() =>
      stripeIcon.evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter(
          (image) => image.getBoundingClientRect().top < window.innerHeight
        )
        .map((image) => image.decode())
    );
  });
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('onboarding-connectors-fixed.png'),
  });
  await page.getByRole('searchbox').fill('MySQL');
  await expect(
    page.getByRole('button', { name: 'Подключить MySQL', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Подключить Slack', exact: true })
  ).toHaveCount(0);
  await page.getByRole('searchbox').fill('Google');
  await expect(
    page.getByRole('button', { name: /Подключить Google/ })
  ).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: 'Подключить Google Drive', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Подключить Google Sheets', exact: true })
  ).toBeVisible();
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('onboarding-google-search.png'),
  });
  await page.getByRole('searchbox').fill('Notion');
  await page.getByRole('button', { name: 'Подключить Notion' }).click();
  await expect(
    page.getByRole('button', { name: 'Подключено: Notion' })
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Подключено: Linear' })
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Подключено: Notion' })
  ).toBeDisabled();
});

for (const status of ['notConnected', 'needsReauth'] as const) {
  test(`GitHub uses native account linking from ${status} and returns to tools`, async ({
    page,
  }) => {
    await openFixture(page, '/?view=flow', {
      connectors: [{ slug: 'github', status }],
    });
    await page.evaluate(() =>
      localStorage.setItem(
        'onboarding-flow-step',
        JSON.stringify({ user: 'macro|ada@acme.com', step: 'tools' })
      )
    );
    await page.reload();
    await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
    await page
      .getByRole('button', { name: 'Подключить GitHub', exact: true })
      .click();
    await expect(
      page.getByRole('button', {
        name: 'Подключено: GitHub',
        exact: true,
      })
    ).toBeDisabled();
    await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
    expect((await fakeWorld(page)).connectors).toEqual([
      { slug: 'github', status: 'connected' },
    ]);
    await page.reload();
    await expect(
      page.getByRole('button', {
        name: 'Подключено: GitHub',
        exact: true,
      })
    ).toBeDisabled();
  });
}

test('connection status failure holds connecting and offers retry', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow', { connectorsFail: true });
  await page.evaluate(() =>
    localStorage.setItem(
      'onboarding-flow-step',
      JSON.stringify({ user: 'macro|ada@acme.com', step: 'tools' })
    )
  );
  await page.reload();
  for (const name of ['GitHub', 'Notion'])
    await expect(
      page.getByRole('button', { name: `Подключить ${name}`, exact: true })
    ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Повторить проверку подключений' })
  ).toBeVisible();
});

test('enables a held tool without reconnecting', async ({ page }) => {
  await openFixture(page, '/?view=flow', {
    connectors: [{ slug: 'linear', status: 'disabled' }],
  });
  await page.evaluate(() =>
    localStorage.setItem(
      'onboarding-flow-step',
      JSON.stringify({ user: 'macro|ada@acme.com', step: 'tools' })
    )
  );
  await page.reload();
  await page
    .getByRole('button', { name: 'Включить Linear', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Подключено: Linear', exact: true })
  ).toBeDisabled();
  expect((await fakeWorld(page)).connectors).toEqual([
    { slug: 'linear', status: 'connected' },
  ]);
});

test('connecting an inbox starts the first suggestions generation once, without routine suggestions', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow&step=tools', {
    suggestionsEnabled: true,
  });
  await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
  const starts = () =>
    page.evaluate(
      () =>
        window.onboardingFixture
          .calls()
          .filter((call) => call === 'startSuggestionGeneration').length
    );
  expect(await starts()).toBe(0);

  const connect = (addresses: string[]) =>
    page.evaluate((addresses) => {
      const ownerId = window.onboardingFixture.world().viewer?.id ?? '';
      window.onboardingFixture.update({
        emailAccounts: addresses.map((address) => ({
          address,
          isPrimary: true,
          ownerId,
        })),
      });
    }, addresses);
  await connect(['work@example.com']);
  await expect.poll(starts).toBe(1);

  // A second inbox starts nothing more.
  await connect(['work@example.com', 'home@example.com']);
  await page.waitForTimeout(300);
  expect(await starts()).toBe(1);
});

test.describe('a phone browser finishing onboarding', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test('ends on Rox is better on desktop before entering the app', async ({
    page,
  }) => {
    await openFixture(page, '/?view=flow&step=team&handoff', {
      teams: [{ name: 'Acme', ownerId: 'macro|owner@example.com' }],
    });
    await page.getByRole('button', { name: 'Продолжить' }).click();

    await expect(
      heading(page, 'В Rox удобнее работать на компьютере.')
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Скачать приложение' })
    ).toHaveAttribute('href', /apps\.apple\.com/);
    const continueButton = page.getByRole('button', {
      name: 'Продолжить в браузере',
    });
    await expect(continueButton).toBeInViewport();
    await continueButton.click();

    await expectLanded(page, 'Entered Rox at /home');
    expect(
      (await fakeEvents(page))
        .filter((e) => e.event === 'onboarding_v4_desktop_handoff')
        .map((e) => e.data)
    ).toEqual([{ action: 'viewed' }, { action: 'continue_in_browser' }]);
  });

  test('ends there after the routines step finishes Free', async ({ page }) => {
    await openFixture(page, '/?view=flow&step=routines&handoff', {
      routineSuggestionsEnabled: true,
      routineSuggestions: { status: 'none', suggestions: [] },
    });
    await expect(heading(page, 'Поставьте рутину на автопилот.')).toBeVisible();
    await page
      .getByRole('button', { name: 'Продолжить в рабочее пространство' })
      .click();
    await expect(
      heading(page, 'В Rox удобнее работать на компьютере.')
    ).toBeVisible();
    await page.getByRole('button', { name: 'Продолжить в браузере' }).click();
    await expectLanded(page, 'Entered Rox at /home');
  });
});

test('an email-code user is advised to connect their verified IMAP email and can still skip', async ({
  page,
}) => {
  await openFixture(page, '/?view=flow&step=work', {
    imapSuggestion: 'alex@example.org',
    outlookAvailable: true,
  });

  await expect(heading(page, 'Подключите рабочую почту.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Подключить alex@example.org' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Импортировать рабочую почту' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Импортировать из Microsoft' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Использовать другой аккаунт' })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Пропустить пока' }).click();
  await expect(heading(page, 'Подключите инструменты.')).toBeVisible();
});
