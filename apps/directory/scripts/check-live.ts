/**
 * Compares the published site with this checkout, page by page. Something else
 * on the domain can change the answers, so run it after every publish.
 * Usage: bun run check:live [origin]
 */
import { ORIGIN } from '../src/pages';
import worker from '../src/worker';

const origin = process.argv[2] ?? ORIGIN;
const { host } = new URL(ORIGIN);
const text = async (path: string) =>
  (await worker.fetch(new Request(`${ORIGIN}${path}`))).text();
const found = (source: string, pattern: RegExp) =>
  [...source.matchAll(pattern)].map(([, match]) => match);

const paths = [
  ...found(await text('/sitemap.xml'), /<loc>([^<]+)<\/loc>/g).map(
    (url) => new URL(url).pathname
  ),
  ...found(await text('/'), /"(\/(?:site|rox-sso)\.(?:css|js)\?v=\w+)"/g),
  '/rox-sso',
  '/icon.svg',
  '/robots.txt',
  '/sitemap.xml',
  '/labs/',
  '/no-such-page',
];
const addresses = paths.map((path) => [`${ORIGIN}${path}`, `${origin}${path}`]);
// The other two ways in exist only on the real domain.
if (origin === ORIGIN)
  for (const url of [`http://${host}/labs`, `https://www.${host}/labs`])
    addresses.push([url, url]);

const HEADERS = [
  'cache-control',
  'content-security-policy',
  'content-type',
  'location',
  'referrer-policy',
  'strict-transport-security',
  'x-content-type-options',
];
/** Added pages and scripts may be shown to browsers only. */
const BROWSER = {
  accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
};

let failed = 0;
const report = (url: string, differences: string[]) => {
  if (differences.length) failed++;
  console.log(differences.length ? 'FAIL' : 'ok  ', url, ...differences);
};

for (const [own, published] of addresses) {
  const ours = await worker.fetch(new Request(own));
  const live = await fetch(published, {
    redirect: 'manual',
    headers: BROWSER,
  }).catch((error) => String(error));
  if (typeof live === 'string') {
    report(published, [live]);
    continue;
  }
  // Cloudflare itself may send http to https, without the headers of the site.
  const names = published.startsWith(`http://${host}`) ? ['location'] : HEADERS;
  const differences = names.filter(
    (name) => ours.headers.get(name) !== live.headers.get(name)
  );
  if (ours.status !== live.status) differences.push(`status ${live.status}`);
  if ((await ours.text()) !== (await live.text())) differences.push('body');
  report(published, differences);
}
for (const path of ['/inter.woff2', '/inter-cyrillic.woff2']) {
  const live = await fetch(`${origin}${path}`, { headers: BROWSER });
  const type = live.headers.get('content-type');
  report(`${origin}${path}`, type === 'font/woff2' ? [] : [`type ${type}`]);
}
process.exit(failed ? 1 : 0);
