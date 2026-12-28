/**
 * Compares the published site with this checkout, page by page. Something else
 * on the domain can change the answers, so run it after every publish.
 * Usage: bun run check:live [origin]
 */
import { ORIGIN } from '../src/pages';
import worker from '../src/worker';

const origin = process.argv[2] ?? ORIGIN;
const sitemap = await (
  await worker.fetch(new Request(`${ORIGIN}/sitemap.xml`))
).text();
const paths = [
  ...[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    ([, url]) => new URL(url).pathname
  ),
  '/site.css',
  '/site.js',
  '/icon.svg',
  '/robots.txt',
  '/sitemap.xml',
  '/labs/',
  '/no-such-page',
];

let failed = 0;
for (const path of paths) {
  const ours = await worker.fetch(new Request(`${ORIGIN}${path}`));
  const live = await fetch(`${origin}${path}`, { redirect: 'manual' });
  const same =
    ours.status === live.status && (await ours.text()) === (await live.text());
  if (!same) failed++;
  console.log(same ? 'ok  ' : 'FAIL', live.status, path);
}
const font = await fetch(`${origin}/inter.woff2`);
if (!font.ok) failed++;
console.log(font.ok ? 'ok  ' : 'FAIL', font.status, '/inter.woff2');
process.exit(failed ? 1 : 0);
