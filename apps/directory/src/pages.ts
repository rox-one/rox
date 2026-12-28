import {
  GROUPS,
  ORDER,
  PRODUCTS,
  type Product,
  type ProductId,
  ROUTE,
  STATES,
} from './content';
import { EXAMPLE_TITLES, EXAMPLES } from './examples';

export const ORIGIN = 'https://rox.directory';
const CATALOG = 'https://rox.one/plugins';
const MAIL = 'hi@rox.one';

const MARK =
  '<svg viewBox="26 23 48 54" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round" d="M35.37 26.6C31.91 26.6 29.1 29.74 29.1 33.62V73.4M35.37 26.6H59.3C65.71 26.6 70.9 32.41 70.9 39.59S65.71 52.57 59.3 52.57H29.1M51.78 52.57 70.9 73.4"/></svg>';

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[
        char
      ] as string
  );

interface Page {
  path: string;
  title: string;
  description: string;
  body: string;
  /** Kept out of search results. */
  noindex?: true;
}

const links = (current?: ProductId) =>
  ORDER.map(
    (id) =>
      `<a href="/${id}"${id === current ? ' aria-current="page"' : ''}>${PRODUCTS[id].name}</a>`
  ).join('');

const state = (product: Product) =>
  `<span class="state ${product.state}">${STATES[product.state]}</span>`;

/** Recognizes a visitor who is signed in to Rox: tooling/site_sign_in. */
const signIn = (version: string) =>
  `<script defer src="/rox-sso.js?v=${version}" data-rox-site="directory"></script>`;

/** Where app.rox.one sends the visitor back. The script leaves it at once. */
export const SIGN_IN_RETURN = (version: string) => `<!doctype html>
<html lang="ru">
<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>Rox Directory</title>
${signIn(version)}
</html>
`;

/** `version` changes with the styles and the script, so browsers may keep both. */
export function layout(
  page: Page,
  version: string,
  current?: ProductId
): string {
  const url = `${ORIGIN}${page.path}`;
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(page.description)}">
${
  page.noindex
    ? '<meta name="robots" content="noindex">'
    : `<link rel="canonical" href="${url}">
<meta property="og:url" content="${url}">`
}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Rox Directory">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="${escapeHtml(page.title)}">
<meta property="og:description" content="${escapeHtml(page.description)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#f3f6f9">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/inter-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css?v=${version}">
<script defer src="/site.js?v=${version}"></script>
${signIn(version)}
</head>
<body>
<a class="skip" href="#main">К содержанию</a>
<header class="top"><div class="wide">
  <a class="brand" href="/">${MARK}<span>Rox Directory</span></a>
  <nav class="menu" aria-label="Продукты">${links(current)}</nav>
  <a class="one" href="https://rox.one">Rox One</a>
  <span class="visitor" data-rox-visitor data-rox-compact></span>
  <details class="phone-menu"><summary>Меню</summary><nav aria-label="Продукты">${links(current)}<a href="${CATALOG}">Расширения и боты</a><a href="https://rox.one">Rox One</a></nav></details>
</div></header>
<main id="main" class="wide">
${page.body}
</main>
<footer class="wide">
  <p>© 2026 Rox</p>
  <nav aria-label="Ссылки"><a href="${CATALOG}">Расширения и боты</a><a href="https://rox.one">Rox One</a><a href="mailto:${MAIL}">${MAIL}</a></nav>
</footer>
</body>
</html>
`;
}

function home(): Page {
  const route = ROUTE.map((stop) => {
    const text = `<b>${stop.title}</b><span>${stop.text}</span>`;
    return `<li>${stop.id ? `<a href="/${stop.id}">${text}</a>` : `<div>${text}</div>`}</li>`;
  }).join('');
  const groups = GROUPS.map(
    (group) => `
<section class="group">
  <h2>${group.title}</h2>
  <p class="lead">${group.text}</p>
  <ul>${group.ids
    .map((id) => {
      const product = PRODUCTS[id];
      return `
    <li><a href="/${id}">
      <span class="name"><b>${product.name}</b>${product.kind}</span>
      <span class="question">${product.question}</span>
      ${state(product)}
    </a></li>`;
    })
    .join('')}
  </ul>
</section>`
  ).join('');

  return {
    path: '/',
    title: 'Rox Directory · Выбор ИИ по данным',
    description:
      'Rox Directory поможет выбрать ИИ по данным: сравнить модели, проверить идею, разобрать запуск и научиться на практике.',
    body: `
<section class="hero">
  <h1>Выбирайте ИИ по данным</h1>
  <p>Rox Directory поможет сравнить модели, проверить идею, разобрать запуск и научиться на практике. Методика и ограничения будут рядом с выводом.</p>
  <p class="news">Продукты ещё готовятся. Разборы, шаблоны и <a href="/academy">первое задание Academy</a> открыты уже сейчас.</p>
</section>
<section class="panel route">
  <h2>От вопроса до своей проверки</h2>
  <ol>${route}</ol>
</section>
${groups}
<section class="more">
  <div>
    <h2>Расширения и боты Rox</h2>
    <p>Каталог того, чем можно дополнить Rox. У каждого пакета видно, к чему он получит доступ. Каталог готовится: часть пакетов может ещё не работать в приложении.</p>
  </div>
  <a class="button dark" href="${CATALOG}">Открыть каталог</a>
</section>`,
  };
}

function productPage(product: Product): Page {
  const next = PRODUCTS[ORDER[(ORDER.indexOf(product.id) + 1) % ORDER.length]];
  const { template } = product;
  const subject = encodeURIComponent(`Rox Directory ${product.name}`);
  return {
    path: `/${product.id}`,
    title: `${product.name} · Rox Directory`,
    description: product.text,
    body: `
<section class="hero product">
  <p class="kind">${product.name}, ${product.kind.toLowerCase()} ${state(product)}</p>
  <h1>${product.question}</h1>
  <p>${product.text}</p>
</section>
<section class="panel example" data-example="${product.id}">
  <header><h2>${EXAMPLE_TITLES[product.id] ?? 'Как это выглядит'}</h2><p>Учебный пример, данные вымышлены</p></header>
  ${EXAMPLES[product.id]}
</section>
<section class="how">
  <h2>Как будет работать</h2>
  <ol>${product.steps
    .map((step) => `<li><h3>${step.title}</h3><p>${step.text}</p></li>`)
    .join('')}</ol>
</section>
${
  template
    ? `<section class="panel template">
  <header><div><h2>${template.title}</h2><p>${template.text}</p></div><button type="button" class="button" data-copy="template">Скопировать</button></header>
  <pre id="template" tabindex="0">${escapeHtml(template.body)}</pre>
</section>`
    : ''
}
<section class="facts">
  <div><h2>Что получите</h2><p>${product.outcome}.</p><p>Продукт планируем сделать бесплатным. Внешние модели и вычисления оплачиваются отдельно, по условиям поставщика.</p></div>
  <div><h2>Что важно знать</h2><ul>${product.limits.map((limit) => `<li>${limit}</li>`).join('')}</ul></div>
</section>
<section class="more">
  <div>
    <h2>Расскажите о своей задаче</h2>
    <p>Напишите, для чего вам пригодится ${product.name}. Это поможет решить, с чего начать.</p>
  </div>
  <a class="button dark" href="mailto:${MAIL}?subject=${subject}">Написать на ${MAIL}</a>
</section>
<p class="next"><a href="/${next.id}"><span>Дальше</span>${next.name}: ${next.question.charAt(0).toLowerCase()}${next.question.slice(1)}</a></p>`,
  };
}

const missing: Page = {
  path: '/404',
  title: 'Страницы нет · Rox Directory',
  description: 'Такой страницы на Rox Directory нет.',
  noindex: true,
  body: `
<section class="hero">
  <h1>Такой страницы нет</h1>
  <p>Возможно, адрес набран с ошибкой. Все разделы есть на <a href="/">главной</a>.</p>
</section>`,
};

/** Every page as ready HTML, by path. */
export function render(version: string): {
  pages: Map<string, string>;
  missing: string;
} {
  const pages = new Map([['/', layout(home(), version)]]);
  for (const id of ORDER)
    pages.set(`/${id}`, layout(productPage(PRODUCTS[id]), version, id));
  return { pages, missing: layout(missing, version) };
}

export const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="26" fill="#fff"/><path fill="none" stroke="#4F91BC" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round" d="M35.37 26.6C31.91 26.6 29.1 29.74 29.1 33.62V73.4M35.37 26.6H59.3C65.71 26.6 70.9 32.41 70.9 39.59S65.71 52.57 59.3 52.57H29.1M51.78 52.57 70.9 73.4"/></svg>`;
