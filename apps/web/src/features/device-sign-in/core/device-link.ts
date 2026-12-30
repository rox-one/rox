/** The page a phone opens from the QR code on a signed-in device. */
export const LINK_DEVICE_PATH = '/link-device';

/** The code travels after `#`, so no server or referrer ever sees it. */
export function deviceLinkUrl(origin: string, code: string): string {
  return `${origin}/app${LINK_DEVICE_PATH}#${encodeURIComponent(code)}`;
}

export function deviceLinkCode(hash: string): string | undefined {
  try {
    return decodeURIComponent(hash.replace(/^#/, '')) || undefined;
  } catch {
    return undefined;
  }
}
