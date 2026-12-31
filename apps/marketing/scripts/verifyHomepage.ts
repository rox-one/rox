import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { type Browser, chromium, expect, type Page } from '@playwright/test';
import availability from '../seo/availability.json';
import { MODULES } from '../src/features/marketing/core/modules';
import { verifyProductPages } from './verifyProductPages';

const PAPER = 'rgb(250, 250, 248)';
const BLACK = 'rgb(12, 13, 14)';

export function serveMarketingBuild(directory: string) {
  return Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      let filename = path.resolve(
        directory,
        `.${pathname === '/' ? '/index.html' : pathname}`
      );
      if (!filename.startsWith(`${directory}/`))
        return new Response(null, { status: 404 });
      if (!path.extname(filename)) filename = path.join(filename, 'index.html');
      const file = Bun.file(filename);
      return (await file.exists())
        ? new Response(file)
        : new Response(null, { status: 404 });
    },
  });
}

/** Verify the prerendered homepage keeps its first paint while becoming interactive. */
export async function verifyHomepage(
  directory: string,
  browserType: typeof chromium = chromium
): Promise<void> {
  const server = serveMarketingBuild(directory);
  let browser: Browser | undefined;
  try {
    browser = await browserType.launch();
    const origin = `http://127.0.0.1:${server.port}`;
    // The light page is the default whatever the operating system asks for.
    for (const [viewport, colorScheme] of [
      [{ width: 1440, height: 1000 }, 'dark'],
      [{ width: 390, height: 844 }, 'light'],
    ] as const) {
      const label = `${browserType.name()} ${viewport.width}×${viewport.height} ${colorScheme}`;
      const isPhone = viewport.width < 768;
      const { page, errors, releaseScripts } = await openHeld(browser, origin, {
        viewport,
        colorScheme,
        isMobile: isPhone,
        hasTouch: isPhone,
      });
      try {
        const headingLocator = page.locator('.rx-hero h1');
        await headingLocator.waitFor({ state: 'visible' });
        // WebKit's fonts.ready can wait for the load event, which our held
        // module scripts deliberately prevent. Load the first-paint fonts directly.
        await page.evaluate(() =>
          Promise.all([
            document.fonts.load('32px "Inter Variable"'),
            document.fonts.load('32px "Inter Variable"', 'Универсальное'),
          ])
        );
        await expect(page.locator('.rx-story-paper h3')).toHaveText(
          'Счёт № 184 за март'
        );
        const heading = await headingLocator.elementHandle();
        if (!heading) throw new Error(`Homepage has no SSR heading (${label})`);
        const before = await heading.boundingBox();
        const initialText = await heading.textContent();
        await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
        await expect(page.locator('body')).toHaveCSS('background-color', PAPER);
        await expect(page.locator('.rx-home')).toHaveCSS(
          'background-color',
          PAPER
        );
        await expect(headingLocator).toHaveCSS('font-family', /Inter Variable/);
        // Section styles must also be linked before hydration.
        await expect(page.locator('.rx-home .rx-tile')).toHaveCount(
          MODULES.length
        );
        await expect(page.locator('.rx-bento').first()).toHaveCSS(
          'display',
          'grid'
        );
        if (isPhone) {
          // A page rule for wide screens once squeezed the cards on a phone.
          // Measure the border box: clientWidth excludes each card's 1px border.
          const narrow = await page
            .locator('.rx-bento')
            .first()
            .evaluate((grid) =>
              [...grid.children]
                .filter(
                  (card) =>
                    card.getBoundingClientRect().width < grid.clientWidth - 0.5
                )
                .map((card) => (card as HTMLElement).dataset.kind)
            );
          expect(narrow, `${label}: cards narrower than the screen`).toEqual(
            []
          );
        }

        releaseScripts();
        await page.waitForLoadState('load');
        await page.waitForSelector('#root[data-public-ready="true"]', {
          state: 'attached',
          timeout: 10000,
        });
        if (errors.length)
          throw new Error(
            `Homepage hydration failed (${label}): ${errors.join('; ')}`
          );
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          );
        });
        if (!(await heading.evaluate((element) => element.isConnected)))
          throw new Error(
            `Homepage replaced its first-painted heading during hydration (${label})`
          );
        if ((await heading.textContent()) !== initialText)
          throw new Error(
            `Homepage changed heading text during hydration (${label})`
          );
        const after = await heading.boundingBox();
        if (
          !before ||
          !after ||
          (['x', 'y', 'width', 'height'] as const).some(
            (key) => Math.abs(before[key] - after[key]) > 1
          )
        )
          throw new Error(
            `Homepage heading moved during hydration (${label}): ${JSON.stringify({ before, after })}`
          );
        await heading.dispose();

        await verifyTour(page, isPhone);
        await verifyMailTask(page, isPhone);
        // The code sample and the menus respond once hydrated.
        if (availability.mcp) {
          await page.getByRole('button', { name: 'MCP', exact: true }).click();
          await expect(page.getByText('claude mcp add')).toBeVisible();
        }
        // A still scene gives way to the working one when it enters view.
        const chat = page.locator('[data-kind="chat"]');
        await expect(chat.locator('.rs-chat-talk .rs-message')).toHaveCount(4);
        await chat.scrollIntoViewIfNeeded();
        await expect(chat.locator('.rs-host')).toHaveAttribute(
          'data-live',
          'true'
        );
        const reaction = chat.locator('.rs-like').last();
        await reaction.click();
        await expect(reaction).toHaveAttribute('aria-pressed', 'true');

        const navigation = page.getByRole('navigation', {
          name: 'Основная навигация',
        });
        if (isPhone)
          await page.getByRole('button', { name: 'Открыть меню' }).click();
        await navigation
          .getByRole('button', { name: 'Единое приложение' })
          .click();
        const mail = navigation.getByRole('link', { name: /^Почта/ });
        await expect(mail).toBeVisible();
        const overflow = await page
          .locator('#app-scroll-root')
          .evaluate((scroller) => scroller.scrollWidth > scroller.clientWidth);
        expect(overflow, `${label}: no horizontal overflow`).toBe(false);
        await mail.click();
        await expect(page).toHaveURL(`${origin}/email`);
        await verifySignupNavigation(page, origin);
        if (errors.length)
          throw new Error(`Homepage failed (${label}): ${errors.join('; ')}`);
        console.log(
          `[prerender] Homepage ${label}: SSR content, hydration, menus and signup routing verified`
        );
      } finally {
        releaseScripts();
        await page.close();
      }
    }
    if (browserType === chromium) {
      await verifyColdMail(browser, origin, directory);
      await verifyFallbacks(browser, origin);
    }
    await verifyStoredDarkPalette(browser, origin);
    await verifyDocumentation(browser, origin);
    if (browserType === chromium) await verifyProductPages(browser, origin);
  } finally {
    await browser?.close();
    server.stop(true);
  }
}

/** Exercise the prerendered result, keyboard and touch paths, and playback. */
async function verifyTour(page: Page, phone: boolean) {
  const tour = page.locator('.rx-linked');
  const paper = tour.locator('.rx-story-paper');
  const heading = paper.locator('h3');
  const start = tour.locator('.rx-story-play');
  await expect(start).toHaveCount(0);
  await expect(heading).toHaveText('Счёт № 184 за март');
  const sources = tour.locator('.rx-story-sources');
  const inspector = tour.getByRole('region', { name: 'Источник', exact: true });
  const steps = tour.locator('.rx-linked-item');
  const examples = [
    [
      'Поддержка',
      'Счёт № 184 за март',
      ['Не приходит счёт', 'Компания «Север»'],
    ],
    [
      'Договор',
      'Пункт 4.2, версия 3',
      [
        'Правки к договору',
        'Пункт 4.2, версия 2',
        'Согласовала Мария, юрист клиента',
      ],
    ],
    [
      'Встреча',
      'Проверить сайт на телефоне',
      ['Запуск сайта', 'Решение команды', 'Уточнили срок'],
    ],
  ] as const;
  for (const [name, title, originals] of examples) {
    await tour.getByRole('button', { name, exact: true }).click();
    await expect(heading).toHaveText(title);
    const result = await paper.innerText();
    const buttons = sources.getByRole('button');
    await expect(buttons).toHaveCount(originals.length);
    for (const [i, original] of originals.entries()) {
      const button = buttons.nth(i);
      if (phone) await button.tap();
      else await button.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await expect(inspector.getByRole('heading')).toHaveText(original);
      await expect(heading).toHaveText(title);
      await expect(paper.locator('mark')).toBeVisible();
      expect(result).toContain(await paper.locator('mark').innerText());
    }
    if (phone)
      await inspector.getByRole('button', { name: 'Закрыть источник' }).tap();
    else await page.keyboard.press('Escape');
    await expect(inspector).toHaveCount(0);
    await expect(buttons.last()).toBeFocused();
    await expect(paper.locator('mark')).toHaveCount(0);
  }

  const fact = paper.getByRole('button', { name: 'до среды, 18:00' });
  await fact.press('Enter');
  await expect(inspector.locator('mark')).toHaveText('в среду до 18:00');
  await page.keyboard.press('Escape');
  await expect(fact).toBeFocused();
  const toggle = tour.getByRole('checkbox', { name: 'Без чата' });
  await toggle.check();
  await expect(paper).toContainText('Срок нужно уточнить');
  await expect(paper).not.toContainText('18:00');
  await expect(sources.getByRole('button')).toHaveCount(2);
  await toggle.uncheck();
  await expect(fact).toBeVisible();
  await steps.last().press('Home');
  await expect(steps.first()).toBeFocused();
  await expect(heading).toHaveText('Запуск сайта');
  await steps.first().press('ArrowRight');
  await expect(steps.nth(1)).toBeFocused();
  await expect(heading).toHaveText('Решение команды');
  await tour.getByRole('button', { name: 'К результату' }).click();
  await expect(steps.last()).toBeFocused();

  const original = page.viewportSize();
  if (!original) throw new Error('Missing viewport');
  for (const width of phone ? [320, 360, 390] : [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: original.height });
    const clipped = await tour.evaluate((root) =>
      [root, ...root.querySelectorAll('button, .rx-story-paper')].some(
        (node) =>
          node.scrollWidth > node.clientWidth + 1 ||
          node.getBoundingClientRect().right > window.innerWidth
      )
    );
    expect(clipped, `Tour at ${width}px`).toBe(false);
  }
  await page.setViewportSize(original);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  if (!phone) {
    const signup = page.locator('[data-cta="hero"]');
    const box = await signup.boundingBox();
    if (!box) throw new Error('Missing signup link');
    await signup.hover({ position: { x: box.width - 2, y: box.height / 2 } });
    await expect(signup).toHaveCSS('transform', 'none');
    await expect(signup).toHaveCSS('translate', 'none');
    expect(await signup.boundingBox()).toEqual(box);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page
      .locator('#app-scroll-root')
      .evaluate((node) => (node.scrollTop = 0));
    const bounds = await sources.boundingBox();
    if (!bounds) throw new Error('Missing source links');
    expect(
      bounds.y + bounds.height,
      'Sources visible on a laptop'
    ).toBeLessThanOrEqual(768);
    await page.setViewportSize(original);
  }
  await start.click();
  await expect(tour).toHaveAttribute('data-playing', 'true');
  await expect(heading).toHaveText('Запуск сайта');
  const timeLeft = () =>
    tour
      .locator('.rx-play-icon circle')
      .last()
      .evaluate((ring) => parseFloat(getComputedStyle(ring).strokeDashoffset));
  await expect.poll(timeLeft).toBeLessThan(0.95);
  if (!phone)
    await expect(heading).toHaveText('Решение команды', { timeout: 10000 });
  await start.click();
  await expect(tour).toHaveAttribute('data-playing', 'false');
  await start.click();
  await tour.locator('.rx-linked-item').first().focus();
  await expect(tour).toHaveAttribute('data-playing', 'false');
  await start.click();
  await tour.getByRole('button', { name: /Заметка/ }).click();
  await expect(tour).toHaveAttribute('data-playing', 'false');
  await expect(heading).toHaveText('Решение команды');
  await start.click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(tour).toHaveAttribute('data-playing', 'false');
  await expect(start).toHaveCount(0);
  await tour.getByRole('button', { name: 'Поддержка', exact: true }).click();
}

async function verifyMailTask(page: Page, phone: boolean) {
  const deck = page.locator('[data-kind="mail"] .rs-deck');
  await deck.scrollIntoViewIfNeeded();
  await expect(deck.locator('.rs-host')).toHaveAttribute('data-live', 'true');
  if (!phone) {
    await deck.locator('.rs-panel').first().press('ArrowRight');
    const hint = deck.locator('[data-hint="part"]:focus');
    await expect(hint).toHaveAttribute('aria-describedby', 'rs-hint');
    await page
      .locator('#app-scroll-root')
      .evaluate((node) => (node.scrollTop = 0));
    await expect(hint).not.toHaveAttribute('aria-describedby', 'rs-hint');
    await deck.scrollIntoViewIfNeeded();
  }
  const create = deck.getByRole('button', {
    name: 'В задачу: письмо «Правки к договору»',
  });
  await expect(create).toBeVisible();
  await expect(create).toHaveCSS('opacity', '1');
  if (phone) await create.tap();
  else await create.press('Enter');
  const task = deck.getByRole('region', { name: /Задача из письма/ });
  await expect(task.getByRole('heading')).toHaveText(
    'Согласовать правки к договору'
  );
  await expect(task).toContainText('Посмотрел договор');
  const back = task.getByRole('button', { name: 'К письмам' });
  await expect(back).toBeFocused();
  await back.press('Escape');
  const reopen = deck.getByRole('button', {
    name: 'Открыть задачу: письмо «Правки к договору»',
  });
  await expect(reopen).toBeFocused();
  await reopen.click();
  await back.click();
  await expect(reopen).toBeFocused();
  const select = deck.getByRole('combobox');
  // Stepping inside an example must change its contents, not switch examples.
  await reopen.click();
  const next = deck.getByRole('button', { name: 'Следующий шаг' });
  if (phone) await next.tap();
  else await next.press('Enter');
  await expect(task).toHaveCount(0);
  const mailbox = deck.getByRole('group', { name: 'Почтовый ящик' });
  expect(
    await mailbox.evaluate((row) => row.scrollWidth <= row.clientWidth + 1)
  ).toBe(true);
  await expect(mailbox.getByRole('button', { pressed: true })).toHaveText(
    'Рабочий'
  );
  await deck.getByRole('button', { name: 'Предыдущий шаг' }).click();
  await expect(mailbox.getByRole('button', { pressed: true })).toHaveText(
    'Все ящики'
  );
  await expect(select).toHaveValue('0');
  await expect(deck).toHaveAttribute('data-playing', 'false');
  await select.selectOption('1');
  await expect(select).toHaveValue('1');
  await expect(deck.locator('.rs-mail')).toHaveCount(0);
  await select.selectOption('0');
  await expect(select).toHaveValue('0');
  await expect(reopen).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await deck.locator('.rs-deck-play').click();
  await expect(deck).toHaveAttribute('data-playing', 'true');
  await select.focus();
  await expect(deck).toHaveAttribute('data-playing', 'false');
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

/**
 * Open the home page and hold its scripts until the server-rendered page has
 * painted. This makes the comparisons deterministic even on a fast machine.
 */
async function openHeld(
  browser: Browser,
  origin: string,
  options: Parameters<Browser['newPage']>[0],
  prepare?: (page: Page) => Promise<void>
) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ...options });
  page.setDefaultTimeout(15000);
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin !== origin) {
      await route.abort();
      return;
    }
    if (route.request().resourceType() === 'script') await scriptsReady;
    await route.continue();
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (
      /hydration mismatch|Unable to initialize the public website/i.test(
        message.text()
      )
    )
      errors.push(message.text());
  });
  await prepare?.(page);
  await page.goto(origin, { waitUntil: 'commit' });
  return { page, errors, releaseScripts };
}

/**
 * A visitor who chose the dark palette gets it on the first paint of the
 * light prerendered page, keeps it through hydration, and can switch back.
 */
async function verifyStoredDarkPalette(
  browser: Browser,
  origin: string
): Promise<void> {
  const { page, releaseScripts } = await openHeld(
    browser,
    origin,
    // The operating system asks for light; only the stored choice counts.
    { viewport: { width: 1440, height: 1000 }, colorScheme: 'light' },
    async (page) => {
      await page.addInitScript(() => {
        if (!localStorage.getItem('macro-site-palette'))
          localStorage.setItem('macro-site-palette', 'dark');
      });
    }
  );
  try {
    const home = page.locator('.rx-home');
    await home.waitFor({ state: 'visible' });
    await expect(home).toHaveCSS('background-color', BLACK);
    releaseScripts();
    await page.waitForSelector('#root[data-public-ready="true"]', {
      state: 'attached',
    });
    await expect(home).toHaveCSS('background-color', BLACK);
    await page.getByRole('button', { name: 'Светлая тема' }).click();
    await expect(home).toHaveCSS('background-color', PAPER);
    expect(
      await page.evaluate(() => localStorage.getItem('macro-site-palette'))
    ).toBe('cream');
    console.log(
      '[prerender] Homepage dark palette: first paint, hydration and theme switch'
    );
  } finally {
    releaseScripts();
    await page.close();
  }
}

/** The documentation answers a plain question and keeps its menu in step. */
async function verifyDocumentation(
  browser: Browser,
  origin: string
): Promise<void> {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(15000);
  try {
    await page.goto(`${origin}/docs`, { waitUntil: 'load' });
    await page
      .getByRole('searchbox', { name: 'Поиск по документации' })
      .fill('как пригласить команду');
    await page
      .locator('.rx-search-result')
      .filter({ hasText: 'Команда и права' })
      .click();
    await expect(page).toHaveURL(`${origin}/docs/account/teams`);
    await expect(page.locator('h1')).toHaveText('Команда и права');
    const menu = page.getByRole('navigation', { name: 'Разделы документации' });
    await expect(menu.locator('[aria-current="page"]')).toHaveText(
      'Команда и права'
    );
    // Every section is unfolded, and the menu shows where the reader is.
    await expect(menu.locator('details:not([open])')).toHaveCount(0);
    await expect(menu.locator('[aria-current="page"]')).toBeInViewport();
    // The SDK page hands a coding agent its instructions.
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${origin}/sdk`, { waitUntil: 'load' });
    await page.waitForSelector('#root[data-public-ready="true"]', {
      state: 'attached',
    });
    await page.getByRole('button', { name: 'Настроить с помощью' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'буфер обмена' })
    ).toContainText('Промпт успешно скопирован в буфер обмена');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      '@rox-one/sdk'
    );
    // Links to the former place of a guide continue to its page.
    await page.goto(`${origin}/tasks#guide`, { waitUntil: 'load' });
    await expect(page).toHaveURL(`${origin}/docs/product/tasks`);
    console.log(
      '[prerender] Documentation: search, section menu, SDK prompt and old guide links verified'
    );
  } finally {
    await page.close();
  }
}

async function verifySignupNavigation(
  page: Page,
  origin: string
): Promise<void> {
  // App signup belongs to a separate application. A URL change alone
  // can pass while the website router renders an empty shell.
  await page.route(`${origin}/app/signup**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<h1>Signup application</h1>',
    })
  );
  for (const selector of ['[data-cta="hero"]', '[data-cta="header"]']) {
    await page.goBack();
    await page.waitForSelector('#root[data-public-ready="true"]', {
      state: 'attached',
    });
    await page
      .locator('.rx-linked-stories')
      .getByRole('button', { name: 'Встреча', exact: true })
      .click();
    await expect(page.locator('a.rx-nav-login')).toHaveAttribute(
      'href',
      '/app/login?roxDemo=meeting'
    );
    const path = '/app/signup?roxDemo=meeting';
    await expect(page.locator(selector)).toHaveAttribute('href', path);
    const signupUrl = origin + path;
    const [response] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url() === signupUrl &&
          response.request().isNavigationRequest()
      ),
      page.locator(selector).click(),
    ]);
    expect(response.ok()).toBe(true);
    await expect(page).toHaveURL(signupUrl);
    await expect(
      page.getByRole('heading', { name: 'Signup application' })
    ).toBeVisible();
  }
}

export const MAIL_GZIP_BUDGET = 134_000;

export function newMailPage(browser: Browser) {
  return browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
}

/** Start before navigation so moving work to the entry cannot hide bytes. */
export async function measureColdMail(
  page: Page,
  origin: string,
  directory: string,
  version: 'current' | 'baseline'
) {
  const errors: string[] = [];
  const chunks: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    // Include scripts outside the bundle, such as /rox-favicon.js.
    if (url.origin === origin && url.pathname.endsWith('.js'))
      chunks.push(url.pathname);
  });
  await page.goto(origin);
  await page.locator('#root[data-public-ready="true"]').waitFor({
    state: 'attached',
  });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const mail = page.locator('[data-kind="mail"] .rs-deck');
  const host = mail.locator('.rs-host');
  await expect(host).not.toHaveAttribute('data-live', 'true');
  await host.evaluate((node) => {
    const ready = new MutationObserver(() => {
      if (node.getAttribute('data-live') !== 'true') return;
      ready.disconnect();
      performance.measure('mail-ready', 'mail-scroll');
    });
    ready.observe(node, { attributeFilter: ['data-live'] });
    performance.mark('mail-scroll');
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await expect(host).toHaveAttribute('data-live', 'true');
  const step = mail.locator('.rs-deck-step-count');
  await expect(step).toContainText('2 из 7');
  await mail.getByRole('button', { name: 'Следующий шаг' }).tap();
  await expect(step).toContainText('3 из 7');
  // The original homepage had no deep links.
  if (version === 'current')
    await expect(page).toHaveURL(origin + '/?demo=mail&step=3');
  const ms = await page.evaluate(() =>
    Math.round(performance.getEntriesByName('mail-ready')[0].duration)
  );
  const bytes = chunks.reduce(
    (total, file) =>
      total + gzipSync(readFileSync(path.join(directory, file))).length,
    0
  );
  expect(errors).toEqual([]);
  return { ms, bytes, chunks, errors, mail };
}

/** Test the actual cold path before any other example or hint is used.
 * Machine load affects timings, so gate on work performed and a real tap. */
async function verifyColdMail(
  browser: Browser,
  origin: string,
  directory: string
) {
  const page = await newMailPage(browser);
  const positioning = /^floating-ui\.dom-.*\.js$/;
  try {
    await page.route('**/floating-ui.dom-*.js', (route) => route.abort());
    const { ms, bytes, chunks, errors, mail } = await measureColdMail(
      page,
      origin,
      directory,
      'current'
    );
    console.log(
      `[prerender] Cold Mail ready in ${ms} ms, ${bytes} bytes gzip across ${chunks.length} JS requests through the first tap`
    );
    expect(bytes).toBeLessThan(MAIL_GZIP_BUDGET);
    expect(
      chunks.filter((chunk) =>
        /^(conversations|floating-ui\.dom)-/.test(path.basename(chunk))
      )
    ).toEqual([]);
    await expect(
      page.locator('.rx-tile .rs-host[data-live="true"]')
    ).toHaveCount(1);

    // A failed positioning import must not break keyboard access or dismissal.
    await mail.locator('.rs-panel').first().press('ArrowRight');
    const hint = mail.locator('[data-hint="part"]:focus');
    await expect(hint).toHaveAttribute('aria-describedby', 'rs-hint');
    await expect
      .poll(() =>
        chunks.some((chunk) => positioning.test(path.basename(chunk)))
      )
      .toBe(true);
    await page
      .locator('#app-scroll-root')
      .evaluate((node) => (node.scrollTop = 0));
    await expect(hint).not.toHaveAttribute('aria-describedby', 'rs-hint');
    await expect(hint).toBeFocused();
    await expect(page.locator('#rs-hint')).toBeHidden();

    const other = page.locator('[data-kind="chat"]');
    await expect(other.locator('.rs-host')).not.toHaveAttribute(
      'data-live',
      'true'
    );
    const heading = other.locator('.rx-tile-head a');
    await heading.evaluate((element) =>
      (element as HTMLElement).focus({ preventScroll: true })
    );
    await expect(other.locator('.rs-host')).toHaveAttribute(
      'data-live',
      'true'
    );
    await expect(heading).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(other.getByRole('combobox').first()).toBeFocused();
    expect(errors).toEqual([]);
    console.log(
      '[prerender] Cold Mail: isolated first tap and hint fallback verified'
    );
  } finally {
    await page.close();
  }
}

async function verifyFallbacks(browser: Browser, origin: string) {
  for (const library of ['motionAnime', 'motionSprings']) {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let blocked = 0;
    await page.route('**/' + library + '-*.js', (route) => {
      blocked++;
      return route.abort();
    });
    try {
      await page.addInitScript(() => {
        localStorage.setItem(
          'onboarding-flow-step',
          JSON.stringify({ user: 'fixture', step: 'name' })
        );
      });
      await page.goto(origin + '/?headline=test');
      await page.waitForSelector('#root[data-public-ready="true"]', {
        state: 'attached',
      });
      const arm = await page.locator('html').getAttribute('data-rox-headline');
      expect(['team', 'proof']).toContain(arm);
      const tour = page.locator('.rx-linked');
      const steps = tour.locator('.rx-linked-item');
      await tour.locator('.rx-story-play').click();
      await expect.poll(() => blocked).toBeGreaterThan(0);
      await tour.getByRole('button', { name: 'Договор', exact: true }).click();
      for (const i of [2, 0, 4]) await steps.nth(i).press('Enter');
      await expect(steps.last()).toHaveAttribute('aria-current', 'step');
      await expect(steps.last()).toBeFocused();
      await tour
        .locator('.rx-story-sources')
        .getByRole('button', { name: 'Договор' })
        .click();
      await expect(tour.locator('del')).toHaveText('5 рабочих дней');
      await expect(tour.locator('ins')).toHaveText('10 рабочих дней');
      await tour.getByRole('button', { name: 'Поддержка' }).click();
      await tour.locator('.rx-story-play').click();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(tour).toHaveAttribute('data-playing', 'false');
      await steps.last().press('Enter');
      await tour.getByRole('button', { name: 'Попросить уточнить' }).click();
      await expect(tour.locator('.rx-story-paper')).toContainText(
        'Подтвердите получение'
      );
      await tour.getByRole('button', { name: 'Отменить' }).click();
      await expect(tour.locator('.rx-story-paper')).not.toContainText(
        'Подтвердите получение'
      );
      await tour.getByRole('button', { name: 'Одобрить' }).click();
      await expect(tour).toContainText(
        'Одобрено в демо · письмо не отправлено'
      );
      await tour.locator('.rx-story-fact').first().press('Enter');
      await expect(tour.locator('.rx-story-inspector mark')).toBeVisible();
      const cta = tour.getByRole('link', { name: 'Продолжить настройку' });
      const path = '/app/onboarding?roxDemo=support&roxHeadline=' + arm;
      await expect(cta).toHaveAttribute('href', path);
      await page.route('**/app/onboarding**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<h1>Onboarding</h1>' })
      );
      await cta.press('Enter');
      await expect(page).toHaveURL(origin + path);
      await expect(page.locator('h1')).toHaveText('Onboarding');
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }
}
