/** Explicit policy: preparation never reads an origin, flag, or network client. */
export interface ImagePolicy {
  remote: 'allow' | 'block';
  /** Proxy for img[src], matching native authenticated-image support.
   * CSS/background images retain direct URLs under the remote policy. */
  proxyUrl?: string;
  /** HTTP(S) img[src] values starting with one of these are dropped before
   * proxying, so a host can withhold its own tracking pixels. */
  hiddenUrlPrefixes?: readonly string[];
  /** HTTP(S) img[src] values that show even while remote images are blocked:
   * files the host itself stores, whose loading tells no one else. */
  ownUrl?: (url: string) => boolean;
}

function cleanUrl(value: string): string {
  const url = Array.from(value)
    .filter((char) => char.charCodeAt(0) >= 0x20 && char.charCodeAt(0) !== 0x7f)
    .join('')
    .trim();
  return url.startsWith('//') ? `https:${url}` : url;
}

const isRemote = (url: string) => /^https?:\/\//i.test(url);
const hasScheme = (url: string) => /^[a-z][a-z\d+.-]*:/i.test(url);

/** Relative resources remain literal; only the browser resolves their base URL. */
export function imageUrl(
  value: string,
  policy: ImagePolicy
): string | undefined {
  const url = cleanUrl(value);
  if (/^cid:/i.test(url)) return `cid:${url.slice(4)}`;
  if (
    /^data:image\/(?:png|gif|jpe?g|webp|avif|bmp);base64,[a-z0-9+/=]+$/i.test(
      url
    )
  )
    return url;
  const blocked = policy.remote === 'block';
  if (!hasScheme(url)) return blocked ? undefined : url;
  if (!isRemote(url)) return;
  const direct = url.replace(/^https?:/i, (scheme) => scheme.toLowerCase());
  if (policy.hiddenUrlPrefixes?.some((prefix) => direct.startsWith(prefix)))
    return;
  if (blocked && !policy.ownUrl?.(direct)) return;
  if (!policy.proxyUrl) return direct;
  if (!/^https?:\/\//i.test(policy.proxyUrl)) return;
  return `${policy.proxyUrl}${policy.proxyUrl.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`;
}

/** Whether only `remote: 'block'` keeps this HTTP(S) image from loading. */
export function isBlockedImage(value: string, policy: ImagePolicy): boolean {
  return (
    policy.remote === 'block' &&
    isRemote(cleanUrl(value)) &&
    imageUrl(value, policy) === undefined &&
    imageUrl(value, { ...policy, remote: 'allow' }) !== undefined
  );
}

export function linkUrl(value: string): string | undefined {
  const url = cleanUrl(value);
  if (/^(?:https?:\/\/|mailto:|tel:|sms:|cid:)/i.test(url) || !hasScheme(url))
    return url;
}
