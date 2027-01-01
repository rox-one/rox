import { expect, type Page, test } from '@playwright/test';
import type {
  ApplicableHomeLayouts,
  HomeLayout,
} from '../../src/lib/service-clients/service-auth/generated/schemas';

const FIXTURE = '/tests/functional/home-dashboard/index.html';

/** An installation's arrangement with a widget in every state of the fixture. */
const GLOBAL: HomeLayout = {
  widgets: [
    { id: 'mac-status', enabled: true, span: 'full' },
    { id: 'ask-rox', enabled: true, span: '2/3' },
    { id: 'recent-sessions', enabled: true, span: '1/3' },
    { id: 'my-tasks', enabled: true, span: '1/2' },
    { id: 'team-chats', enabled: true, span: '1/2' },
    { id: 'drive-pinned', enabled: true, span: '1/2' },
    { id: 'agents-mail', enabled: true, span: '1/2' },
    { id: 'shortcuts', enabled: true, span: '1/3' },
    { id: 'video-lessons', enabled: true, span: '2/3' },
  ],
};

async function openHome(
  page: Page,
  width = 1280,
  server: ApplicableHomeLayouts = { canEditTeam: false, global: GLOBAL },
  theme = 'light'
) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('interface-language-v1', 'ru');
  });
  await page.route('https://**', (route) => route.abort());
  await page.route('**/home-layout', (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: server });
    const owner = request.url().includes('/team/') ? 'team' : 'personal';
    if (request.method() === 'DELETE') {
      server[owner] = undefined;
      return route.fulfill({ status: 204 });
    }
    server[owner] = request.postDataJSON();
    return route.fulfill({ json: server[owner] });
  });
  await page.goto(`${FIXTURE}?theme=${theme}`);
  await expect(page.getByTestId('home-bento-view')).toBeVisible();
}

const order = (page: Page) =>
  page
    .locator('[data-testid^="bento-slot-"]')
    .evaluateAll((slots) =>
      slots.map((slot) => slot.getAttribute('data-testid')?.slice(11))
    );

const customize = (page: Page) =>
  page.getByRole('button', { name: 'Настроить', exact: true });

/** The gallery's button that puts a widget on Home and takes it off. */
const onHome = (page: Page, title: string) =>
  page.getByRole('button', { name: `Показать на Главной: ${title}` });

test('finds a widget in the gallery and drags it to its place', async ({
  page,
}) => {
  await openHome(page);
  await customize(page).click();
  await page.getByRole('searchbox', { name: 'Найти виджет' }).fill('итог дня');
  const summary = page.getByTestId('gallery-day-summary');
  await expect(onHome(page, 'Лента')).toHaveCount(0);
  await summary.dragTo(page.getByTestId('bento-slot-ask-rox'));
  await expect
    .poll(async () => (await order(page)).slice(0, 3))
    .toEqual(['mac-status', 'day-summary', 'ask-rox']);
  await expect(onHome(page, 'Итог дня')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('puts a screen of an extension on Home and keeps it', async ({ page }) => {
  const server: ApplicableHomeLayouts = { canEditTeam: false };
  await openHome(page, 1280, server);
  await customize(page).click();
  await page.getByRole('button', { name: 'Расширения', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Открыть каталог расширений' })
  ).toBeVisible();
  await onHome(page, 'Доска').click();
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(customize(page)).toBeVisible();
  expect(server.personal?.widgets).toContainEqual({
    id: 'ext-board-panel',
    enabled: true,
    span: '1/2',
  });
  await expect(page.getByTestId('bento-slot-ext-board-panel')).toBeVisible();
});

test('pulls a widget wider by its corner', async ({ page }) => {
  await openHome(page);
  await customize(page).click();
  const slot = page.getByTestId('bento-slot-recent-sessions');
  await slot.scrollIntoViewIfNeeded();
  const before = (await slot.boundingBox())!;
  await slot.getByTestId('widget-corner').hover();
  await page.mouse.down();
  await page.mouse.move(before.x + before.width * 3.2, before.y + 40, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(slot).not.toHaveAttribute('data-span', '1/3');
});

test('moves a widget from the keyboard, keeps focus on it and saves', async ({
  page,
}) => {
  await openHome(page);
  await customize(page).click();

  const later = page.getByRole('button', {
    name: 'Переместить позже: Спросить Rox',
  });
  await later.focus();
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await order(page)).slice(0, 3))
    .toEqual(['mac-status', 'recent-sessions', 'ask-rox']);
  await expect(later).toBeFocused();
  await expect(page.getByText('Спросить Rox: место 3 из 9')).toBeAttached();

  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(customize(page)).toBeFocused();
  // A browser that has never seen the arrangement gets it from the server.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect
    .poll(async () => (await order(page)).slice(0, 3))
    .toEqual(['mac-status', 'recent-sessions', 'ask-rox']);
});

test('moves a widget by dragging it onto another', async ({ page }) => {
  await openHome(page);
  await customize(page).click();
  // The page scrolls so that both cards are on screen for the drag.
  await page.setViewportSize({ width: 1280, height: 1600 });
  await page
    .getByTestId('bento-slot-team-chats')
    .dragTo(page.getByTestId('bento-slot-recent-sessions'), {
      sourcePosition: { x: 16, y: 16 },
    });
  await expect
    .poll(async () => (await order(page)).slice(0, 4))
    .toEqual(['mac-status', 'ask-rox', 'team-chats', 'recent-sessions']);
});

test('changes a width and drops the change on cancel', async ({ page }) => {
  await openHome(page);
  const slot = page.getByTestId('bento-slot-ask-rox');
  const width = async () => (await slot.boundingBox())?.width ?? 0;
  const before = await width();

  await customize(page).click();
  const arranged = await width();
  await slot.getByRole('button', { name: 'Вся ширина' }).click();
  await expect.poll(width).toBeGreaterThan(arranged * 1.3);

  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect.poll(width).toBe(before);
  await expect(customize(page)).toBeFocused();
});

test('sets the team layout and goes on following it', async ({ page }) => {
  const server: ApplicableHomeLayouts = { canEditTeam: true };
  await openHome(page, 1280, server);
  await customize(page).click();
  await expect(page.getByText('Сейчас у вас стандартная')).toBeVisible();
  await onHome(page, 'Мои задачи').press('Enter');
  await page
    .getByRole('button', { name: 'Сделать раскладкой команды' })
    .click();
  await expect(page.getByText('Сейчас у вас раскладка команды')).toBeVisible();

  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(customize(page)).toBeVisible();
  await expect(page.getByTestId('bento-slot-my-tasks')).toHaveCount(0);
  expect(server.team).toBeDefined();
  expect(server.personal).toBeUndefined();
});

test('explains an indicator on keyboard focus', async ({ page }) => {
  await openHome(page);
  const roxd = page.getByRole('button', { name: /^ROXD: На связи, 42 мс/ });
  await page.keyboard.press('Tab');
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(roxd).toBeFocused({ timeout: 100 });
  }).toPass();
  await expect(page.getByText('Рабочий компьютер')).toBeVisible();
  await expect(page.getByText('Ваш компьютер. На связи')).toBeVisible();
});

test('fits a phone without sideways scrolling', async ({ page }) => {
  await openHome(page, 390);
  await customize(page).click();
  const overflow = await page
    .getByRole('main')
    .evaluate((main) => main.scrollWidth - main.clientWidth);
  expect(overflow).toBe(0);
});

test('adds the feed from setup and shows its posts', async ({ page }) => {
  await openHome(page);
  await expect(page.getByTestId('feed-widget')).toHaveCount(0);
  await customize(page).click();
  await onHome(page, 'Лента').press('Enter');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(
    page.getByTestId('feed-widget').getByText('Что нового на Главной')
  ).toBeVisible();
});

for (const theme of ['light', 'mercury']) {
  test(`shows who of the team is online in the ${theme} theme`, async ({
    page,
  }) => {
    await openHome(page, 390, undefined, theme);
    await expect(page.getByTestId('team-online-widget')).toHaveCount(0);
    await customize(page).click();
    await page.getByRole('button', { name: 'Добавить виджет' }).click();
    await onHome(page, 'Команда онлайн').press('Enter');
    await page.getByRole('button', { name: 'Закрыть список виджетов' }).click();
    await page.getByRole('button', { name: 'Готово' }).click();
    const widget = page.getByTestId('team-online-widget');
    await expect(widget.getByText('В сети', { exact: true })).toBeVisible();
    await expect(widget.getByTestId('face')).toBeVisible();
    await expect(widget.getByText('Второй участник')).toBeVisible();
  });
}

const colors = (page: Page) =>
  page
    .locator('[data-plane]')
    .evaluateAll((widgets) =>
      widgets.map((widget) => widget.getAttribute('data-widget-color'))
    );

const wells = (page: Page) =>
  page
    .locator('[data-plane="work"] > [data-plane-body]')
    .evaluateAll((bodies) =>
      bodies.map((body) => getComputedStyle(body).backgroundColor)
    );

test('gives every widget its own color, until it is switched off', async ({
  page,
}) => {
  await openHome(page, 1280, undefined, 'mercury');
  const shown = await colors(page);
  expect(shown).not.toContain(null);
  expect(new Set(shown).size).toBe(shown.length);
  const colored = await wells(page);
  expect(new Set(colored).size).toBe(colored.length);

  await customize(page).click();
  const own = page
    .getByRole('checkbox', { name: 'Свой цвет у каждого блока' })
    .first();
  await expect(own).toBeChecked();
  await own.press('Space');
  await expect.poll(async () => new Set(await wells(page)).size).toBe(1);

  await page.reload();
  await expect(page.getByTestId('home-bento-view')).toBeVisible();
  expect(new Set(await colors(page))).toEqual(new Set([null]));
});

test('leaves the look of a browser that already had one', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('macro-selected-theme', '"rox-mercury-light"')
  );
  await openHome(page, 1280, undefined, 'mercury');
  expect(new Set(await colors(page))).toEqual(new Set([null]));
  expect(new Set(await wells(page)).size).toBe(1);

  await customize(page).click();
  await page
    .getByRole('checkbox', { name: 'Свой цвет у каждого блока' })
    .first()
    .press('Space');
  await expect.poll(() => colors(page)).not.toContain(null);
});
