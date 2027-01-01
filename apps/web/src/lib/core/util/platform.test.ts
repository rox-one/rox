/**
 * @vitest-environment jsdom
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

const os = vi.hoisted(() => ({ type: 'macos' }));
vi.mock('@tauri-apps/plugin-os', () => ({ type: () => os.type }));

const CHROMIUM =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36';
const WEBKIT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

/** The platform is found once per page, so each case loads its own module. */
async function framesOtherSites(
  shell: string | undefined,
  userAgent: string
): Promise<boolean> {
  vi.resetModules();
  if (shell) {
    os.type = shell;
    vi.stubGlobal('__TAURI_INTERNALS__', {});
  }
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  const { canFrameOtherSites } = await import('./platform');
  return canFrameOtherSites();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('canFrameOtherSites', () => {
  it.each([
    ['a web browser', undefined, WEBKIT, true],
    ['the macOS app on Chromium', 'macos', CHROMIUM, true],
    ['the Windows app', 'windows', `${CHROMIUM} Edg/151.0.0.0`, true],
    ['an older macOS app on WebKit', 'macos', WEBKIT, false],
    ['the Linux app', 'linux', WEBKIT, false],
    ['an iPhone', 'ios', WEBKIT, false],
    ['Android, whose webview is Chromium too', 'android', CHROMIUM, false],
  ])('in %s', async (_name, shell, userAgent, expected) => {
    expect(await framesOtherSites(shell, userAgent)).toBe(expected);
  });
});
