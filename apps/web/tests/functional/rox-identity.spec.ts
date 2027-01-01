import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import {
  letters,
  outlines,
  signatureMs,
} from '../../src/lib/core/identity/signature';

const route = '/tests/functional/rox-identity/index.html';

async function importProject(page: Page, json: string) {
  await page.locator('input[type=file]').setInputFiles({
    name: 'sequence.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  });
}

async function save(page: Page, name: string) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  return readFile(await (await event).path(), 'utf8');
}

test('the app mark repeats R, O and X in three colors without hover, for everyone', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(route);
  const mark = page.locator('svg[data-rox-state="idle"]').first();
  const stem = mark.locator('[data-rox-part="stem"]');
  const bowl = mark.locator('[data-rox-part="bowl"]');
  const leg = mark.locator('[data-rox-part="leg"]');
  await expect(stem).toHaveAttribute('d', /^M/);
  const watch = async () => {
    const poses = new Set<string>();
    for (let ms = 0; ms < signatureMs; ms += 40) {
      const pose = await Promise.all([
        stem.getAttribute('d'),
        bowl.getAttribute('d'),
        leg.getAttribute('d'),
      ]);
      poses.add(pose.join());
      await page.clock.runFor(40);
    }
    return poses;
  };
  // Cross the first seam before sampling.
  await page.clock.runFor(signatureMs + 200);
  const moving = await watch();
  for (const letter of letters)
    expect(moving).toContain(outlines(letter).join());
  const fill = (node: Element) => getComputedStyle(node).fill;
  const fills = await Promise.all(
    [stem, bowl, leg].map((part) => part.evaluate(fill))
  );
  expect(new Set(fills).size).toBe(3);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(100);
  const calm = await watch();
  for (const letter of letters) expect(calm).toContain(outlines(letter).join());
  expect(calm.size).toBeGreaterThan(60);
});

test('the pointer changes nothing on the tile and the letters go on', async ({
  page,
}) => {
  await page.goto(route);
  const tile = page.locator('svg.rox-live-mark').first();
  const path = tile.locator('[data-rox-part="stem"]');
  const plate = () => tile.locator('defs').evaluate((node) => node.outerHTML);
  await expect(path).toHaveAttribute('d', /^M/);
  const before = await plate();
  await tile.hover({ position: { x: 6, y: 6 } });
  await tile.hover({ position: { x: 40, y: 40 } });
  const poses = new Set<string | null>();
  await expect
    .poll(async () => poses.add(await path.getAttribute('d')).size)
    .toBeGreaterThan(3);
  expect(await plate()).toBe(before);
});

test('the mark takes a new theme in place and shows a failure on its corner', async ({
  page,
}) => {
  await page.goto(route);
  const mark = page.locator('svg.rox-live-mark');
  const letter = mark.locator('[data-rox-part="bowl"]');
  const signal = mark.locator('.rox-live-signal');
  const color = () =>
    letter.evaluate((node) =>
      getComputedStyle(node).getPropertyValue('--rox-mark-tone-1')
    );
  const blue = 'rgb(37, 134, 221)';
  await expect.poll(color).toBe(blue);
  await expect(signal).toHaveCSS('opacity', '0');
  const node = await letter.elementHandle();
  // Sampled on every frame: the letter fades with the tile and never jumps.
  const steps = letter.evaluate(
    (path) =>
      new Promise<number>((done) => {
        const seen = new Set<string>();
        const from = performance.now();
        const look = () => {
          seen.add(
            getComputedStyle(path).getPropertyValue('--rox-mark-tone-1')
          );
          if (performance.now() - from < 1500) requestAnimationFrame(look);
          else done(seen.size);
        };
        look();
      })
  );
  await page.getByRole('button', { name: 'Dark theme' }).click();
  expect(await steps).toBeGreaterThan(3);
  expect(await color()).not.toBe(blue);
  // The same letter goes on: a theme change must not restart the loop.
  expect(await letter.evaluate((now, before) => now === before, node)).toBe(
    true
  );
  await page.getByRole('button', { name: 'Fail' }).click();
  await expect(signal).toHaveCSS('opacity', '1');
  await expect(mark).toHaveAttribute('data-rox-state', 'error');
  await page.getByRole('button', { name: 'Settle' }).click();
  await expect(signal).toHaveCSS('opacity', '0');
  // A chosen finish no longer follows the theme.
  await page.getByRole('button', { name: /Clear/ }).click();
  await expect.poll(color).toBe(blue);
});

test('switches loops, scrubs the closing transition and reopens an edited project', async ({
  page,
}) => {
  await page.goto(route);
  const menu = page.getByRole('button', { name: /^Sequence/ });
  // The mark itself is the loader until a person picks a sequence.
  await expect(menu).toContainText('Rox');
  await expect(page.getByText('Edit steps')).toHaveCount(0);
  for (const name of [
    'Compass',
    'Bubble',
    'Sprint',
    'Ripple',
    'Classic',
    'Play',
  ]) {
    await menu.click();
    await page.getByRole('option', { name: new RegExp('^' + name) }).click();
    await expect(menu).toContainText(name);
  }
  await page.getByText('Edit steps', { exact: false }).click();
  const step = (n: number) =>
    page.getByRole('button', {
      name: new RegExp('^Step ' + n + ' ·'),
    });
  const preview = page.locator(
    'svg[data-rox-state="loading"] [data-rox-part="line"]'
  );
  const path = () => preview.getAttribute('d');
  await step(1).click();
  const first = await path();
  expect(first).toBeTruthy();
  await step(10).click();
  expect(await path()).not.toBe(first);
  await page.getByRole('slider', { name: 'Effect' }).press('End');
  await expect.poll(path).toBe(first);
  await page.getByRole('button', { name: 'Move left' }).click();
  await expect(step(9)).toHaveAttribute('aria-pressed', 'true');
  const scrub = page.getByRole('slider', { name: 'Effect' });
  await expect(scrub).toHaveValue('1000');
  await scrub.press('Home');
  const selectedPose = await path();
  const duration = page.getByRole('spinbutton', { name: 'Transition, ms' });
  await duration.fill('235');
  await duration.press('Tab');
  await expect.poll(path).toBe(selectedPose);
  await expect(scrub).toHaveValue('0');
  await page.getByRole('button', { name: /Prism/ }).click();
  const json = await save(page, 'Save JSON');
  const project = JSON.parse(json);
  expect(project.material).toBe('prism');
  expect(project.steps[8]).toMatchObject({ symbol: 1, move: 0.235 });
  await page.reload();
  expect(await save(page, 'Save JSON')).toBe(json);
  await page.getByRole('button', { name: 'Reset motion' }).click();
  await importProject(page, json);
  await expect(
    page.getByRole('button', { name: 'Reset motion' })
  ).toBeVisible();
  expect(await save(page, 'Save JSON')).toBe(json);
  await page.getByLabel('Animate', { exact: true }).click();
  const svg = await save(page, 'Save SVG');
  expect(svg).toContain('calcMode="discrete"');
  expect(svg).toContain('dur="4760ms"');
});

test.describe('touch and reduced motion', () => {
  test.use({
    hasTouch: true,
    viewport: { width: 375, height: 812 },
    contextOptions: { reducedMotion: 'reduce' },
  });

  test('preserves the last valid sequence at the limits and after bad input', async ({
    page,
  }) => {
    await page.goto(route);
    const project = (length: number) =>
      JSON.stringify({
        version: 4,
        format: 'rox-one',
        steps: Array(length).fill({ symbol: 9, fx: 71, hold: 0, move: 0.25 }),
      });
    await importProject(page, project(1));
    await page.getByText('Edit steps', { exact: false }).tap();
    const buttons = page.getByRole('button', { name: /^Step [0-9]+ ·/ });
    await expect(buttons).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Remove step' })).toHaveCount(
      0
    );
    await expect(
      page.getByRole('button', { name: 'Play', exact: true })
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Add step' }).tap();
    await expect(buttons).toHaveCount(2);
    await page.getByRole('button', { name: 'Remove step' }).tap();
    await expect(buttons).toHaveCount(1);
    await importProject(page, project(40));
    await expect(buttons).toHaveCount(40);
    await expect(page.getByRole('button', { name: 'Add step' })).toHaveCount(0);
    await importProject(page, project(41));
    await expect(page.getByText(/Invalid sequence/)).toBeVisible();
    await expect(buttons).toHaveCount(40);
    await importProject(page, '{');
    await expect(page.getByText(/Invalid sequence/)).toBeVisible();
    await expect(buttons).toHaveCount(40);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      )
    ).toBe(true);
  });
});
