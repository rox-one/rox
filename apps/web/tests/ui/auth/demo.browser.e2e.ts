import { expect, type Page, test } from '@playwright/test';
import { FIXTURE_KEYS } from './fixture-keys';
import {
  expectLanded,
  fakeAuth,
  openFixture,
  signInWithCode,
} from './fixture-page';

async function verifyHandoff(page: Page, demo: 'contract' | 'support') {
  expect(new URL(page.url()).searchParams.has('roxDemo')).toBe(false);
  await expect(page.getByTestId('demo-case')).toHaveText(demo);
  const onboarding = await page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key) ?? 'null'),
    FIXTURE_KEYS.onboarding
  );
  expect(onboarding.viewer.tutorialComplete).toBe(true);
  expect(onboarding.emailAccounts).toEqual([]);
  const events = () =>
    page.evaluate(
      (key) => JSON.parse(sessionStorage.getItem(key) ?? '[]'),
      FIXTURE_KEYS.demoEvents
    );
  const expected = [
    { event: 'rox_demo_signed_in', data: { demo, arm: 'proof' } },
  ];
  expect(await events()).toEqual(expected);
  await page.reload();
  await expect(page.getByTestId('demo-case')).toHaveText(demo);
  expect(await events()).toEqual(expected);
}

test('demo handoff preserves the contract template when a new user skips inbox setup', async ({
  page,
}) => {
  await openFixture(page, '/app/signup?roxDemo=contract&roxHeadline=proof');
  await page.getByRole('button', { name: 'Продолжить с почтой' }).click();
  await signInWithCode(page, 'fresh@example.com', '919513');
  await expect(
    page.getByRole('heading', { name: 'Создайте рабочее пространство' })
  ).toBeVisible();
  await page.getByPlaceholder('username').fill('roxreviewer');
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: /Подключите рабочую/ })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Пропустить пока' }).click();
  await expect(
    page.getByRole('heading', { name: 'Подключите инструменты.' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Создайте организацию.' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Пропустить пока' }).click();
  await page.getByTestId('landed').waitFor();
  await expectLanded(page, '/home');
  expect((await fakeAuth(page)).user?.email).toBe('fresh@example.com');
  await verifyHandoff(page, 'contract');
});

test('demo handoff preserves support across returning sign-in without connecting an inbox', async ({
  page,
}) => {
  await openFixture(page, '/app/login?roxDemo=support&roxHeadline=proof');
  await page.getByRole('button', { name: 'Продолжить с почтой' }).click();
  await signInWithCode(page, 'returning@example.com', '919513');
  await page.getByTestId('landed').waitFor();
  await expectLanded(page, '/');
  expect((await fakeAuth(page)).user?.email).toBe('returning@example.com');
  await verifyHandoff(page, 'support');
});
