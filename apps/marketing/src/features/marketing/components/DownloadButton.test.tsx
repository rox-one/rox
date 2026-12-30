import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { takeAskedInstaller } from '../core/desktopDownloads';
import { DownloadButton } from './DownloadButton';

vi.mock('../core/availability', () => ({
  OPEN: {
    installers: ['/download/mac', '/download/windows'],
    phoneApps: [],
  },
}));

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64)';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';

function visitWith(userAgent: string, touch = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: touch }));
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  render(() => <DownloadButton />);
  const link = screen.getByRole('link');
  // jsdom cannot follow the link.
  link.addEventListener('click', (event) => event.preventDefault());
  return link;
}

afterEach(() => {
  cleanup();
  takeAskedInstaller();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  [MAC, 'Скачать для Mac с Apple Silicon', 'macos'],
  [WINDOWS, 'Скачать для Windows', 'windows'],
])('names the computer and asks for its file: %s', (userAgent, text, file) => {
  const link = visitWith(userAgent);
  expect(link.textContent).toBe(text);
  expect(link.getAttribute('href')).toBe('/download');
  fireEvent.click(link);
  expect(takeAskedInstaller()).toBe(file);
  expect(takeAskedInstaller()).toBeUndefined();
});

it('omits the Mac Apple Silicon and Intel requirement notice', () => {
  visitWith(MAC);
  expect(
    screen.queryByText(/Mac с процессором Apple|На Mac с Intel/)
  ).toBeNull();
});

it.each([LINUX, IPHONE])('only opens the page on %s', (userAgent) => {
  const link = visitWith(userAgent);
  expect(link.textContent).toBe('Скачать');
  fireEvent.click(link);
  expect(takeAskedInstaller()).toBeUndefined();
});

it('names no file on a Windows tablet, where the page hides them', () => {
  expect(visitWith(WINDOWS, true).textContent).toBe('Скачать');
});

it('forgets a request whose page never opened', () => {
  vi.useFakeTimers();
  fireEvent.click(visitWith(MAC));
  vi.advanceTimersByTime(60_000);
  expect(takeAskedInstaller()).toBeUndefined();
});

it('asks for nothing when the page opens in a new tab', () => {
  fireEvent.click(visitWith(MAC), { metaKey: true });
  expect(takeAskedInstaller()).toBeUndefined();
});
