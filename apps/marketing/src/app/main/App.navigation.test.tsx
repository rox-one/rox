import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

vi.mock('../../features/marketing/views/HomePage', () => ({
  HomePage: () => <h1>Homepage</h1>,
}));
vi.mock('../../features/marketing/views/ProductPage', () => ({
  default: () => <h1>Channels</h1>,
}));
vi.mock('../../lib/theme/utils/themeUtils', () => ({
  applyTheme: () => {},
}));

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)',
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('scrollTo', () => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps the same header when navigating Home to Chat and back', async () => {
  render(() => <App />);
  const header = screen.getByRole('banner');
  // The link sits in the closed products menu.
  fireEvent.click(
    within(header).getAllByRole('link', { name: /^Чаты/, hidden: true })[0]
  );
  await screen.findByRole('heading', { name: 'Channels' });
  await waitFor(() => expect(window.location.pathname).toBe('/channels'));
  expect(screen.getByRole('banner')).toBe(header);
  fireEvent.click(within(header).getAllByRole('link', { name: /Rox/ })[0]);
  await screen.findByRole('heading', { name: 'Homepage' });
  await waitFor(() => expect(window.location.pathname).toBe('/'));
  expect(screen.getByRole('banner')).toBe(header);
});
