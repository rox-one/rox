import { expect, type Page, test } from '@playwright/test';

const fixture = '/tests/functional/bot-chat-shortcuts/index.html';

async function openFixture(page: Page, width?: number) {
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('https://**', (route) => route.abort());
  await page.route('**/__macro_dev/**', (route) => route.abort());
  await page.goto(width ? `${fixture}?width=${width}` : fixture);
}

async function boxes(page: Page) {
  const shortcuts = page.getByRole('navigation');
  await expect(shortcuts.getByRole('button')).toHaveCount(6);
  const [row, composer, pane] = await Promise.all([
    shortcuts.boundingBox(),
    page.getByTestId('composer').boundingBox(),
    page.getByTestId('pane').boundingBox(),
  ]);
  return { row: row!, composer: composer!, pane: pane! };
}

test("a bot's shortcuts keep to the message column in a wide pane", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openFixture(page, 1400);
  const { row, composer } = await boxes(page);
  expect(composer.width).toBe(920);
  expect(row.x).toBeCloseTo(composer.x, 0);
  expect(row.width).toBeCloseTo(composer.width, 0);
});

for (const width of [400, 700])
  test(`a bot's shortcuts stay inside a ${width}px pane`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, width);
    const { row, pane } = await boxes(page);
    expect(row.x).toBeGreaterThanOrEqual(pane.x);
    expect(row.x + row.width).toBeLessThanOrEqual(pane.x + pane.width);
  });

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("a bot's shortcuts scroll inside the screen", async ({ page }) => {
    await openFixture(page);
    const { row } = await boxes(page);
    expect(row.x).toBeGreaterThanOrEqual(0);
    expect(row.x + row.width).toBeLessThanOrEqual(390);
    const last = page.getByRole('navigation').getByRole('button').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
  });
});
