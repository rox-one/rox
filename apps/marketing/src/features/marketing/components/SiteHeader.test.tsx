import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HEADER_ITEMS, type HeaderMenu } from '../core/site-links';
import { SiteHeader } from './SiteHeader';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () =>
    Object.assign(new EventTarget(), { matches: false })
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const menuButton = (name: string) => screen.getByRole('button', { name });
const menus = HEADER_ITEMS.filter(
  (item): item is HeaderMenu => 'groups' in item
);

it('opens one menu at a time and returns focus on Escape', () => {
  render(() => <SiteHeader />);
  const products = menuButton('Единое приложение');
  const extensions = menuButton('Расширения');
  expect(products.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('link', { name: /^Почта/ })).toBeNull();

  fireEvent.click(products);
  const links = menus[0]!.groups.flatMap((group) => group.items);
  for (const item of links)
    if (item.href)
      expect(
        screen
          .getByRole('link', { name: `${item.title} ${item.description}` })
          .getAttribute('href')
      ).toBe(item.href);
    else expect(screen.getByText(item.title).closest('a')).toBeNull();

  fireEvent.click(extensions);
  expect(products.getAttribute('aria-expanded')).toBe('false');
  expect(extensions.getAttribute('aria-expanded')).toBe('true');

  fireEvent.keyDown(extensions, { key: 'Escape' });
  expect(extensions.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(extensions);
});

it('shows an entry without an address as coming soon, not as a link', () => {
  render(() => <SiteHeader />);
  const planned = menus.flatMap((menu) =>
    menu.groups
      .flatMap((group) => group.items)
      .filter((link) => !link.href)
      .map((link) => ({ menu: menu.title, link }))
  );
  expect(planned.length).toBeGreaterThan(0);
  for (const { menu, link } of planned) {
    fireEvent.click(menuButton(menu));
    expect(screen.getByText(link.title).closest('a')).toBeNull();
    expect(
      within(screen.getByText(link.title)).getByText('Скоро')
    ).toBeTruthy();
  }
});

it('keeps the order of the sections and marks the changelog as new', () => {
  render(() => <SiteHeader />);
  const titles = HEADER_ITEMS.map((item) => item.title);
  expect(titles).toEqual([
    'Единое приложение',
    'ИИ',
    'Документация',
    'Тарифы',
    'Changelog',
    'Расширения',
  ]);
  expect(
    screen.getByRole('link', { name: 'Changelog New' }).getAttribute('href')
  ).toBe('/changelog');
});

it('opens the statistics, which live on another site, in a new tab', () => {
  render(() => <SiteHeader />);
  fireEvent.click(menuButton('ИИ'));
  const link = screen.getByRole('link', { name: /^Статистика/ });
  expect(link.getAttribute('href')).toBe('https://stats.rox.one');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toContain('noopener');
});

it('closes an open menu on a press outside the header', () => {
  render(() => <SiteHeader />);
  fireEvent.click(menuButton('Единое приложение'));
  fireEvent.pointerDown(document.body);
  expect(menuButton('Единое приложение').getAttribute('aria-expanded')).toBe(
    'false'
  );
});

it('closes an open menu when keyboard focus leaves the header', () => {
  render(() => (
    <>
      <SiteHeader />
      <button type="button">Дальше по странице</button>
    </>
  ));
  const products = menuButton('Единое приложение');
  fireEvent.click(products);
  products.focus();
  menuButton('Расширения').focus();
  expect(products.getAttribute('aria-expanded')).toBe('true');
  menuButton('Дальше по странице').focus();
  expect(products.getAttribute('aria-expanded')).toBe('false');
});

it('marks the section of the current page, not only the exact address', () => {
  render(() => <SiteHeader currentPath="/docs/product/email" />);
  const current = screen.getAllByRole('link', { current: 'page' });
  expect(current.map((link) => link.getAttribute('href'))).toEqual(['/docs']);
});

it('opens and closes the phone menu and returns focus to its button', () => {
  render(() => <SiteHeader />);
  const burger = menuButton('Открыть меню');
  fireEvent.click(burger);
  expect(burger.getAttribute('aria-expanded')).toBe('true');
  expect(burger.getAttribute('aria-label')).toBe('Закрыть меню');
  fireEvent.keyDown(burger, { key: 'Escape' });
  expect(burger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(burger);
});

it.each(['metaKey', 'ctrlKey'])(
  'opens search with %s and K, and walks its results',
  async (modifier) => {
    render(() => <SiteHeader />);
    const opener = menuButton('Расширения');
    opener.focus();
    const press = {
      key: 'k',
      code: 'KeyK',
      [modifier]: true,
      bubbles: true,
      cancelable: true,
    };
    const event = new KeyboardEvent('keydown', press);
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    const search = await screen.findByRole('searchbox');
    window.dispatchEvent(new KeyboardEvent('keydown', press));
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    fireEvent.focus(search);
    fireEvent.input(search, { target: { value: 'календрь' } });
    // The first search loads the index, which takes a while on a busy machine.
    await screen.findByRole(
      'link',
      { name: 'Календарь Продукт' },
      { timeout: 5000 }
    );
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('href')).toBe('/calendar');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(search);

    // The first Escape clears the text, the next one closes the dialog.
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search).toHaveProperty('value', '');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('searchbox')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  }
);

it('finds a guide by its English text and by its Russian title', async () => {
  render(() => <SiteHeader />);
  fireEvent.click(menuButton('Поиск по сайту'));
  const search = await screen.findByRole('searchbox');
  fireEvent.focus(search);
  for (const value of ['подключение по mcp', 'mcp server']) {
    fireEvent.input(search, { target: { value } });
    const results = await screen.findAllByRole('link', { name: /MCP/ });
    expect(results.map((link) => link.getAttribute('href'))).toContain(
      '/docs/AI/mcp/overview'
    );
  }
});
