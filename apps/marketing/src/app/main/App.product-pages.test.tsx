import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PRODUCT_PAGES } from '../../features/marketing/core/product-pages';
import { App } from './App';

vi.mock('../../lib/theme/utils/themeUtils', () => ({
  applyTheme: () => {},
}));

beforeEach(() => {
  window.history.replaceState({}, '', '/email');
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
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

// Both addresses share one component, so the router keeps it mounted and only
// the text may change.
it('replaces the text and the title when moving between product pages', async () => {
  render(() => <App />);
  await screen.findByRole('heading', {
    level: 1,
    name: PRODUCT_PAGES['/email'].heading,
  });
  expect(document.title).toContain(PRODUCT_PAGES['/email'].seo.title);
  fireEvent.click(
    within(screen.getByRole('banner')).getAllByRole('link', {
      name: /^Задачи/,
      hidden: true,
    })[0]
  );
  await waitFor(() => expect(window.location.pathname).toBe('/tasks'));
  await screen.findByRole('heading', {
    level: 1,
    name: PRODUCT_PAGES['/tasks'].heading,
  });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(document.title).toContain(PRODUCT_PAGES['/tasks'].seo.title);
});
