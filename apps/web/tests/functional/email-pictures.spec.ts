import { expect, type Page, test } from '@playwright/test';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="blue"/></svg>';

/** The pictures asked for so far, straight or through the image proxy. */
async function open(
  page: Page,
  body: 'table' | 'plain' | 'rox'
): Promise<string[]> {
  const asked: string[] = [];
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('**/__macro_dev/**', (route) => route.abort());
  await page.route('https://**', (route) => route.abort());
  await page.route(/pictures\.test/, (route) => {
    asked.push(decodeURIComponent(route.request().url()));
    return route.fulfill({ contentType: 'image/svg+xml', body: SVG });
  });
  await page.goto(
    `/tests/functional/email-draft-reply/index.html?pictures=${body}`
  );
  await expect(page.locator('[contenteditable="true"]')).toBeVisible({
    timeout: 60_000,
  });
  return asked;
}
const names = (asked: string[]) =>
  [
    ...new Set(asked.map((url) => /pictures\.test\/(\w+)/.exec(url)?.[1])),
  ].sort();

for (const body of ['table', 'plain'] as const) {
  const every = body === 'table' ? ['cell', 'one', 'two'] : ['one', 'two'];

  // When this fails, opening an email asks another site for its pictures by
  // itself, one press leaves some out, or collapsing the email forgets it.
  test(`a ${body} email's pictures load after one press`, async ({ page }) => {
    const asked = await open(page, body);
    const show = page.getByRole('button', { name: 'Show images' });
    await expect(show).toBeVisible();
    await page.waitForTimeout(1000);
    expect(asked).toEqual([]);

    await show.click();
    await expect.poll(() => names(asked)).toEqual(every);
    await expect(show).toHaveCount(0);
    const toggle = page.getByRole('button', { name: 'Toggle email' });
    await toggle.click();
    await toggle.click();
    await expect(page.getByAltText('one').first()).toBeVisible();
    await expect(show).toHaveCount(0);
  });
}

// When this fails, pressing one picture of an email written in Rox leaves the
// others waiting.
test('one press shows every picture of a Rox email', async ({ page }) => {
  const asked = await open(page, 'rox');
  const waiting = page.locator('[data-external-media="image"]');
  await expect(waiting).toHaveCount(2);
  await page.waitForTimeout(1000);
  expect(asked).toEqual([]);
  await waiting.first().click();
  await expect.poll(() => names(asked)).toEqual(['one', 'two']);
  await expect(waiting).toHaveCount(0);
});

// When this fails, replying to an email loads the pictures it quotes as the
// quote is built or the draft is saved, the press in the quote does nothing, or
// the saved reply lost the pictures.
test('a reply quotes pictures without loading them', async ({ page }) => {
  const asked = await open(page, 'table');
  const editor = page.locator('[contenteditable="true"]').first();
  await editor.click();
  await page.keyboard.type('Thanks');
  const saved = page.getByTestId('saved-body');
  await expect.poll(() => saved.textContent()).toContain('Thanks');
  await page
    .getByRole('button', { name: /quoted/i })
    .last()
    .click();
  const load = editor.locator('[data-external-media]');
  await expect(load).toBeVisible();
  await page.waitForTimeout(1000);
  expect(asked).toEqual([]);

  await load.click();
  await expect.poll(() => names(asked)).toEqual(['cell', 'one', 'two']);
  await expect(load).toHaveCount(0);
  await editor.getByText('Thanks').click();
  await page.keyboard.type(' again');
  await expect.poll(() => saved.textContent()).toContain('again');
  expect(await saved.textContent()).toContain('https://pictures.test/two.svg');
});
