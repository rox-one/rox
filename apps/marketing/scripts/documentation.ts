import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { compile, createProcessor } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import availability from '../seo/availability.json';
import redirects from '../seo/page-redirects.json';
import { FEATURE_PAGES } from '../src/features/marketing/core/navigation';
import { TUTORIAL_VIDEOS } from '../src/features/marketing/core/tutorial-videos';
import { curateSearchPages, publicSearchPages } from './site-search';

export const docsRoot = path.resolve(import.meta.dirname, '../../docs');
/** Russian texts of the guides, under the same paths as the English ones. */
const translationsRoot = path.join(docsRoot, 'ru');
const moduleId = 'virtual:macro-docs';
const resolvedId = `\0${moduleId}`;
const searchId = 'virtual:macro-search';
const resolvedSearchId = `\0${searchId}`;

interface DocNode {
  type: string;
  value?: string;
  url?: string;
  depth?: number;
  name?: string;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: DocNode[];
  data?: { hProperties?: Record<string, string> };
}
type NavigationItem = string | { group: string; pages: NavigationItem[] };

/** Demos of these guides live on the product page, so the guide leaves them out. */
const hasProductPage = (slug: string) =>
  FEATURE_PAGES.some((page) => page.guide === `/docs/${slug}`);

export function docsHref(href: string, slug = ''): string {
  if (href.startsWith('https://rox.one/video/tutorials/'))
    return href.slice('https://rox.one'.length);
  if (href.startsWith('/video/tutorials/')) return href;
  if (/^https:\/\/docs\.rox\.one(?:\/|$)/.test(href)) {
    href = href.slice('https://docs.rox.one'.length) || '/';
  }
  if (href.startsWith('#')) return href;
  if (/^(?:[a-z]+:|\/\/)/i.test(href)) return href;
  if (/^\/(?:images|videos|logo)\//.test(href) || href === '/favicon.svg')
    return `/docs-assets${href}`;
  const split = href.search(/[?#]/);
  const pathname = split < 0 ? href : href.slice(0, split);
  const suffix = split < 0 ? '' : href.slice(split);
  const target = pathname.startsWith('/')
    ? pathname.slice(1)
    : path.posix.join(path.posix.dirname(slug), pathname);
  const clean = target.replace(/\.(mdx?|html)$/, '').replace(/\/$/, '');
  const source = `/docs${clean && clean !== 'index' ? `/${clean}` : ''}`;
  const destination = (redirects as Record<string, string>)[source] ?? source;
  return `${destination}${suffix}`;
}

function readSource(filename: string) {
  const source = fs.readFileSync(filename, 'utf8');
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\s*\n/);
  const meta: unknown = match && parse(match[1]);
  if (!match || !meta || typeof meta !== 'object')
    throw new Error(`Missing documentation frontmatter: ${filename}`);
  return { meta, body: source.slice(match[0].length) };
}

export function readDoc(filename: string) {
  const { meta, body } = readSource(filename);
  if (!('title' in meta) || typeof meta.title !== 'string')
    throw new Error(`Missing title: ${filename}`);
  return {
    title: meta.title,
    navTitle:
      'sidebarTitle' in meta && typeof meta.sidebarTitle === 'string'
        ? meta.sidebarTitle
        : meta.title,
    searchWords:
      'keywords' in meta && Array.isArray(meta.keywords)
        ? meta.keywords.join(' ')
        : '',
    description:
      'description' in meta && typeof meta.description === 'string'
        ? meta.description
        : '',
    icon: 'icon' in meta && typeof meta.icon === 'string' ? meta.icon : 'file',
    body,
  };
}

/** Fingerprint of an English guide, recorded in the translation made from it. */
export const sourceHash = (filename: string) =>
  createHash('sha256')
    .update(fs.readFileSync(filename))
    .digest('hex')
    .slice(0, 12);

/**
 * The Russian text of a guide. Its name stays the `sidebarTitle` of the English
 * file, so the menu has one source.
 */
export function readTranslation(slug: string) {
  const filename = path.join(translationsRoot, `${slug}.mdx`);
  if (!fs.existsSync(filename)) return;
  const { meta, body } = readSource(filename);
  if (!('description' in meta) || typeof meta.description !== 'string')
    throw new Error(`Missing description: ${filename}`);
  return {
    filename,
    description: meta.description,
    source: 'source' in meta ? String(meta.source) : '',
    body,
  };
}

/**
 * Why a translation cannot be shown. It must be made from the current English
 * text, or an old price or limit would stay on the page. Its headings must match
 * one to one: they take their anchors from the English guide, so links to a
 * section work in both languages.
 */
export function translationMismatch(
  english: { hash: string; title: string; body: string },
  translation: { source: string; body: string }
): string | undefined {
  if (translation.source !== english.hash)
    return 'was made from an older English text';
  const depths = (text: string) =>
    headings(parseGuide(text), english.title)
      .map((node) => node.depth)
      .join();
  if (depths(english.body) !== depths(translation.body))
    return 'has other headings than the English guide';
}

/** The translation, or nothing when the reader has to get the English guide. */
export function usableTranslation(slug: string) {
  const translation = readTranslation(slug);
  if (!translation) return;
  const filename = path.join(docsRoot, `${slug}.mdx`);
  const mismatch = translationMismatch(
    { ...readDoc(filename), hash: sourceHash(filename) },
    translation
  );
  if (!mismatch) return translation;
  console.warn(
    `[docs] ru/${slug}.mdx ${mismatch}, so the guide is shown in English. Run bun run check:docs-translations.`
  );
}

export function isDocsAsset(filename: string): boolean {
  const normalized = path.resolve(filename);
  return (
    ['images', 'videos', 'logo'].some((dir) =>
      normalized.startsWith(`${path.join(docsRoot, dir)}/`)
    ) || normalized === path.join(docsRoot, 'favicon.svg')
  );
}

function files(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(directory, entry.name);
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return [];
    return entry.isDirectory() ? files(filename) : [filename];
  });
}

/**
 * The guides in English, without their translations. The old release notes in
 * `changelog/` are not published: their addresses lead to /changelog.
 */
export const guideFiles = () =>
  files(docsRoot).filter(
    (file) =>
      file.endsWith('.mdx') &&
      !file.startsWith(`${translationsRoot}${path.sep}`) &&
      !file.startsWith(`${path.join(docsRoot, 'changelog')}${path.sep}`)
  );

const nodeText = (node: DocNode): string =>
  node.value ?? node.children?.map(nodeText).join('') ?? '';

const mdx = createProcessor({ remarkPlugins: [remarkGfm] });
export const parseGuide = (body: string) => mdx.parse(body) as DocNode;

/** The page shell shows the title, so a heading that repeats it is left out. */
const repeatsTitle = (node: DocNode, title: string) =>
  node.type === 'heading' && node.depth === 1 && nodeText(node) === title;

export function headings(tree: DocNode, title: string): DocNode[] {
  if (repeatsTitle(tree, title)) return [];
  if (tree.type === 'heading') return [tree];
  return tree.children?.flatMap((node) => headings(node, title)) ?? [];
}

export function headingIds(tree: DocNode, title: string): string[] {
  const seen = new Map<string, number>();
  return headings(tree, title).map((node) => {
    const base = nodeText(node)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_\s-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  });
}

function docsIndex(full = false): string {
  return (
    '# Rox documentation\n\n' +
    guideFiles()
      .sort()
      .map((filename) => {
        const slug = path.relative(docsRoot, filename).replace(/\.mdx$/, '');
        const { title, description } = readDoc(filename);
        return full
          ? markdownDoc(filename, slug)
          : `- [${title}](https://rox.one${docsHref(`/${slug}`)}): ${description}`;
      })
      .join(full ? '\n\n---\n\n' : '\n') +
    '\n'
  );
}

/** `anchors` are the ids of the headings, in order. */
function documentationMarkup(slug: string, title: string, anchors: string[]) {
  return () => (tree: DocNode) => {
    const dropDemos = hasProductPage(slug);
    let heading = 0;
    const visit = (node: DocNode) => {
      if (node.url) node.url = docsHref(node.url, slug);
      for (const attr of node.attributes ?? []) {
        if (
          (attr.name === 'href' ||
            attr.name === 'src' ||
            attr.name === 'poster') &&
          typeof attr.value === 'string'
        )
          attr.value = docsHref(attr.value, slug);
        if (attr.name === 'className') attr.name = 'class';
      }
      if (node.name === 'video') {
        const src = node.attributes?.find((attr) => attr.name === 'src')?.value;
        const id =
          typeof src === 'string'
            ? src.match(/^\/video\/tutorials\/([^/]+)\.mp4$/)?.[1]
            : undefined;
        if (id && Object.hasOwn(TUTORIAL_VIDEOS, id)) {
          node.name = 'TutorialVideoEmbed';
          node.attributes = [
            { type: 'mdxJsxAttribute', name: 'tutorial', value: id },
          ];
        }
      }
      if (node.type === 'heading') {
        node.data = {
          ...node.data,
          hProperties: { id: anchors[heading++] },
        };
        // The page shell owns the single H1.
        if (node.depth === 1) node.depth = 2;
      }
      if (dropDemos) {
        node.children = node.children?.filter((child) => {
          if (
            ['video', 'iframe', 'img', 'GuideGraphic', 'Frame'].includes(
              child.name ?? ''
            )
          )
            return false;
          if (
            child.name === 'div' &&
            child.attributes?.some(
              (attr) =>
                (attr.name === 'className' || attr.name === 'class') &&
                typeof attr.value === 'string' &&
                attr.value.includes('preview')
            )
          )
            return false;
          if (child.type === 'image') return false;
          return !(
            child.type === 'paragraph' && /^Watch a \d/.test(nodeText(child))
          );
        });
      }
      node.children?.forEach(visit);
    };
    tree.children = tree.children?.filter((node) => !repeatsTitle(node, title));
    visit(tree);
  };
}

/**
 * The text exports carry no components: a `<Soon>` notice stays as a paragraph
 * until its item opens, and `<Open>` text appears once it has.
 */
export function resolveAvailability(
  body: string,
  open: Record<string, unknown> = availability
): string {
  return body.replace(
    /<(Soon|Open) of="(\w+)">\n([\s\S]*?)<\/\1>\n?/g,
    (_match, tag: string, item: string, text: string) =>
      Boolean(open[item]) === (tag === 'Open')
        ? text.replace(/^ {2}/gm, '')
        : ''
  );
}

function markdownDoc(filename: string, slug: string, russian = false): string {
  const guide = readDoc(filename);
  const translation = russian ? usableTranslation(slug) : undefined;
  const title = translation ? guide.navTitle : guide.title;
  const body = translation?.body ?? guide.body;
  const linked = resolveAvailability(body)
    .replace(
      /(href|src|poster)="([^"]+)"/g,
      (_, attr, url) => `${attr}="${docsHref(url, slug)}"`
    )
    .replace(
      /(\]\()([^\s)]+)(\))/g,
      (_, before, url, after) => `${before}${docsHref(url, slug)}${after}`
    );
  return `# ${title}\n\n${linked}`;
}

const loaderMap = (entries: [slug: string, file: string][]) =>
  `{${entries.map(([slug, file]) => `${JSON.stringify(slug)}: () => import(${JSON.stringify(`macro-doc:${file}`)})`).join(',')}}`;

/** Compile the existing docs content into the website, never a second copy. */
export function documentation(): Plugin {
  return {
    name: 'macro-documentation',
    enforce: 'pre',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
      if (id === searchId) return resolvedSearchId;
      if (id.startsWith('macro-doc:')) {
        const filename = path.resolve(docsRoot, `${id.slice(10)}.mdx`);
        if (!filename.startsWith(`${docsRoot}/`))
          throw new Error('Invalid docs path');
        return filename;
      }
    },
    async load(id) {
      if (id === resolvedId || id === resolvedSearchId) {
        const configFile = path.join(docsRoot, 'docs.json');
        this.addWatchFile(configFile);
        const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
        const pages = guideFiles().map((filename) => {
          this.addWatchFile(filename);
          const slug = path.relative(docsRoot, filename).replace(/\.mdx$/, '');
          const { title, navTitle, searchWords, description, icon, body } =
            readDoc(filename);
          const translation = usableTranslation(slug);
          // A translation that is not shown yet, too: fixing it has to show it.
          const russian = path.join(translationsRoot, `${slug}.mdx`);
          if (fs.existsSync(russian)) this.addWatchFile(russian);
          return {
            slug,
            href: docsHref(`/${slug}`),
            title,
            navTitle,
            icon,
            description: translation?.description ?? description,
            lang: translation ? ('ru' as const) : ('en' as const),
            text: [
              title,
              searchWords,
              description,
              translation?.description,
              resolveAvailability(translation?.body ?? body),
            ]
              .join(' ')
              .replace(/<[^>]*>/g, ' ')
              .replace(/\s+/g, ' '),
          };
        });
        const groups = new Map<string, string>();
        const collectGroups = (
          items: NavigationItem[],
          trail: string[] = []
        ) => {
          for (const item of items) {
            if (typeof item === 'string')
              groups.set(item, trail.join(' · ') || 'Документация');
            else collectGroups(item.pages, [...trail, item.group]);
          }
        };
        collectGroups(config.navigation.pages);
        const searchPages = curateSearchPages([
          ...publicSearchPages((filename) => this.addWatchFile(filename)),
          ...pages.map((page) => ({
            href: page.href,
            title: page.navTitle,
            context: groups.get(page.slug) ?? 'Документация',
            text: page.text,
          })),
        ]);
        if (id === resolvedSearchId)
          return `export const searchPages = ${JSON.stringify(searchPages)};`;
        return `export const pages = ${JSON.stringify(pages.map(({ text: _text, ...page }) => page))};\nexport const navigation = ${JSON.stringify(config.navigation.pages)};\nexport const loaders = ${loaderMap(pages.map((page) => [page.slug, page.lang === 'ru' ? `ru/${page.slug}` : page.slug]))};\nexport const originals = ${loaderMap(pages.filter((page) => page.lang === 'ru').map((page) => [page.slug, page.slug]))};`;
      }
      if (id.startsWith(`${docsRoot}/`) && id.endsWith('.mdx')) {
        const slug = path
          .relative(docsRoot, id)
          .replace(/^ru[\\/]/, '')
          .replace(/\.mdx$/, '');
        const guide = readDoc(path.join(docsRoot, `${slug}.mdx`));
        const body = id.startsWith(`${translationsRoot}/`)
          ? readSource(id).body
          : guide.body;
        const anchors = headingIds(parseGuide(guide.body), guide.title);
        return String(
          await compile(body, {
            jsx: true,
            jsxImportSource: 'solid-js',
            remarkPlugins: [
              remarkGfm,
              documentationMarkup(slug, guide.title, anchors),
            ],
          })
        );
      }
    },
    configureServer(server) {
      server.watcher.add(docsRoot);
      server.middlewares.use((req, res, next) => {
        const requestUrl = new URL(req.url ?? '/', 'http://localhost');
        const url = requestUrl.pathname;
        const destination = (redirects as Record<string, string>)[
          url.replace(/\/$/, '')
        ];
        if (destination) {
          res.writeHead(308, {
            Location: `${destination}${requestUrl.search}`,
          });
          res.end();
          return;
        }
        if (url === '/docs/llms.txt' || url === '/docs/llms-full.txt') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(docsIndex(url.endsWith('llms-full.txt')));
          return;
        }
        if (url !== '/docs.md' && !/^\/docs\/.+\.md$/.test(url)) {
          next();
          return;
        }
        const russian = url.endsWith('.ru.md');
        const slug =
          url === '/docs.md' ? 'index' : url.slice(6, russian ? -6 : -3);
        const filename = path.resolve(docsRoot, `${slug}.mdx`);
        if (!filename.startsWith(`${docsRoot}/`) || !fs.existsSync(filename)) {
          res.statusCode = 404;
          res.end('Guide not found');
          return;
        }
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.end(markdownDoc(filename, slug, russian));
      });
      server.middlewares.use('/docs-assets', (req, res, next) => {
        let relative: string;
        try {
          relative = decodeURIComponent((req.url ?? '').split('?')[0]);
        } catch {
          res.statusCode = 400;
          res.end();
          return;
        }
        const filename = path.resolve(docsRoot, `.${relative}`);
        if (!isDocsAsset(filename)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        if (!fs.existsSync(filename) || !fs.statSync(filename).isFile()) {
          next();
          return;
        }
        const types: Record<string, string> = {
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.webp': 'image/webp',
          '.gif': 'image/gif',
          '.mp4': 'video/mp4',
        };
        res.setHeader(
          'Content-Type',
          types[path.extname(filename)] ?? 'application/octet-stream'
        );
        fs.createReadStream(filename).pipe(res);
      });
    },
    generateBundle() {
      for (const full of [false, true]) {
        this.emitFile({
          type: 'asset',
          fileName: `docs/llms${full ? '-full' : ''}.txt`,
          source: docsIndex(full),
        });
      }
      for (const filename of guideFiles()) {
        const slug = path.relative(docsRoot, filename).replace(/\.mdx$/, '');
        if (usableTranslation(slug))
          this.emitFile({
            type: 'asset',
            fileName: `docs/${slug}.ru.md`,
            source: markdownDoc(filename, slug, true),
          });
        this.emitFile({
          type: 'asset',
          fileName: slug === 'index' ? 'docs.md' : `docs/${slug}.md`,
          source: markdownDoc(filename, slug),
        });
      }
      for (const dir of ['images', 'videos', 'logo']) {
        for (const filename of files(path.join(docsRoot, dir))) {
          this.emitFile({
            type: 'asset',
            fileName: `docs-assets/${path.relative(docsRoot, filename)}`,
            source: fs.readFileSync(filename),
          });
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: 'docs-assets/favicon.svg',
        source: fs.readFileSync(path.join(docsRoot, 'favicon.svg')),
      });
    },
    handleHotUpdate(context) {
      if (!context.file.startsWith(`${docsRoot}/`)) return;
      const registry = context.server.moduleGraph.getModuleById(resolvedId);
      if (registry) context.server.moduleGraph.invalidateModule(registry);
      context.server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}
