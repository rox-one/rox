import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DownloadButton } from './DownloadButton';

function visit(userAgent: string, touches = 0) {
  const writeText = vi.fn();
  vi.stubGlobal('navigator', {
    userAgent,
    maxTouchPoints: touches,
    clipboard: { writeText },
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  render(() => <DownloadButton />);
  return writeText;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DownloadButton', () => {
  it.each(['Macintosh; Intel Mac OS X', 'Windows NT 10.0; ARM64', 'Linux'])(
    'offers the chooser without assuming architecture on %s',
    (agent) => {
      visit(agent);
      expect(screen.getByRole('link').getAttribute('href')).toBe('/download');
      expect(screen.queryByText(/Скачать для/)).toBeNull();
    }
  );

  it.each(['iPhone', 'Linux; Android 14', 'Macintosh; Intel Mac OS X'])(
    'opens the web app and copies the chooser on %s',
    async (agent) => {
      const copy = visit(agent, 5);
      expect(screen.getByRole('link').getAttribute('href')).toBe('/app');
      fireEvent.click(screen.getByRole('button'));
      await screen.findByText('Ссылка скопирована');
      expect(copy).toHaveBeenCalledExactlyOnceWith(
        window.location.origin + '/download'
      );
    }
  );

  it('shows a selectable address if copy is denied', async () => {
    visit('iPhone').mockRejectedValue(new Error('denied'));
    fireEvent.click(screen.getByRole('button'));
    await screen.findByText(window.location.origin + '/download');
  });
});
