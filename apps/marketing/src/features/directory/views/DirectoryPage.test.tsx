import { cleanup, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import DirectoryPage from './DirectoryPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('leads to rox.directory, with a link for a browser that stays', () => {
  const replace = vi.fn();
  vi.stubGlobal('location', { ...window.location, replace });
  document.head.replaceChildren();
  render(() => <DirectoryPage />);
  expect(replace).toHaveBeenCalledWith('https://rox.directory/');
  expect(screen.getByRole('link').getAttribute('href')).toBe(
    'https://rox.directory/'
  );
  expect(
    document.querySelector('meta[name="robots"]')?.getAttribute('content')
  ).toContain('noindex');
});
