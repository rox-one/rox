import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript6';
import type { SearchPage } from '../src/features/documentation/core/page-search';
import { LEGAL_PAGES, OPEN } from '../src/features/marketing/core/availability';
import { PRODUCT_PAGES } from '../src/features/marketing/core/product-pages';
import { DOWNLOAD_LINK } from '../src/features/marketing/core/site-links';

const root = path.resolve(import.meta.dirname, '../src');

/** Keep discovery focused: no release notes, tool references or legal texts. */
export function curateSearchPages(pages: SearchPage[]): SearchPage[] {
  return pages.filter(
    (page) =>
      (OPEN.legal || !LEGAL_PAGES.includes(page.href)) &&
      !/\/changelog(?:\/|$)|\/AI\/mcp\/tools(?:\/|$)/.test(page.href) &&
      !/^(Legal|Company)$/.test(page.context)
  );
}

/** Index human text at build time; never ship source code or article components. */
export function sourceSearchText(source: string): string {
  const file = ts.createSourceFile(
    'page.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const text: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (
      ts.isJsxAttribute(node) &&
      !['title', 'description', 'subtitle', 'label', 'alt', 'caption'].includes(
        node.name.getText(file)
      )
    )
      return;
    if (
      ts.isJsxText(node) ||
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node)
    ) {
      const value = node.text.trim();
      if (value && !/^(https?:|[./#])/.test(value)) text.push(value);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return text.join(' ').replace(/\s+/g, ' ');
}

const otherPages = [
  ['/', 'Главная', 'Сайт', 'features/marketing/views/HomePage.tsx'],
  ['/pricing', 'Тарифы', 'Сайт', 'features/marketing/views/PricingPage.tsx'],
  [
    '/replace-apps',
    'Что заменяет Rox',
    'Сайт',
    'features/marketing/views/ReplaceAppsPage.tsx',
  ],
  [
    DOWNLOAD_LINK.href,
    DOWNLOAD_LINK.title,
    'Сайт',
    'app/routes/RouteDownload.tsx',
  ],
  ['/partners', 'Партнёрам', 'Company', 'app/routes/RoutePartners.tsx'],
  ['/legal', 'Юридические документы', 'Сайт', 'app/routes/RouteLegal.tsx'],
  ['/terms', 'Terms of service', 'Legal', 'app/routes/RouteTerms.tsx'],
  ['/privacy', 'Privacy policy', 'Legal', 'app/routes/RoutePrivacy.tsx'],
  ['/dpa', 'Data processing agreement', 'Legal', 'app/routes/RouteDpa.tsx'],
  [
    '/delete-account',
    'Delete account',
    'Legal',
    'app/routes/RouteDeleteAccount.tsx',
  ],
  [
    '/partners/terms',
    'Partner terms',
    'Legal',
    'app/routes/RoutePartnerTerms.tsx',
  ],
] as const;

export function publicSearchPages(
  watch: (filename: string) => void
): SearchPage[] {
  const read = (relative: string) => {
    const filename = path.join(root, relative);
    watch(filename);
    return fs.readFileSync(filename, 'utf8');
  };
  watch(path.join(root, 'features/marketing/core/product-pages.ts'));
  const features = Object.entries(PRODUCT_PAGES).map(
    ([href, page]): SearchPage => ({
      href,
      title: page.name,
      context: page.soon ? 'Скоро' : 'Продукт',
      text: [
        page.heading,
        page.lead,
        ...page.features.flatMap(({ title, text }) => [title, text]),
        ...page.questions.flatMap(({ q, a }) => [q, a]),
      ].join(' '),
    })
  );
  const other = otherPages.map(
    ([href, title, context, source]): SearchPage => ({
      href,
      title,
      context,
      text: sourceSearchText(read(source)),
    })
  );
  return [...features, ...other];
}
