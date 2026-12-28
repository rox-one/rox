/** @vitest-environment jsdom */
import 'fake-indexeddb/auto';
import {
  interfaceLanguageReady,
  Language,
  setInterfaceLanguage,
} from '@app/lib/i18n';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AccountScopeProvider } from '../AccountScopeContext';
import { createHttpRoxAccountClient } from '../api';
import { PublicProfileWindow } from '../PublicProfileWindow';
import type { AccountIdentity } from '../types';

const mocks = vi.hoisted(() => ({
  platformFetch: vi.fn<typeof fetch>(),
  openExternalUrl: vi.fn(),
}));

vi.mock('@core/util/platformFetch', () => ({
  platformFetch: mocks.platformFetch,
}));
vi.mock('@core/util/url', async (original) => ({
  ...(await original<typeof import('@core/util/url')>()),
  openExternalUrl: mocks.openExternalUrl,
}));
vi.mock('@core/context/user', () => ({
  useUserId: () => () => 'user-1',
  useEmail: () => () => 'login@example.com',
}));
vi.mock('@queries/team/teams', () => ({
  useUserTeamsQuery: () => ({ isSuccess: true, data: [] }),
  useCurrentTeamQuery: () => ({ isSuccess: false, data: null }),
}));

const ACCOUNT: AccountIdentity = {
  accountId: 'acct-1',
  displayName: 'Alice Novak',
  handle: 'alice',
  externalSignInEmail: 'login@example.com',
  teams: [],
};

const PROFILE = {
  visibility: 'public',
  handle: 'alice',
  displayName: 'Alice Novak',
  bio: 'Пишу о картах',
  showRoxEmail: false,
  links: [
    { label: 'Сайт', url: 'https://example.com/me' },
    { label: 'Плохая', url: 'javascript:alert(1)' },
  ],
  channels: [{ slug: 'maps', title: 'Карты недели', posts: [] }],
  pages: [
    {
      slug: 'atlas',
      title: 'Атлас 2027',
      description: 'Публичная заметка',
      entityKind: 'document',
      publishedAt: '2026-12-28T10:00:00Z',
      customDomainHostname: 'notes.alice.example',
    },
  ],
  allowIndexing: false,
};

const answer = (status: number, body: unknown) =>
  mocks.platformFetch.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status })
  );

function openWindow() {
  render(() => (
    <AccountScopeProvider
      account={() => ACCOUNT}
      client={createHttpRoxAccountClient()}
    >
      <PublicProfileWindow handle="alice" open onOpenChange={() => {}} />
    </AccountScopeProvider>
  ));
}

beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  setInterfaceLanguage(Language.ru);
  await interfaceLanguageReady(2000);
  mocks.platformFetch.mockReset();
  mocks.openExternalUrl.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows the page a signed-out visitor gets, asked for without the session', async () => {
  answer(200, PROFILE);
  openWindow();

  expect(await screen.findByText('Пишу о картах')).toBeTruthy();
  expect(screen.getByText('rox.one/@alice')).toBeTruthy();
  expect(screen.getByText('Карты недели')).toBeTruthy();
  expect(screen.getByText('Атлас 2027')).toBeTruthy();
  fireEvent.click(screen.getByText('Атлас 2027'));
  expect(mocks.openExternalUrl).toHaveBeenLastCalledWith(
    'https://notes.alice.example/atlas'
  );
  expect(screen.getByText('Адрес @rox.one скрыт от гостей.')).toBeTruthy();
  expect(document.body.textContent).not.toContain('login@example.com');

  const [url, init] = mocks.platformFetch.mock.calls[0]!;
  expect(String(url)).toMatch(/\/public\/profiles\/alice$/);
  expect(init?.credentials).toBe('omit');
});

it('opens safe links outside and drops unsafe links', async () => {
  answer(200, PROFILE);
  openWindow();

  fireEvent.click(await screen.findByRole('button', { name: 'Сайт' }));
  expect(mocks.openExternalUrl).toHaveBeenLastCalledWith(
    'https://example.com/me'
  );
  expect(screen.queryByText('Плохая')).toBeNull();
});

it('says that nothing is published when the profile is closed', async () => {
  answer(404, { error: 'not_found' });
  openWindow();

  expect(
    await screen.findByText('Здесь пока ничего не опубликовано')
  ).toBeTruthy();
});

it('loads the page again after a failure', async () => {
  answer(500, {});
  openWindow();
  await screen.findByText('Страница не загрузилась');

  answer(200, PROFILE);
  fireEvent.click(screen.getByRole('button', { name: 'Обновить страницу' }));
  await waitFor(() => expect(screen.getByText('Пишу о картах')).toBeTruthy());
});
