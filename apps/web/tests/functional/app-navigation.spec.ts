import { expect, type Page, test } from '@playwright/test';

const item = (page: Page, id: string) =>
  page.locator(`[data-sidebar-next-item="${id}"]`);

type Look = Record<string, string | boolean>;

async function open(
  page: Page,
  look: Look = {},
  params: Record<string, string> = {}
) {
  const query = new URLSearchParams({
    ...params,
    look: JSON.stringify(look),
    ...(look.position === 'top' && { top: '' }),
  });
  await page.goto(`/tests/functional/app-navigation/index.html?${query}`);
  await expect(item(page, 'home')).toBeVisible();
}

/** Texts of the navigation that do not fit the room they have. */
const cutTexts = (page: Page) =>
  page.locator('[data-nav-caption], [data-nav-shortcut]').evaluateAll((texts) =>
    texts
      .filter((text) => {
        const button = text.closest('button')!.getBoundingClientRect();
        const box = text.getBoundingClientRect();
        return (
          text.scrollWidth > text.clientWidth ||
          box.left < button.left - 0.5 ||
          box.right > button.right + 0.5 ||
          box.top < button.top - 0.5 ||
          box.bottom > button.bottom + 0.5
        );
      })
      .map((text) => text.textContent)
  );

/** How far the middle of the top menu is from the middle of the window. */
const offCenter = (page: Page) =>
  page.locator('[data-nav-middle]').evaluate((menu) => {
    const parts = [...menu.querySelectorAll('button')]
      .filter((button) => !button.closest('[inert]'))
      .map((button) => button.getBoundingClientRect());
    const left = Math.min(...parts.map((part) => part.left));
    const right = Math.max(...parts.map((part) => part.right));
    return Math.abs((left + right) / 2 - window.innerWidth / 2);
  });

test('starts as a narrow column of icons with every section', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await open(page);
  await expect(page.locator('[data-nav-caption]')).toHaveCount(0);
  for (const id of ['calls', 'reviews', 'activity', 'external', 'examples'])
    await expect(item(page, id)).toBeVisible();
  const rail = (await page.locator('[data-ui="sidebar-rail"]').boundingBox())!;
  expect(rail.width).toBeLessThanOrEqual(50);
});

for (const lang of ['ru', 'en'])
  for (const labels of ['below', 'beside'])
    for (const density of ['A', 'B', 'C', 'D'])
      test(`shows whole captions ${labels} the icons in density ${density}, ${lang}`, async ({
        page,
      }) => {
        // Tall enough for every destination to be on the rail.
        await page.setViewportSize({ width: 1280, height: 1800 });
        for (const showShortcuts of [false, true]) {
          await open(page, { labels, density, showShortcuts }, { lang });
          await expect(item(page, 'external')).toBeVisible();
          await expect(
            page.locator('[data-ui="sidebar-rail"] [data-nav-caption]').first()
          ).toBeVisible();
          expect(await cutTexts(page)).toEqual([]);
        }
      });

for (const position of ['left', 'top'])
  test(`shows a shortcut at every section, navigation ${position}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2400, height: 1800 });
    await open(page, { position, showShortcuts: true });
    const without = await page
      .locator('nav button[data-sidebar-next-item]')
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => !button.querySelector('[data-nav-shortcut]'))
          .map((button) => button.getAttribute('data-sidebar-next-item'))
      );
    expect(without).toEqual([]);
    expect(await cutTexts(page)).toEqual([]);
  });

test('leads with the mark and ends with settings above the account', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  const top = async (selector: string) =>
    (await page.locator(selector).boundingBox())!.y;
  const order = [
    await top('[data-sidebar-next-item="brand"]'),
    await top('[data-sidebar-next-create]'),
    await top('[data-sidebar-next-search]'),
    await top('[data-sidebar-next-item="home"]'),
    await top('[data-sidebar-next-item="help"]'),
    await top('[data-sidebar-next-item="settings"]'),
    await top('[data-sidebar-next-item="account"]'),
  ];
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

test('keeps targets larger than the glyphs in them', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await open(page);
  for (const id of ['brand', 'home', 'help', 'settings', 'account']) {
    const box = (await item(page, id).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(36);
    expect(box.height).toBeGreaterThanOrEqual(36);
  }
});

test('opens Home from the mark', async ({ page }) => {
  await open(page);
  await item(page, 'documents').click();
  await expect(item(page, 'documents')).toHaveAttribute('aria-current', 'page');
  await item(page, 'brand').click();
  await expect(item(page, 'home')).toHaveAttribute('aria-current', 'page');
});

for (const labels of ['none', 'below', 'beside'])
  test(`never cuts a destination in half in a low window, names ${labels}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 560 });
    await open(page, { labels });
    const overflow = await page
      .locator('[data-ui="sidebar-rail"] nav')
      .evaluate((nav) => nav.scrollHeight - nav.clientHeight);
    expect(overflow).toBeLessThanOrEqual(0);
    await item(page, 'more').click();
    await expect(page.getByRole('menuitem', { name: 'Примеры' })).toBeVisible();
  });

for (const position of ['left', 'top'])
  test(`marks More while the open section is inside it, navigation ${position}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 700, height: 560 });
    await open(page, { position });
    await expect(item(page, 'more')).not.toHaveAttribute('aria-current');
    await item(page, 'more').click();
    await page.getByRole('menuitem', { name: 'Примеры' }).click();
    await expect(item(page, 'more')).toHaveAttribute('aria-current', 'page');
    await item(page, 'home').click();
    await expect(item(page, 'more')).not.toHaveAttribute('aria-current');
  });

for (const labels of ['none', 'below', 'beside'])
  for (const utilities of ['edge', 'sections'])
    test(`keeps the top menu in the middle of the window, names ${labels}, actions at the ${utilities}`, async ({
      page,
    }) => {
      for (const density of ['A', 'B', 'C', 'D']) {
        await open(page, { position: 'top', labels, density, utilities });
        for (const width of [700, 1000, 1280, 1920, 2560]) {
          await page.setViewportSize({ width, height: 700 });
          await expect.poll(() => offCenter(page)).toBeLessThanOrEqual(2);
          await expect(item(page, 'settings')).toBeInViewport({ ratio: 1 });
          expect(await cutTexts(page)).toEqual([]);
        }
      }
    });

test('keeps the top menu in the middle when window tabs move under it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await open(page, { position: 'top', labels: 'below' });
  const move = page.getByRole('button', { name: 'Move window tabs' });
  const create = page.locator('[data-sidebar-next-create]');
  const before = (await create.boundingBox())!.x;
  await move.click();
  await expect
    .poll(async () => (await create.boundingBox())!.x)
    .toBeGreaterThan(before + 40);
  await expect.poll(() => offCenter(page)).toBeLessThanOrEqual(2);
  await move.click();
  await expect.poll(async () => (await create.boundingBox())!.x).toBe(before);
  await expect.poll(() => offCenter(page)).toBeLessThanOrEqual(2);
});

for (const labels of ['none', 'below', 'beside'])
  for (const width of [800, 1440])
    test(`Create and Search stay as they are under the pointer, names ${labels}, ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await open(page, { position: 'top', labels });
      const boxes = () =>
        page.locator('[data-ui="top-nav-bar"] button').evaluateAll((buttons) =>
          buttons.map((button) => {
            const { x, width } = button.getBoundingClientRect();
            return [Math.round(x), Math.round(width)];
          })
        );
      const before = await boxes();
      for (const button of ['create', 'search']) {
        await page.locator(`[data-sidebar-next-${button}]`).hover();
        // A tooltip under the bar would cover the page's heading.
        const tooltip = page.getByRole('tooltip');
        if (labels === 'none') await expect(tooltip).toBeVisible();
        else {
          await expect(
            page.locator(`[data-sidebar-next-${button}] [data-nav-caption]`)
          ).toHaveCount(width === 800 ? 0 : 1);
          await page.waitForTimeout(1200);
          await expect(tooltip).toHaveCount(0);
        }
        expect(await boxes()).toEqual(before);
        expect(await cutTexts(page)).toEqual([]);
      }
    });

for (const [lang, expectedLabel] of [
  ['ru', 'Создать'],
  ['en', 'Create'],
] as const)
  for (const theme of ['dark', 'light'] as const)
    test(`Create button keeps full ${lang} label without clipping or shifting (${theme})`, async ({
      page,
    }) => {
      for (const width of [1440, 1024, 800]) {
        await page.setViewportSize({ width, height: 700 });
        await open(
          page,
          { position: 'top', labels: 'beside', density: 'C', look: 'pills' },
          { lang, theme }
        );
        const create = page.locator('[data-sidebar-next-create]');
        await expect(create).toBeVisible();
        await expect(create).toHaveAttribute('aria-haspopup', 'dialog');
        await expect(create).toHaveAttribute('aria-label', expectedLabel);

        const measure = () =>
          page.evaluate(() => {
            const btn = document.querySelector<HTMLElement>(
              '[data-sidebar-next-create]'
            )!;
            const adjacent = document.querySelector<HTMLElement>(
              '[data-sidebar-next-search]'
            )!;
            const caption =
              btn.querySelector<HTMLElement>('[data-nav-caption]');
            const btnBox = btn.getBoundingClientRect();
            const adjacentBox = adjacent.getBoundingClientRect();
            const captionBox = caption?.getBoundingClientRect();
            return {
              x: Math.round(btnBox.x),
              width: Math.round(btnBox.width),
              overlapsSearch: btnBox.right > adjacentBox.left + 0.5,
              captionText: caption?.textContent ?? null,
              clipped: caption
                ? caption.scrollWidth > caption.clientWidth + 0.5 ||
                  (captionBox !== undefined &&
                    (captionBox.left < btnBox.left - 0.5 ||
                      captionBox.right > btnBox.right + 0.5))
                : false,
            };
          });

        const resting = await measure();
        if (width >= 1024) {
          expect(resting.captionText).toBe(expectedLabel);
          await expect(create.locator('[data-nav-shortcut]')).toHaveCount(1);
        } else {
          expect(resting.captionText).toBeNull();
        }
        expect(resting.clipped).toBe(false);
        expect(resting.overlapsSearch).toBe(false);

        await create.hover();
        expect(await measure()).toEqual(resting);

        await create.focus();
        expect(await measure()).toEqual(resting);
        expect(await cutTexts(page)).toEqual([]);
      }
    });

test('keeps help, settings and the account on the top bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await open(page, { position: 'top' });
  for (const id of ['brand', 'help', 'settings', 'account'])
    await expect(item(page, id)).toBeInViewport({ ratio: 1 });
});

for (const position of ['left', 'top'])
  for (const labels of ['none', 'below', 'beside'])
    for (const look of ['free', 'pills', 'capsule'])
      test(`opens with the navigation ${position}, names ${labels}, ${look}`, async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.setViewportSize({ width: 1280, height: 900 });
        await open(page, { position, labels, look });
        await expect(page.locator('[data-ui="top-nav-bar"]')).toHaveCount(
          position === 'top' ? 1 : 0
        );
        await item(page, 'documents').click();
        await expect(item(page, 'documents')).toHaveAttribute(
          'aria-current',
          'page'
        );
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(sideways).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      });

test('shows the rail when the top bar breaks', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, { position: 'top' }, { broken: '' });
  await expect(page.locator('[data-ui="sidebar-rail"]')).toBeVisible();
  await expect(item(page, 'settings')).toBeInViewport({ ratio: 1 });
  const content = (await page.locator('main').boundingBox())!;
  expect(content.x).toBeGreaterThan(0);
  expect(content.y).toBe(0);
});
