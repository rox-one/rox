import { afterEach, describe, expect, test } from 'bun:test';
import { ORDER, PRODUCTS } from './content';
import { ORIGIN } from './pages';
import worker from './worker';

const get = (path: string, init?: RequestInit, origin = ORIGIN) =>
  worker.fetch(new Request(`${origin}${path}`, init));
const paths = ['/', ...ORDER.map((id) => `/${id}`)];

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('pages', () => {
  test('every page has its own title, one h1 and its own address', async () => {
    const titles = new Set<string>();
    for (const path of paths) {
      const response = await get(path);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html.match(/<h1>/g)).toHaveLength(1);
      expect(html).toContain(`<link rel="canonical" href="${ORIGIN}${path}">`);
      expect(html).not.toContain('undefined');
      titles.add(html.match(/<title>(.*?)<\/title>/)?.[1] ?? '');
    }
    expect(titles.size).toBe(paths.length);
  });

  test('the mark turns in the header and in the tab icon', async () => {
    const header = (await (await get('/')).text()).match(
      /<a class="brand".*?<\/a>/s
    )?.[0];
    const icon = await (await get('/icon.svg')).text();
    for (const mark of [header, icon])
      expect(mark?.match(/<animateTransform /g)).toHaveLength(4);
  });

  test('every link inside the site opens a page', async () => {
    for (const path of paths) {
      const html = await (await get(path)).text();
      for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) {
        if (href.endsWith('.woff2')) continue;
        expect((await get(href)).status, `${path} -> ${href}`).toBe(200);
      }
    }
  });

  test('a product says that it is not open and that the example is made up', async () => {
    for (const id of ORDER) {
      const html = await (await get(`/${id}`)).text();
      expect(html).toContain('данные вымышлены');
      expect(html).toMatch(/class="state (soon|planned)"/);
      for (const limit of PRODUCTS[id].limits) expect(html).toContain(limit);
    }
  });

  test('a copy button points at the text it copies', async () => {
    for (const id of ORDER) {
      const html = await (await get(`/${id}`)).text();
      for (const [, target] of html.matchAll(/data-copy="([^"]+)"/g))
        expect(html).toContain(`id="${target}"`);
    }
  });
});

describe('addresses', () => {
  test('http leads to https', async () => {
    const response = await get('/labs', {}, 'http://rox.directory');
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(`${ORIGIN}/labs`);
  });

  test('www and other spellings lead to the page', async () => {
    const www = await get('/labs?a=1', {}, 'https://www.rox.directory');
    expect(www.status).toBe(301);
    expect(www.headers.get('location')).toBe(`${ORIGIN}/labs?a=1`);
    for (const path of ['/labs/', '/Labs']) {
      const response = await get(path);
      expect(response.status).toBe(301);
      expect(response.headers.get('location')).toBe('/labs');
    }
  });

  test('an unknown address answers 404 and never redirects elsewhere', async () => {
    for (const path of ['/no-such-page', '//example.com/', '/constructor']) {
      const response = await get(path);
      expect(response.status, path).toBe(404);
      expect(await response.text()).toContain('noindex');
    }
  });

  test('only reading is allowed', async () => {
    expect((await get('/', { method: 'POST' })).status).toBe(405);
    expect((await get('/', { method: 'HEAD' })).status).toBe(200);
  });

  test('the sitemap lists every page', async () => {
    const xml = await (await get('/sitemap.xml')).text();
    for (const path of paths) expect(xml).toContain(`${ORIGIN}${path}</loc>`);
  });
});

describe('headers', () => {
  test('only the address a page names is kept for a year', async () => {
    const html = await (await get('/')).text();
    for (const [, path] of html.matchAll(/"(\/site\.(?:css|js)\?v=\w+)"/g)) {
      const cache = async (address: string) =>
        (await get(address)).headers.get('cache-control');
      expect(await cache(path)).toContain('immutable');
      expect(await cache(`${path}0`)).toBe('no-store');
      expect(await cache(path.split('?')[0])).toBe('no-store');
    }
    expect((await get('/')).headers.get('cache-control')).toBe(
      'public, max-age=300, no-transform'
    );
    expect((await get('/no-such-page')).headers.get('cache-control')).toBe(
      'no-store, no-transform'
    );
  });

  test('every answer carries the content policy', async () => {
    for (const path of ['/', '/labs/', '/site.js', '/no-such-page']) {
      const { headers } = await get(path);
      expect(headers.get('content-security-policy')).toContain(
        "default-src 'none'"
      );
      expect(headers.get('x-content-type-options')).toBe('nosniff');
    }
  });
});

describe('font', () => {
  const answer = (response: () => Response | Promise<Response>) => {
    globalThis.fetch = (async () => response()) as unknown as typeof fetch;
  };

  test('covers Russian letters', async () => {
    const css = await (await get('/site.css')).text();
    expect(css).toContain('/inter-cyrillic.woff2');
    expect(css).toContain('U+0400-045F');
    answer(
      () => new Response('font', { headers: { 'content-type': 'font/woff2' } })
    );
    expect((await get('/inter-cyrillic.woff2')).status).toBe(200);
  });

  test('is passed on from rox.one', async () => {
    answer(
      () => new Response('font', { headers: { 'content-type': 'font/woff2' } })
    );
    const response = await get('/inter.woff2');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('font');
  });

  test('a failure is not kept by browsers', async () => {
    const failures = [
      () => new Response('page', { headers: { 'content-type': 'text/html' } }),
      () => Promise.reject(new Error('offline')),
    ];
    for (const failure of failures) {
      answer(failure);
      const response = await get('/inter.woff2');
      expect(response.status).toBe(502);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });
});

describe('sign-in with Rox', () => {
  test('every page recognizes the visitor and allows only Rox to be asked', async () => {
    for (const path of paths) {
      const response = await get(path);
      const html = await response.text();
      expect(html).toContain('data-rox-visitor');
      const [, script] = html.match(/src="(\/rox-sso\.js\?v=\w+)"/) ?? [];
      expect((await get(script)).status).toBe(200);
      expect(response.headers.get('content-security-policy')).toContain(
        'connect-src https://app.rox.one;'
      );
    }
  });

  test('the return page is not kept and not indexed', async () => {
    const response = await get('/rox-sso');
    expect(response.headers.get('cache-control')).toContain('no-store');
    const html = await response.text();
    expect(html).toContain('noindex');
    expect(html).toContain('data-rox-site="directory"');
  });
});
