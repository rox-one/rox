import { MemoryRouter, Route } from '@solidjs/router';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANDROID_PLAY_STORE_URL } from '../../features/marketing/core/desktopDownloads';
import { analytics } from '../utils/utilAnalytic';
import { RouteDownload } from './RouteDownload';

vi.mock('../utils/utilAnalytic', () => ({
  analytics: { trackPosthog: vi.fn() },
}));

const { open, publish } = vi.hoisted(() => {
  const open = { installers: [] as string[], phoneApps: [] as string[] };
  const publish = (installers: string[], phoneApps: string[] = []) =>
    Object.assign(open, { installers, phoneApps });
  return { open, publish };
});
vi.mock('../../features/marketing/core/availability', () => ({ OPEN: open }));

const MAC_AND_WINDOWS = ['/download/mac', '/download/windows'];

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64)';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';

function visitWith(userAgent: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  render(() => (
    <MemoryRouter>
      <Route path="/" component={RouteDownload} />
    </MemoryRouter>
  ));
}

const linksIn = (element: Element) =>
  within(element as HTMLElement)
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);
const heroLinks = () => linksIn(document.querySelector('.rx-hero')!);
const section = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  publish(MAC_AND_WINDOWS);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RouteDownload', () => {
  it('opens Rox in the browser while no app is published', () => {
    publish([]);
    visitWith(MAC);
    expect(heroLinks()).toEqual([['Открыть Rox', '/app']]);
    expect(screen.getAllByText('Скоро')).toHaveLength(5);
    expect(document.querySelector('a[href*="/download/"]')).toBeNull();
    expect(screen.queryByText(/раньше была программа/)).toBeNull();
  });

  it.each([MAC, WINDOWS, LINUX, IPHONE])(
    'leads with the browser on %s',
    (userAgent) => {
      visitWith(userAgent);
      expect(heroLinks()).toEqual([['Открыть в браузере', '/app']]);
    }
  );

  it('offers a desktop handoff instead of installer files on a phone', () => {
    visitWith(IPHONE);
    expect(
      screen.getByRole('button', { name: 'Скопировать ссылку для компьютера' })
    ).toBeTruthy();
    expect(document.querySelector('a[href^="/download/"]')).toBeNull();
  });

  it('gives every published file a card on desktop', () => {
    visitWith(LINUX);
    const files = section('Приложения для компьютера');
    expect(
      linksIn(files).filter(([, href]) => href?.startsWith('/download/'))
    ).toEqual([
      [expect.stringMatching(/^Скачать \w+ для Mac$/), '/download/mac'],
      ['Скачать exe для Windows', '/download/windows'],
    ]);
    expect(
      within(files).getAllByText(/^Предварительная версия \d/)
    ).toHaveLength(2);
  });

  it('says how to open both files and warns about the older app', () => {
    visitWith(MAC);
    expect(
      screen.getAllByRole('heading', { name: 'Как открыть' })
    ).toHaveLength(2);
    expect(screen.getByText(/нажмите «Всё равно открыть»/)).toBeTruthy();
    expect(screen.getByText(/«Выполнить в любом случае»/)).toBeTruthy();
    expect(
      screen.getByText(/раньше была программа .+ пока не устанавливайте/)
    ).toBeTruthy();
  });

  it('keeps what has no file as coming soon', () => {
    visitWith(MAC);
    const planned = section('Другие устройства');
    expect(within(planned).getAllByText('Скоро')).toHaveLength(3);
    expect(
      within(planned)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('strong')?.textContent)
    ).toEqual(['Linux', 'iPhone', 'Android']);
    expect(within(planned).queryByRole('link')).toBeNull();
  });

  it('links a phone app once its store has it', () => {
    publish(MAC_AND_WINDOWS, ['android']);
    visitWith(MAC);
    expect(linksIn(section('Другие устройства'))).toEqual([
      ['Скачать для Android', ANDROID_PLAY_STORE_URL],
    ]);
  });

  it('leaves installer clicks to the browser, not the router', () => {
    visitWith(MAC);
    const link = screen.getByRole('link', { name: /Скачать .* для Mac/ });
    expect(link.getAttribute('target')).toBe('_self');
    // Check routing after the delegated click handlers but before jsdom tries to navigate.
    let handled = false;
    window.addEventListener(
      'click',
      (event) => {
        handled = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true }
    );
    fireEvent.click(link);
    expect(handled).toBe(false);
  });

  it('puts compatibility and signature warnings before links without starting a download', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    visitWith(MAC);
    const link = screen.getByRole('link', { name: /Скачать .* для Mac/ });
    for (const warning of [
      /раньше была программа/,
      /Только Mac с Apple Silicon/,
      /без подписи Apple/,
    ]) {
      expect(
        screen.getByText(warning).compareDocumentPosition(link) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
    expect(screen.getByText(/На ARM откройте/)).toBeTruthy();
    cleanup();
    visitWith(MAC);
    expect(assign).not.toHaveBeenCalled();
    expect(analytics.trackPosthog).not.toHaveBeenCalled();
  });

  it('records which installer was clicked', () => {
    visitWith(WINDOWS);
    const link = screen.getByRole('link', { name: 'Скачать exe для Windows' });
    // jsdom cannot follow the installer link.
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(analytics.trackPosthog).toHaveBeenCalledExactlyOnceWith(
      'desktop_download_clicked',
      { platform: 'windows', source: 'marketing' }
    );
  });
});
