import { type Browser, expect } from '@playwright/test';
import { PRODUCT_PAGES } from '../src/features/marketing/core/product-pages';

type Checked = { route: string; heading?: string; example: string };

const PAGES: readonly Checked[] = [
  ...Object.entries(PRODUCT_PAGES).map(([route, page]) => ({
    route,
    heading: page.heading,
    /** The card of the living example. */
    example: '.rx-stage .rs-host',
  })),
  { route: '/pricing', example: '.rx-plan' },
  { route: '/replace-apps', example: '.rx-costs' },
  { route: '/download', example: '.rx-hero .rx-button:visible' },
];
const AT_ONCE = 4;
const DEVICES = {
  phone: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
  },
  computer: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
} as const;
type Device = keyof typeof DEVICES;

/** Every page of the new template on a phone and a computer: its first paint
    before any script, then the living example and the width of the page. */
export async function verifyProductPages(browser: Browser, origin: string) {
  const waiting = (Object.keys(DEVICES) as Device[]).flatMap((device) =>
    PAGES.map((page) => ({ page, device }))
  );
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift())
        await verifyPage(browser, origin, next.page, next.device);
    })
  );
  console.log(
    `[prerender] ${PAGES.length} pages: first paint, examples and width on a phone and a computer verified`
  );
}

async function verifyPage(
  browser: Browser,
  origin: string,
  { route, heading, example }: Checked,
  device: Device
) {
  const page = await browser.newPage({
    ...DEVICES[device],
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(15000);
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (request) => {
    if (new URL(request.request().url()).origin !== origin)
      await request.abort();
    else {
      if (request.request().resourceType() === 'script') await scriptsReady;
      await request.continue();
    }
  });
  try {
    await page.goto(`${origin}${route}`, { waitUntil: 'commit' });
    const title = page.locator('.rx-hero h1');
    await expect(title, route).toBeVisible();
    if (heading) await expect(title).toHaveText(heading);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    // These must hold before the scripts can repair missing styles. A stale
    // list of assets once painted the header without its styles.
    const brand = await page.locator('.rx-header .rx-logo').boundingBox();
    expect(brand?.height, `${route}: first-paint logo height`).toBe(44);
    await expect(title).toHaveCSS('font-family', /Inter Variable/);
    await expect(title).toHaveCSS('font-weight', '300');
    await expect(page.locator(example).first(), route).toBeVisible();
    releaseScripts();
    await page.waitForSelector('#root[data-public-ready="true"]', {
      state: 'attached',
    });
    await expect(page.locator('h1'), route).toHaveCount(1);
    if (device === 'computer' && ['/email', '/pricing'].includes(route)) {
      const action = page.locator('.rx-inner a.rx-button:visible').first();
      await action.scrollIntoViewIfNeeded();
      const before = await action.boundingBox();
      await action.hover();
      await action.focus();
      await expect(action).toBeFocused();
      await expect(action).toHaveCSS('transform', 'none');
      expect(await action.boundingBox()).toEqual(before);
      await expect(page.locator('.rx-hero-text')).toHaveCSS('opacity', '1');
    }
    if (heading) {
      const scene = page.locator(example);
      await scene.scrollIntoViewIfNeeded();
      await expect(scene, `${route}: the example works`).toHaveAttribute(
        'data-live',
        'true'
      );
      if (route === '/databases') {
        const stage = page.locator('.rx-stage');
        const view = scene.locator('[data-view]');
        await expect(view).toHaveAttribute('data-view', 'table');
        await stage.getByRole('button', { name: 'Предыдущий шаг' }).click();
        await expect(view).toHaveAttribute('data-view', 'time');
        await stage.getByRole('button', { name: 'Следующий шаг' }).click();
        await expect(view).toHaveAttribute('data-view', 'table');
      }
    }
    const overflow = await page
      .locator('#app-scroll-root')
      .evaluate((scroller) => scroller.scrollWidth > scroller.clientWidth);
    expect(overflow, `${route}: no horizontal overflow on a ${device}`).toBe(
      false
    );
    expect(errors, `${route}: no browser errors`).toEqual([]);
  } finally {
    releaseScripts();
    await page.close();
  }
}
