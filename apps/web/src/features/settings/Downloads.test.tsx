import {
  DEFAULT_LANGUAGE,
  Language,
  setInterfaceLanguage,
} from '@app/lib/i18n';
import { fireEvent, render, screen } from '@solidjs/testing-library';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const open = vi.hoisted(() => ({
  installers: [] as string[],
  phoneApps: [] as string[],
  mcp: false,
  roxd: false,
}));
vi.mock('@core/constant/availability', () => ({ OPEN: open }));
vi.mock('@app/lib/analytics/analytics-context', () => ({
  useAnalytics: () => ({ track: () => {} }),
}));
const openExternalUrl = vi.hoisted(() => vi.fn());
vi.mock('@core/util/url', async (original) => ({
  ...(await original<typeof import('@core/util/url')>()),
  openExternalUrl,
}));

import { Downloads } from './Downloads';

beforeAll(() => setInterfaceLanguage(Language.en));
afterAll(() => setInterfaceLanguage(DEFAULT_LANGUAGE));
beforeEach(() => {
  open.installers = [];
  open.phoneApps = [];
});

const store = (name: RegExp) =>
  screen.getByRole<HTMLButtonElement>('button', { name });

it('shows both phones with closed stores while no app is out', () => {
  render(() => <Downloads />);
  expect(screen.getByText('iPhone')).toBeTruthy();
  expect(screen.getByText('Android')).toBeTruthy();
  expect(store(/App Store/).disabled).toBe(true);
  expect(store(/Google Play/).disabled).toBe(true);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
});

it('never draws a code to scan', () => {
  open.phoneApps = ['ios', 'android'];
  render(() => <Downloads />);
  expect(screen.queryByRole('img')).toBeNull();
});

it('offers the Mac installer alone once only it is published', () => {
  open.installers = ['/download/mac'];
  render(() => <Downloads />);
  const links = screen.getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    'https://rox.one/download/mac',
  ]);
  expect(
    screen.getByText(
      'Requires macOS 14 (Sonoma) or later on a Mac with Apple silicon.'
    )
  ).toBeTruthy();
});

it('opens a store only once it lists Rox', () => {
  open.phoneApps = ['android'];
  render(() => <Downloads />);
  expect(store(/App Store/).disabled).toBe(true);
  fireEvent.click(store(/Google Play/));
  expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^https:\/\/play\.google\.com\//)
  );
});

it('never links to a store without a listing of its own', () => {
  open.phoneApps = ['ios'];
  render(() => <Downloads />);
  expect(store(/App Store/).disabled).toBe(true);
});
