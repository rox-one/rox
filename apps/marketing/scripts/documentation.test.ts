import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { translationProblems } from './docs-translations';
import {
  docsHref,
  guideFiles,
  headingIds,
  isDocsAsset,
  parseGuide,
  resolveAvailability,
  translationMismatch,
} from './documentation';

describe('documentation URLs', () => {
  it('moves legacy guide links while retaining queries and headings', () => {
    expect(
      docsHref('https://docs.rox.one/product/tasks?from=guide#status')
    ).toBe('/docs/product/tasks?from=guide#status');
    expect(docsHref('/')).toBe('/docs');
    expect(docsHref('/index')).toBe('/docs');
    expect(docsHref('../concepts/mentions.mdx#sharing', 'product/email')).toBe(
      '/docs/concepts/mentions#sharing'
    );
  });
  it('keeps in-page, external, and email links intact', () => {
    for (const url of [
      '#sharing',
      'mailto:support@rox.one',
      'https://rox.one/app/signup',
      'https://github.com/rox-one/rox',
    ])
      expect(docsHref(url)).toBe(url);
  });
  it('keeps page anchors and follows moved pages', () => {
    expect(docsHref('#sharing', 'product/email')).toBe('#sharing');
    expect(docsHref('/product/folders')).toBe('/docs/product/drive');
    expect(docsHref('/permissions#tasks')).toBe('/docs/product/sharing#tasks');
  });
  it('uses the same asset paths for dev and production', () => {
    expect(docsHref('/images/email.png')).toBe('/docs-assets/images/email.png');
    expect(docsHref('/videos/demo.mp4')).toBe('/docs-assets/videos/demo.mp4');
    expect(docsHref('https://rox.one/video/tutorials/docs.mp4')).toBe(
      '/video/tutorials/docs.mp4'
    );
    expect(docsHref('https://rox.one/video/tutorials/docs-poster.jpg')).toBe(
      '/video/tutorials/docs-poster.jpg'
    );
    expect(docsHref('/video/tutorials/docs.mp4')).toBe(
      '/video/tutorials/docs.mp4'
    );
  });
});

it('does not expose source files through asset path traversal', () => {
  const root = path.resolve(import.meta.dirname, '../../docs');
  expect(isDocsAsset(path.join(root, 'images/email.png'))).toBe(true);
  expect(isDocsAsset(path.join(root, 'images/../docs.json'))).toBe(false);
  expect(
    isDocsAsset(path.join(root, 'images/../../marketing/package.json'))
  ).toBe(false);
});

it('keeps only the text of the guides that is true today', () => {
  const guide =
    'Intro.\n\n<Soon of="mcp">\n  Not yet.\n</Soon>\n\n<Open of="mcp">\n  Connect it.\n</Open>\n';
  expect(resolveAvailability(guide, { mcp: false })).toBe(
    'Intro.\n\nNot yet.\n\n'
  );
  expect(resolveAvailability(guide, { mcp: true })).toBe(
    'Intro.\n\n\nConnect it.\n'
  );
});

describe('Russian texts of the guides', () => {
  const slugs = guideFiles().map((file) =>
    path
      .relative(path.resolve(import.meta.dirname, '../../docs'), file)
      .replace(/\.mdx$/, '')
  );

  it('keeps the translations out of the list of guides', () => {
    expect(slugs).toContain('product/email');
    expect(slugs.filter((slug) => slug.startsWith('ru/'))).toEqual([]);
  });

  it('does not publish the old release notes', () => {
    expect(slugs.filter((slug) => slug.startsWith('changelog/'))).toEqual([]);
  });

  it('shows a translation only while it matches the English guide', () => {
    const english = { hash: 'now', title: 'Guide', body: '## Limits\n\n20\n' };
    const body = '## Ограничения\n\n20\n';
    expect(
      translationMismatch(english, { source: 'now', body })
    ).toBeUndefined();
    expect(translationMismatch(english, { source: 'before', body })).toContain(
      'older English text'
    );
    expect(
      translationMismatch(english, { source: 'now', body: `#${body}` })
    ).toContain('headings');
  });

  it('numbers repeated headings and leaves out the page title', () => {
    expect(
      headingIds(parseGuide('# Tasks\n\n## Set up\n\n## Set up\n'), 'Tasks')
    ).toEqual(['set-up', 'set-up-1']);
  });

  it('accepts a translation that keeps headings, code, links and keys', () => {
    const english =
      '## Search\n\nPress <kbd>K</kbd>, see [tasks](/product/tasks).\n\n```sh\nrox\n```\n';
    const russian =
      '## Поиск\n\nНажмите <kbd>K</kbd>, см. [задачи](/product/tasks).\n\n```sh\nrox\n```\n';
    expect(translationProblems(english, russian, 'Guide')).toEqual([]);
  });

  it('names what a translation lost', () => {
    const problems = translationProblems(
      '## Search\n\nPress <kbd>K</kbd>, see [tasks](/product/tasks).\n\n```sh\nrox\n```\n\n<Open of="mcp">Later</Open>\n',
      '### Поиск\n\nНажмите K.\n\n```sh\nрокс\n```\n',
      'Guide'
    );
    expect(problems.map((problem) => problem.split(/[ :]/)[0])).toEqual([
      'headings',
      'code',
      'links',
      'notices',
      'keys',
    ]);
  });
});
