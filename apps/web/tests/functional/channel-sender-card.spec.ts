import { devices, expect, type Page, test } from '@playwright/test';

const FIXTURE = '/tests/functional/channel-sender-card/index.html';

/** The chat with two senders; the names are what the service returns. */
async function openChat(page: Page, language: 'en' | 'ru') {
  await page.addInitScript((value) => {
    localStorage.setItem('macro:login', 'true');
    localStorage.setItem('interface-language-v1', value);
  }, language);
  await page.route('https://**', (route) => route.abort());
  await page.route('**/auth/user/legacy_user_permissions', (route) =>
    route.fulfill({
      json: {
        userId: 'macro|me@example.com',
        email: 'me@example.com',
        permissions: [],
        tutorialComplete: true,
      },
    })
  );
  await page.route('**/auth/user/get_names*', (route) =>
    route.fulfill({
      json: {
        names: [
          {
            id: 'macro|ada.private@example.com',
            first_name: 'Ada',
            last_name: 'Lovelace',
            email: 'ada@rox.one',
            email_takes_mail: false,
          },
          {
            id: 'macro|grace.private@example.com',
            first_name: 'Grace',
            last_name: 'Hopper',
          },
        ],
      },
    })
  );
  await page.route('**/auth/user/profile_pictures', (route) =>
    route.fulfill({ json: { pictures: [] } })
  );
  await page.goto(FIXTURE);
  await expect(page.getByText('Ada Lovelace')).toBeVisible();
}

const visibleText = (page: Page) =>
  page.evaluate(() => document.body.innerText);

test('hovering a name lights it up and opens the card in Russian', async ({
  page,
}) => {
  await openChat(page, 'ru');
  const name = page.getByText('Ada Lovelace').first();
  const colour = () => name.evaluate((node) => getComputedStyle(node).color);
  const before = await colour();

  await name.hover();

  await expect(page.getByText('ada@rox.one')).toBeVisible();
  await expect(page.getByText('Скопировать адрес')).toBeVisible();
  await expect(page.getByText('Поставить задачу')).toBeVisible();
  await expect.poll(colour).not.toBe(before);
  expect(await visibleText(page)).not.toContain('private');
});

test('pressing a name keeps the card open', async ({ page }) => {
  await openChat(page, 'en');
  const name = page.getByText('Ada Lovelace').first();

  await name.click();

  const copy = page.getByText('Copy email');
  await expect(copy).toBeVisible();
  await name.click();
  await expect(copy).toBeVisible();
});

test('a person without a Rox address has a card without one', async ({
  page,
}) => {
  await openChat(page, 'en');

  await page.getByText('Grace Hopper').hover();

  await expect(page.getByText('Copy name')).toBeVisible();
  await expect(page.getByText('Copy email')).toHaveCount(0);
  expect(await visibleText(page)).not.toContain('@');
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('tapping a name opens the card as a sheet', async ({ page }) => {
    await openChat(page, 'ru');

    await page.getByText('Ada Lovelace').tap();

    const sheet = page.getByRole('dialog', { name: 'Профиль' });
    await expect(sheet.getByText('ada@rox.one')).toBeVisible();
    await expect(sheet.getByText('Скопировать адрес')).toBeVisible();
    expect(await visibleText(page)).not.toContain('private');
  });
});
