import { describe, expect, it } from 'vitest';
import {
  DESKTOP_DOWNLOAD_URLS,
  detectVisitorPlatform,
  installerFile,
  publishedInstallers,
  readInstallerFile,
} from './desktopDownloads';

describe('detectVisitorPlatform', () => {
  it.each([
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'macos'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 'linux'],
    ['Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:131.0)', 'linux'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'windows'],
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8)', undefined],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', undefined],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', undefined],
    ['', undefined],
  ])('detects %s', (userAgent, platform) => {
    expect(detectVisitorPlatform(userAgent)).toBe(platform);
  });

  it('tells an iPad from a Mac by its touch screen', () => {
    // iPadOS Safari's default, desktop-class user agent.
    const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
    expect(detectVisitorPlatform(IPAD, 5)).toBeUndefined();
    expect(detectVisitorPlatform(IPAD, 0)).toBe('macos');
  });
});

describe('publishedInstallers', () => {
  it('offers only what the switch opens, in one order', () => {
    expect(publishedInstallers([])).toEqual([]);
    expect(publishedInstallers(['/download/windows', '/download/mac'])).toEqual(
      ['macos', 'windows']
    );
    expect(publishedInstallers(Object.values(DESKTOP_DOWNLOAD_URLS))).toEqual([
      'macos',
      'windows',
      'linux',
    ]);
  });
});

describe('the file behind an installer link', () => {
  it.each([
    ['desktop-v2.6.0/Rox-2.6.0-macos-arm64.dmg', 'dmg', '2.6.0'],
    ['desktop-v2.5.0/Rox-2.5.0-macos-arm64.zip', 'zip', '2.5.0'],
    ['desktop-v2.5.0/Rox-2.5.0-x86_64-windows-setup.exe', 'exe', '2.5.0'],
    ['desktop-stable/Rox-macos-arm64.dmg', 'dmg', undefined],
  ])('reads %s', (name, kind, version) => {
    expect(
      readInstallerFile(
        `https://github.com/rox-one/rox/releases/download/${name}`
      )
    ).toEqual({ kind, version });
  });

  it('is one the page can explain for every published system', () => {
    const kinds = {
      macos: ['dmg', 'zip'],
      windows: ['exe'],
      linux: ['AppImage'],
    };
    for (const platform of publishedInstallers())
      expect(kinds[platform]).toContain(installerFile(platform).kind);
  });
});
