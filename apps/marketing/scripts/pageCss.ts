/**
 * Puts the CSS a prerendered page needs for its first paint into the page, and
 * loads the full stylesheets without blocking. The page then paints with its
 * HTML instead of after one more round trip per stylesheet.
 *
 * Only the text of the built stylesheets is copied, rule by rule and in order,
 * so the full files change nothing when they arrive. Chromium answers which
 * selectors match, because it is what the build verifies pages with anyway.
 */
import fs from 'node:fs';
import path from 'node:path';
import { type Browser, chromium, type Page } from '@playwright/test';

type CssNode =
  | { kind: 'statement'; text: string }
  | { kind: 'rule'; selectors: string[]; body: string }
  | {
      kind: 'named';
      type: 'keyframes' | 'property';
      name: string;
      text: string;
    }
  | { kind: 'group'; prelude: string; children: CssNode[] };

/** The index just past the string, comment, bracket or block opened at `start`. */
function skip(css: string, start: number): number {
  const open = css[start];
  if (open === '"' || open === "'") {
    let index = start + 1;
    while (index < css.length && css[index] !== open)
      index += css[index] === '\\' ? 2 : 1;
    return index + 1;
  }
  if (open === '/' && css[start + 1] === '*') {
    const end = css.indexOf('*/', start + 2);
    return end < 0 ? css.length : end + 2;
  }
  if (open === '\\') return start + 2;
  if (open !== '{' && open !== '(' && open !== '[') return start + 1;
  const close = { '{': '}', '(': ')', '[': ']' }[open];
  let index = start + 1;
  while (index < css.length && css[index] !== close) index = skip(css, index);
  return index + 1;
}

/** Splits a selector list at its top-level commas. */
export function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (let index = 0; index < list.length; ) {
    if (list[index] === ',') {
      parts.push(list.slice(from, index).trim());
      from = index + 1;
    }
    index = skip(list, index);
  }
  parts.push(list.slice(from).trim());
  return parts;
}

export function parseCss(css: string): CssNode[] {
  const nodes: CssNode[] = [];
  let from = 0;
  let index = 0;
  while (index < css.length) {
    if (css[index] === ';') {
      nodes.push({
        kind: 'statement',
        text: css.slice(from, index + 1).trim(),
      });
      index += 1;
      from = index;
      continue;
    }
    if (css[index] !== '{') {
      index = skip(css, index);
      continue;
    }
    const prelude = css
      .slice(from, index)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    const end = skip(css, index);
    const body = css.slice(index + 1, end - 1);
    const named = prelude.match(/^@(?:-webkit-)?(keyframes|property)\s+(\S+)/);
    if (named)
      nodes.push({
        kind: 'named',
        type: named[1] as 'keyframes' | 'property',
        name: named[2],
        text: `${prelude}{${body}}`,
      });
    else if (/^@(?:media|supports|layer|container)\b/.test(prelude))
      nodes.push({ kind: 'group', prelude, children: parseCss(body) });
    else if (prelude.startsWith('@'))
      nodes.push({ kind: 'statement', text: `${prelude}{${body}}` });
    else nodes.push({ kind: 'rule', selectors: splitSelectors(prelude), body });
    index = end;
    from = end;
  }
  return nodes;
}

const INTERACTION = /:(?:hover|active|focus(?:-visible|-within)?)\b/;

/** Removes the branches of `:is()` and `:where()` that need a pointer or focus,
    when another branch can match without them. */
const withoutInteraction = (selector: string): string =>
  selector.replace(
    /:(is|where)\(((?:[^()]|\([^()]*\))*)\)/g,
    (whole, name, list) => {
      const calm = splitSelectors(list).filter((s) => !INTERACTION.test(s));
      return calm.length ? `:${name}(${calm.join(',')})` : whole;
    }
  );

/**
 * The form of a selector that can be looked up in a still document, or null
 * when it only applies while someone interacts with the page.
 */
export function stillSelector(selector: string): string | null {
  // A part that stood alone, as in `.a > ::before`, leaves "any element".
  const drop = (part: string, at: number, whole: string) =>
    at === 0 || /[\s>+~]/.test(whole[at - 1]) ? '*' : '';
  const still = withoutInteraction(selector)
    .replace(/:not\([^()]*\)/g, (part, at, whole) =>
      INTERACTION.test(part) ? drop(part, at, whole) : part
    )
    .replace(/::[\w-]+(?:\([^()]*\))?/g, drop)
    .replace(/:(?:before|after|first-letter|first-line)\b/g, drop);
  return INTERACTION.test(still) ? null : still;
}

function collectSelectors(nodes: CssNode[], into: Set<string>): void {
  for (const node of nodes) {
    if (node.kind === 'group') collectSelectors(node.children, into);
    if (node.kind !== 'rule') continue;
    for (const selector of node.selectors) {
      const still = stillSelector(selector);
      if (still) into.add(still);
    }
  }
}

/** The part of `nodes` that applies to a page where `used` selectors match. */
export function usedCss(nodes: CssNode[], used: ReadonlySet<string>): string {
  const keep = (list: CssNode[]): CssNode[] =>
    list.flatMap((node): CssNode[] => {
      if (node.kind === 'group') {
        if (/^@media\s+print\b/.test(node.prelude)) return [];
        const children = keep(node.children);
        return children.length ? [{ ...node, children }] : [];
      }
      if (node.kind !== 'rule') return [node];
      const matches = node.selectors.some((selector) => {
        const still = stillSelector(selector);
        return still !== null && used.has(still);
      });
      return matches ? [node] : [];
    });
  const kept = keep(nodes);
  const write = (list: CssNode[], names: (name: string) => boolean): string =>
    list
      .map((node) => {
        if (node.kind === 'rule')
          return `${node.selectors.join(',')}{${node.body}}`;
        if (node.kind === 'group') {
          const inside = write(node.children, names);
          return inside && `${node.prelude}{${inside}}`;
        }
        return node.kind === 'statement' || names(node.name) ? node.text : '';
      })
      .join('');
  // Animations and registered properties are named by the rules that use them.
  const text = write(kept, () => false);
  return write(kept, (name) => text.includes(name));
}

/** Applies the full stylesheets together, so the page is restyled only once. */
const APPLY = `<script>function pageCss(link){link.onload=link.onerror=null;link.dataset.later='ready';var all=[].slice.call(document.querySelectorAll('link[data-later]'));if(all.every(function(one){return one.dataset.later}))all.forEach(function(one){one.media='all'})}</script>`;

const LINK = /<link rel="stylesheet" crossorigin href="(\/[^"]+\.css)">/g;

export class PageCss {
  private readonly sheets = new Map<
    string,
    { nodes: CssNode[]; selectors: Set<string> }
  >();
  private constructor(
    private readonly directory: string,
    private readonly browser: Browser,
    private readonly page: Page
  ) {}

  static async open(directory: string): Promise<PageCss> {
    const browser = await chromium.launch();
    const context = await browser.newContext({ javaScriptEnabled: false });
    await context.route('**/*', (route) => route.abort());
    return new PageCss(directory, browser, await context.newPage());
  }

  close(): Promise<void> {
    return this.browser.close();
  }

  private sheet(href: string) {
    let sheet = this.sheets.get(href);
    if (!sheet) {
      const css = fs.readFileSync(path.join(this.directory, href), 'utf-8');
      const nodes = parseCss(css);
      const selectors = new Set<string>();
      collectSelectors(nodes, selectors);
      sheet = { nodes, selectors };
      this.sheets.set(href, sheet);
    }
    return sheet;
  }

  /** `html` with its stylesheet links replaced as described above. */
  async inline(html: string): Promise<string> {
    const hrefs = [...html.matchAll(LINK)].map((match) => match[1]);
    if (!hrefs.length) return html;
    const sheets = hrefs.map((href) => this.sheet(href));
    const selectors = [...new Set(sheets.flatMap((s) => [...s.selectors]))];
    await this.page.setContent(html.replace(LINK, ''), {
      waitUntil: 'domcontentloaded',
    });
    const used = new Set(
      await this.page.evaluate((list) => {
        const root = document.documentElement;
        const matching = new Set<string>();
        const look = () => {
          for (const selector of list) {
            if (matching.has(selector)) continue;
            try {
              if (document.querySelector(selector)) matching.add(selector);
            } catch {
              // Another browser's selector: keep its rule rather than guess.
              matching.add(selector);
            }
          }
        };
        look();
        // The dark palette, as the script in index.html sets it.
        root.dataset.themeLight = 'false';
        root.setAttribute('data-homepage', '');
        delete root.dataset.palette;
        look();
        return [...matching];
      }, selectors)
    );
    const css = sheets.map((sheet) => usedCss(sheet.nodes, used)).join('');
    if (css.includes('</style')) throw new Error('CSS would close its element');
    const [first, ...rest] = hrefs;
    let result = html;
    const later = (href: string) =>
      `<link data-later rel="stylesheet" crossorigin href="${href}" media="print" onload="pageCss(this)" onerror="pageCss(this)"><noscript><link rel="stylesheet" href="${href}"></noscript>`;
    const linkOf = (href: string) =>
      `<link rel="stylesheet" crossorigin href="${href}">`;
    result = result.replace(
      linkOf(first),
      () => `<style data-page-css>${css}</style>${APPLY}${later(first)}`
    );
    for (const href of rest)
      result = result.replace(linkOf(href), () => later(href));
    return result;
  }
}
