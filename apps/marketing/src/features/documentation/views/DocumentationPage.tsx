import { type DocPage, loaders, originals } from 'virtual:macro-docs';
import CaretDown from '@icon/system/regular/caret-down.svg';
import SearchIcon from '@icon/system/regular/magnifying-glass.svg';
import { Navigate, useLocation, useNavigate } from '@solidjs/router';
import {
  createEffect,
  createMemo,
  createRenderEffect,
  createSignal,
  lazy,
  Match,
  on,
  Show,
  Suspense,
  Switch,
} from 'solid-js';
import { Dynamic } from 'solid-js/web';
import redirects from '../../../../seo/page-redirects.json';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { FEATURE_PAGES } from '../../marketing/core/navigation';
import { CHANGELOG_PATH, DOCS_PATH } from '../../marketing/core/site-links';
import { CopyPageButton } from '../components/CopyPageButton';
import { DocsHome } from '../components/DocsHome';
import { DocsSections } from '../components/DocsSections';
import {
  documentationComponents,
  russianComponents,
} from '../components/DocumentationContent';
import { PageOutline } from '../components/PageOutline';
import { ScrollToHash } from '../components/ScrollToHash';
import { findPage, neighbors, sectionOf } from '../core/sections';
import '../components/docs-layout.css';
import '../components/documentation.css';
import '../components/guide-home-preview.css';
import '../components/guide-db-preview.css';
import '../components/guide-book-preview.css';
import '../components/guide-routine-preview.css';
import '../components/guide-share-preview.css';

const SiteSearchDialog = lazy(() => import('../components/SiteSearchDialog'));

const lazyGuides = (guides: typeof loaders) =>
  Object.fromEntries(
    Object.entries(guides).map(([slug, load]) => [slug, lazy(load)])
  );
const components = lazyGuides(loaders);
const originalComponents = lazyGuides(originals);

function DocsTabs(props: { search: boolean }) {
  const [searching, setSearching] = createSignal(false);
  return (
    <div class="docs-tabs">
      <div>
        <nav aria-label="Разделы справки">
          <a href={DOCS_PATH} aria-current="true">
            Документация
          </a>
          <a href="/sdk">Разработчикам</a>
          <a href={CHANGELOG_PATH}>Changelog</a>
        </nav>
        <Show when={props.search}>
          <button
            type="button"
            class="docs-search"
            onClick={() => setSearching(true)}
          >
            <SearchIcon width="17" height="17" aria-hidden="true" />
            <span>Найти в документации</span>
            <kbd>Ctrl K</kbd>
          </button>
          <Show when={searching()}>
            <Suspense>
              <SiteSearchDialog onClose={() => setSearching(false)} />
            </Suspense>
          </Show>
        </Show>
      </div>
    </div>
  );
}

function Article(props: { page: DocPage }) {
  const around = createMemo(() => neighbors(props.page.slug));
  const product = () =>
    FEATURE_PAGES.find((feature) => feature.guide === props.page.href);
  const location = useLocation();
  const navigate = useNavigate();
  const translated = () => props.page.lang === 'ru';
  const original = () => translated() && location.query.lang === 'en';
  const lang = () => (original() ? 'en' : props.page.lang);
  const switchLanguage = () => {
    const query = new URLSearchParams(location.search);
    if (original()) query.delete('lang');
    else query.set('lang', 'en');
    // Not `useSearchParams`: with a heading in the address, clearing the last
    // parameter there drops the path and opens the homepage.
    navigate(
      `${location.pathname}${query.size ? `?${query}` : ''}${location.hash}`,
      { replace: true, scroll: false }
    );
  };
  return (
    <main class="documentation-page">
      <header class="documentation-heading">
        <div>
          <span>{sectionOf(props.page.slug)?.title}</span>
          <div class="documentation-actions">
            <Show when={translated()}>
              <button
                type="button"
                class="docs-copy"
                lang={original() ? 'ru' : 'en'}
                onClick={switchLanguage}
              >
                {original() ? 'По-русски' : 'In English'}
              </button>
            </Show>
            <CopyPageButton slug={props.page.slug} lang={lang()} />
          </div>
        </div>
        <h1>{props.page.navTitle}</h1>
        <p lang={props.page.lang}>{props.page.description}</p>
        <Show when={product()}>
          {(feature) => (
            <a href={feature().href}>Посмотреть, как это выглядит в Rox</a>
          )}
        </Show>
      </header>
      <article class="documentation-body" lang={lang()}>
        <Suspense fallback={<p>Загружаем страницу…</p>}>
          <Dynamic
            component={
              (original() ? originalComponents : components)[props.page.slug]
            }
            components={
              lang() === 'ru' ? russianComponents : documentationComponents
            }
          />
          <ScrollToHash />
        </Suspense>
      </article>
      <nav class="documentation-pagination" aria-label="Соседние страницы">
        <Show when={around().previous}>
          {(page) => (
            <a href={page().href} rel="prev">
              <small>Назад</small>
              {page().navTitle}
            </a>
          )}
        </Show>
        <Show when={around().next}>
          {(page) => (
            <a href={page().href} rel="next">
              <small>Дальше</small>
              {page().navTitle}
            </a>
          )}
        </Show>
      </nav>
    </main>
  );
}

export default function DocumentationPage() {
  const location = useLocation();
  const path = () => location.pathname.replace(/\/$/, '');
  const redirect = () => (redirects as Record<string, string>)[path()];
  const slug = createMemo(() => {
    try {
      return decodeURIComponent(path().replace(/^\/docs\/?/, ''));
    } catch {
      return 'unknown';
    }
  });
  const page = createMemo(() => findPage(slug()));
  let side: HTMLElement | undefined;
  // The unfolded menu is taller than the screen: keep the open guide in view.
  createEffect(
    on(slug, () => {
      // A retired address redirects before there is a menu.
      const link = side?.querySelector<HTMLElement>('[aria-current]');
      if (!side || !link) return;
      const top = link.offsetTop - side.scrollTop;
      if (top < 0 || top + link.offsetHeight > side.clientHeight)
        side.scrollTop = link.offsetTop - side.clientHeight / 2;
    })
  );
  createRenderEffect(() => {
    if (!slug())
      setPageSeo({
        title: 'Документация Rox',
        description:
          'Как перейти на Rox, подключить почту, пригласить команду, поручить работу агентам и связать Rox со своими инструментами.',
        path: DOCS_PATH,
        lang: 'ru',
      });
    else
      setPageSeo({
        title: `${page()?.navTitle ?? 'Страница не найдена'} · Документация Rox`,
        description: page()?.description ?? 'Документация Rox.',
        path: page()?.href ?? location.pathname,
        noindex: !page(),
        lang: 'ru',
      });
  });
  return (
    <Show
      when={!redirect()}
      fallback={
        <Navigate href={`${redirect()}${location.search}${location.hash}`} />
      }
    >
      <div class="rx docs" classList={{ 'docs-start': !slug() }} lang="ru">
        <DocsTabs search={!!slug()} />
        <div class="docs-layout">
          <nav ref={side} class="docs-side" aria-label="Разделы документации">
            <DocsSections current={slug()} />
          </nav>
          <Switch
            fallback={
              <main class="documentation-page">
                <header class="documentation-heading">
                  <h1>Страница не найдена</h1>
                  <p>
                    Возможно, она переехала. Откройте{' '}
                    <a href={DOCS_PATH}>начало документации</a> или
                    воспользуйтесь поиском.
                  </p>
                </header>
              </main>
            }
          >
            <Match when={!slug()}>
              <DocsHome />
            </Match>
            <Match when={page()}>
              {(current) => (
                <div class="docs-content">
                  <details
                    class="docs-side-phone"
                    onClick={(event) => {
                      if ((event.target as Element).closest('a'))
                        event.currentTarget.open = false;
                    }}
                  >
                    <summary>
                      Все разделы
                      <CaretDown width="16" height="16" aria-hidden="true" />
                    </summary>
                    <DocsSections current={slug()} />
                  </details>
                  <PageOutline label="На этой странице">
                    <Article page={current()} />
                  </PageOutline>
                </div>
              )}
            </Match>
          </Switch>
        </div>
      </div>
    </Show>
  );
}
