// @ts-expect-error -- the build puts the file in as text
import ssoText from '../../../tooling/site_sign_in/rox-sso.js' with {
  type: 'text',
};
import { ICON, ORIGIN, render, SIGN_IN_RETURN } from './pages';
// @ts-expect-error -- the build puts the file in as text
import cssText from './site.css' with { type: 'text' };
// @ts-expect-error -- the build puts the file in as text
import jsText from './site.js' with { type: 'text' };

const css: string = cssText;
const js: string = jsText;
const sso: string = ssoText;

/** Short hash of the styles and the script, for their address. */
function hash(text: string): string {
  let value = 5381;
  for (let i = 0; i < text.length; i++)
    value = ((value * 33) ^ text.charCodeAt(i)) >>> 0;
  return value.toString(36);
}

const version = hash(css + js + sso);
const { pages, missing } = render(version);

const SECURITY = {
  'content-security-policy':
    "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src https://app.rox.one; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
};

const SHORT = 'public, max-age=300';
/**
 * Cloudflare must not rewrite the pages: its mail protection breaks mailto, and
 * its visitor counter is a script that the content policy blocks.
 */
const PAGE = `${SHORT}, no-transform`;
const LONG = 'public, max-age=31536000, immutable';

const FILES: Record<string, [type: string, body: string, cache: string]> = {
  '/site.css': ['text/css; charset=utf-8', css, LONG],
  '/site.js': ['text/javascript; charset=utf-8', js, LONG],
  '/rox-sso.js': ['text/javascript; charset=utf-8', sso, LONG],
  '/rox-sso': [
    'text/html; charset=utf-8',
    SIGN_IN_RETURN(version),
    'no-store, no-transform',
  ],
  '/icon.svg': ['image/svg+xml', ICON, SHORT],
  '/robots.txt': [
    'text/plain; charset=utf-8',
    `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`,
    SHORT,
  ],
  '/sitemap.xml': [
    'application/xml; charset=utf-8',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[
      ...pages.keys(),
    ]
      .map((path) => `<url><loc>${ORIGIN}${path}</loc></url>`)
      .join('')}</urlset>\n`,
    SHORT,
  ],
};

const reply = (
  status: number,
  type: string,
  body: BodyInit | null,
  cache: string
) =>
  new Response(body, {
    status,
    headers: { 'content-type': type, 'cache-control': cache, ...SECURITY },
  });

/**
 * The fonts of rox.one, passed on from this address: rox.one does not allow
 * other sites to load them. Without them the page falls back to system fonts.
 */
const FONTS: Record<string, string> = {
  '/inter.woff2': 'https://rox.one/fonts/inter-variable.woff2',
  '/inter-cyrillic.woff2':
    'https://rox.one/fonts/inter-cyrillic-variable.woff2',
};

async function font(address: string): Promise<Response> {
  try {
    const source = await fetch(address);
    if (source.ok && source.headers.get('content-type') === 'font/woff2')
      return reply(200, 'font/woff2', source.body, 'public, max-age=604800');
  } catch (error) {
    console.error('font', error);
  }
  return reply(
    502,
    'text/plain; charset=utf-8',
    'Шрифт недоступен',
    'no-store'
  );
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const redirect = (location: string) =>
      new Response(null, {
        status: 301,
        headers: { location, 'cache-control': SHORT, ...SECURITY },
      });

    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response(null, {
        status: 405,
        headers: { allow: 'GET, HEAD', ...SECURITY },
      });
    const { hostname } = new URL(ORIGIN);
    if (
      url.hostname === `www.${hostname}` ||
      (url.hostname === hostname && url.protocol === 'http:')
    )
      return redirect(`${ORIGIN}${url.pathname}${url.search}`);

    if (Object.hasOwn(FONTS, url.pathname)) return font(FONTS[url.pathname]);
    if (Object.hasOwn(FILES, url.pathname)) {
      const [type, body, cache] = FILES[url.pathname];
      // During a publish a new page can meet the old styles. Nobody may keep
      // them for a year under the new address.
      const stale = cache === LONG && url.searchParams.get('v') !== version;
      return reply(200, type, body, stale ? 'no-store' : cache);
    }

    const page = pages.get(url.pathname);
    if (page) return reply(200, 'text/html; charset=utf-8', page, PAGE);
    // /labs/ and /Labs lead to /labs. Only known pages, never a foreign address.
    const known = url.pathname.replace(/\/+$/, '').toLowerCase();
    if (pages.has(known)) return redirect(`${known}${url.search}`);
    return reply(
      404,
      'text/html; charset=utf-8',
      missing,
      'no-store, no-transform'
    );
  },
};
