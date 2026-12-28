import { beforeEach, expect, it } from 'vitest';
import { buildSeoTagsHtml, DEFAULT_OG_IMAGE, setPageSeo } from './utilSeo';

beforeEach(() => {
  document.head.innerHTML = '';
});

it('shares the site card unless the page has an image of its own', () => {
  const page = { title: 'Rox', description: 'Example', path: '/' };
  const own = 'https://rox.one/og/example.png';
  const card = () => [
    document.querySelector<HTMLMetaElement>('meta[property="og:image"]')
      ?.content,
    document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]')
      ?.content,
  ];
  for (const [image, expected] of [
    [undefined, DEFAULT_OG_IMAGE],
    [own, own],
  ]) {
    document.head.innerHTML = buildSeoTagsHtml({ ...page, image }).join('');
    expect(card()).toEqual([expected, expected]);
    setPageSeo({ ...page, image });
    expect(card()).toEqual([expected, expected]);
  }
  expect(document.documentElement.lang).toBe('ru');
});

it('shows the app name in product titles and leaves articles as written', () => {
  const page = { description: 'Example', path: '/posts/example' };
  setPageSeo({ ...page, title: 'Rox Tasks' });
  expect(document.title).toBe('Rox Tasks');
  setPageSeo({ ...page, title: 'Acme switches to Rox', keepTitle: true });
  expect(document.title).toBe('Acme switches to Rox');
});
