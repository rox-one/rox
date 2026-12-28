import downloadRedirects from '../../../../seo/download-redirects.json';
import { OPEN } from './availability';

export const DESKTOP_RELEASE_URL = 'https://github.com/rox-one/rox/releases';

export const IOS_APP_STORE_URL =
  'https://apps.apple.com/us/app/macro-app/id6743133649';
export const ANDROID_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.rox.one.mobile';

/** Desktop systems Rox has or plans an installer for, in display order. */
export const DESKTOP_PLATFORMS = ['macos', 'windows', 'linux'] as const;

export type DesktopPlatform = (typeof DESKTOP_PLATFORMS)[number];

/**
 * Each installer's link. The site redirects it to the file named in
 * `seo/download-redirects.json`, the one place that knows the current release.
 */
export const DESKTOP_DOWNLOAD_URLS = {
  macos: '/download/mac',
  windows: '/download/windows',
  linux: '/download/linux',
} as const satisfies Record<DesktopPlatform, keyof typeof downloadRedirects>;

export const DESKTOP_PLATFORM_DETAILS: Record<
  DesktopPlatform,
  {
    label: string;
    /** The visitor's computer, as a button names it. */
    visitor: string;
    requirement: string;
    /** What to do on a computer of this system the file does not run on. */
    otherwise?: string;
  }
> = {
  macos: {
    label: 'Mac',
    visitor: 'Mac с Apple Silicon',
    requirement: 'Mac с процессором Apple (M1 или новее), macOS 14 или новее',
    otherwise: 'На Mac с Intel Rox работает в браузере.',
  },
  windows: {
    label: 'Windows',
    visitor: 'Windows',
    requirement: 'Windows 10 или 11, 64-разрядная, процессор Intel или AMD',
  },
  linux: {
    label: 'Linux',
    visitor: 'Linux',
    requirement: 'AppImage для x86_64',
  },
};

export type InstallerFile = {
  /** What the file is, by the end of its name: `dmg`, `zip`, `exe`. */
  kind: string;
  /** The release in the name of the file, when it says one. */
  version: string | undefined;
};

/** What the address of an installer says about the file behind it. */
export function readInstallerFile(address: string): InstallerFile {
  const name = address.slice(address.lastIndexOf('/') + 1);
  return {
    kind: name.slice(name.lastIndexOf('.') + 1),
    version: /-(\d+\.\d+\.\d+)-/.exec(name)?.[1],
  };
}

export const installerFile = (platform: DesktopPlatform) =>
  readInstallerFile(downloadRedirects[DESKTOP_DOWNLOAD_URLS[platform]]);

/** Every system with a published installer, so a link never leads nowhere. */
export function publishedInstallers(
  open: readonly string[] = OPEN.installers
): DesktopPlatform[] {
  return DESKTOP_PLATFORMS.filter((name) =>
    open.includes(DESKTOP_DOWNLOAD_URLS[name])
  );
}

/**
 * iPadOS Safari asks for desktop sites with a Mac user agent; only its touch
 * screen tells it apart from a Mac.
 */
function isIpad(userAgent: string, maxTouchPoints: number): boolean {
  return /macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

/** The visitor's desktop operating system; phones, tablets and others are undefined. */
export function detectVisitorPlatform(
  userAgent: string,
  maxTouchPoints = 0
): DesktopPlatform | undefined {
  if (/android|iphone|ipad|ipod|\bCrOS\b/i.test(userAgent)) return undefined;
  if (isIpad(userAgent, maxTouchPoints)) return undefined;
  if (/macintosh|mac os x/i.test(userAgent)) return 'macos';
  if (/windows/i.test(userAgent)) return 'windows';
  if (/linux/i.test(userAgent)) return 'linux';
  return undefined;
}

/** The published installer for the computer in front of the visitor, if any. */
export function visitorInstaller(
  installers: readonly DesktopPlatform[] = publishedInstallers()
): DesktopPlatform | undefined {
  // The styles hide the files from such a device (`.rx-computer-only`).
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches)
    return undefined;
  const visitor = detectVisitorPlatform(
    navigator.userAgent,
    navigator.maxTouchPoints
  );
  return installers.find((name) => name === visitor);
}

/** The page opens at once; a request older than this belongs to a visit that
    never reached it. */
const ASKED_FOR_MS = 15_000;

let asked: { platform: DesktopPlatform; at: number } | undefined;

/** Has the download page start this file when it opens. */
export function askForInstaller(platform: DesktopPlatform | undefined) {
  asked = platform && { platform, at: Date.now() };
}

/** The file asked for on the way here. It is given once, so coming back to the
    page does not start it again. */
export function takeAskedInstaller(): DesktopPlatform | undefined {
  const request = asked;
  asked = undefined;
  if (request && Date.now() - request.at < ASKED_FOR_MS)
    return request.platform;
  return undefined;
}

export type PhonePlatform = 'ios' | 'android';

export const PHONE_STORE_URLS: Record<PhonePlatform, string> = {
  ios: IOS_APP_STORE_URL,
  android: ANDROID_PLAY_STORE_URL,
};
