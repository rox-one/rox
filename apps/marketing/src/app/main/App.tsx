import { Navigate, Route, Router, useLocation } from '@solidjs/router';
import type { Component, ParentComponent } from 'solid-js';
import {
  createEffect,
  createSignal,
  For,
  lazy,
  on,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { isServer } from 'solid-js/web';
import {
  applyPalette,
  preferredPalette,
} from '../../features/setup/sitePalette';
import '../../styles/dark-theme.css';
import '../../styles/body-headings.css';
import '../../features/setup/cream-preview.css';
import '../../styles/site-tokens.css';
import '../../features/marketing/components/site-cta.css';
import { BackToTop } from '../../features/marketing/components/BackToTop';
import { SiteFooter } from '../../features/marketing/components/SiteFooter';
import { SiteHeader } from '../../features/marketing/components/SiteHeader';
import { OPEN } from '../../features/marketing/core/availability';
import { PRODUCT_PAGES } from '../../features/marketing/core/product-pages';
import { enterPage } from '../../features/marketing/motion/behaviours';
import { loadSpring } from '../../features/marketing/motion/engines';
import { HomePage } from '../../features/marketing/views/HomePage';
import { applyTheme } from '../../lib/theme/utils/themeUtils';
import { UtilWrap } from '../components/utils/UtilWrap';
import { analytics } from '../utils/utilAnalytic';

const RouteReplaceApps = lazy(
  () => import('../../features/marketing/views/ReplaceAppsPage')
);

const RouteLegal = lazy(() =>
  import('../routes/RouteLegal').then((module) => ({
    default: module.RouteLegal,
  }))
);
const RouteTerms = lazy(() =>
  import('../routes/RouteTerms').then((module) => ({
    default: module.RouteTerms,
  }))
);
const RoutePrivacy = lazy(() =>
  import('../routes/RoutePrivacy').then((module) => ({
    default: module.RoutePrivacy,
  }))
);
const RouteDpa = lazy(() =>
  import('../routes/RouteDpa').then((module) => ({ default: module.RouteDpa }))
);
const RouteDeleteAccount = lazy(async () => {
  const module = await import('../routes/RouteDeleteAccount');
  return { default: module.RouteDeleteAccount };
});
const RouteTest = lazy(() =>
  import('../routes/RouteTest').then((module) => ({
    default: module.RouteTest,
  }))
);
const RouteStartupsRedirect = lazy(() =>
  import('../routes/RouteStartupsRedirect').then((module) => ({
    default: module.RouteStartupsRedirect,
  }))
);
const RouteChangelog = lazy(
  () => import('../../features/changelog/views/ChangelogPage')
);
const RouteDirectory = lazy(
  () => import('../../features/directory/views/DirectoryPage')
);
const RoutePlugins = lazy(
  () => import('../../features/plugins/views/PluginsPage')
);
const DocumentationPage = lazy(
  () => import('../../features/documentation/views/DocumentationPage')
);
const ProductPage = lazy(
  () => import('../../features/marketing/views/ProductPage')
);
const RoxSdkPage = lazy(
  () => import('../../features/marketing/views/RoxSdkPage')
);
const PricingPage = lazy(
  () => import('../../features/marketing/views/PricingPage')
);
// Resolve the requested product module (including its CSS) before replacing
// prerendered HTML. Otherwise the root paints only the header on a cold visit.
export function preloadProductRoute(pathname: string) {
  const routes = new Map([
    ['/replace-apps', RouteReplaceApps],
    ['/pricing', PricingPage],
    ['/sdk', RoxSdkPage],
    ['/changelog', RouteChangelog],
    ['/directory', RouteDirectory],
    ['/plugins', RoutePlugins],
  ]);
  // Every package has a page of its own.
  if (pathname.startsWith('/plugins/')) return RoutePlugins.preload();
  if (/^\/download(?:\/|$)/.test(pathname)) return RouteDownload.preload();
  if (/^\/docs(?:\/|$)/.test(pathname)) return DocumentationPage.preload();
  const path = pathname.replace(/\/$/, '');
  const own = routes.get(path);
  if (own) return own.preload();
  if (path in PRODUCT_PAGES) return ProductPage.preload();
}

const RouteDownload = lazy(async () => {
  const module = await import('../routes/RouteDownload');
  return { default: module.RouteDownload };
});
const RoutePartners = lazy(() =>
  import('../routes/RoutePartners').then((module) => ({
    default: module.RoutePartners,
  }))
);
const RoutePartnerTerms = lazy(() =>
  import('../routes/RoutePartnerTerms').then((module) => ({
    default: module.RoutePartnerTerms,
  }))
);
const RouteMobileSignupRedirect = lazy(() =>
  import('../routes/RouteMobileSignupRedirect').then((module) => ({
    default: module.RouteMobileSignupRedirect,
  }))
);

/*
macro is
mold to your business
maybe self host
mcp docs

imagen if the product was a dev tool.
agentic hivemind for yourn business

the iphone of tokens
macbook of protons
*/

/** The element that holds a page. */
const PAGE = 'main, .changelog, .light-page';

const RootLayout: ParentComponent = (props) => {
  const location = useLocation();
  createEffect(() => {
    void location.search;
    void location.pathname;
    if (!isServer) {
      applyPalette(preferredPalette(location.pathname), location.pathname);
    }
  });
  let scrollRef!: HTMLDivElement;
  const [scrolled, setScrolled] = createSignal(false);
  // The retired phone signup paths only forward to the app.
  const hasChrome = () =>
    !['/mobile-signup', '/mobile-signup-sent'].includes(
      location.pathname.replace(/\/$/, '')
    );
  // These pages lay themselves out across the whole width.
  const isFullWidth = () => {
    const path = location.pathname.replace(/\/$/, '');
    return (
      path === '' ||
      path in PRODUCT_PAGES ||
      ['/pricing', '/download', '/replace-apps'].includes(path) ||
      /^\/docs(?:\/|$)/.test(path)
    );
  };

  // Lets the shared CTA handler navigate client-side (mobile email capture is
  // a site route now), which it can't do on its own outside the Router.

  createEffect(
    on(
      () => location.pathname,
      (path) => {
        analytics.pageView(path);
      },
      { defer: true } // Skip initial run - GA4/Meta Pixel track initial pageview on init
    )
  );

  createEffect(
    on(
      () => location.pathname,
      () => {
        requestAnimationFrame(() => {
          scrollRef?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        });
      },
      { defer: true }
    )
  );

  // Another page comes in softly. It may still be loading, so the next frames
  // look for it; inside the guides and the catalog the page stays the same.
  let shown: Element | null = null;
  onMount(() => {
    shown = scrollRef.querySelector<HTMLElement>(PAGE);
  });
  createEffect(
    on(
      () => location.pathname,
      () => {
        let frames = 90;
        const look = () => {
          const main = scrollRef?.querySelector<HTMLElement>(PAGE);
          if (!main || main === shown) {
            if (frames-- > 0) requestAnimationFrame(look);
            return;
          }
          shown = main;
          loadSpring().then(
            (engine) => enterPage(main, engine),
            () => {}
          );
        };
        requestAnimationFrame(look);
      },
      { defer: true }
    )
  );

  onMount(() => {
    if (!scrollRef) return;
    const handleScroll = () => {
      setScrolled(scrollRef.scrollTop > 8);
    };

    handleScroll();
    scrollRef.addEventListener('scroll', handleScroll, { passive: true });
    onCleanup(() => scrollRef.removeEventListener('scroll', handleScroll));
  });

  return (
    <>
      <div
        id="app-scroll-root"
        ref={scrollRef}
        style={{
          'overscroll-behavior': 'none',
          'box-sizing': 'border-box',
          'scrollbar-width': 'none',
          'overflow-y': 'scroll',
          'overflow-x': 'hidden',
          // Moves the line of the header and the ring of the "up" button.
          'scroll-timeline': '--rx-read block',
          // Viewport units are NOT scaled by the html `zoom` (--site-scale), so
          // 100vw would render 10% wider than the screen and shove the centered
          // grid content off to the right. Divide by the zoom to land exactly
          // on the real viewport.
          height: 'calc(100dvh / var(--site-scale, 1))',
          // The footer rests at the bottom of a short page.
          display: 'grid',
          'grid-template-columns': 'minmax(0, 1fr)',
          'grid-template-rows': '1fr auto',
          width: 'calc(100vw / var(--site-scale, 1))',
        }}
      >
        <Show when={hasChrome()}>
          <SiteHeader currentPath={location.pathname} scrolled={scrolled()} />
        </Show>
        <Show
          when={isFullWidth()}
          fallback={<UtilWrap>{props.children}</UtilWrap>}
        >
          <Suspense fallback={<div />}>{props.children}</Suspense>
        </Show>
        <Show when={hasChrome()}>
          <SiteFooter />
          <BackToTop root={() => scrollRef} />
        </Show>
      </div>
    </>
  );
};

export const App: Component<{
  /** Request path for build-time prerendering (ignored in the browser). */ url?: string;
}> = (props) => {
  // The animal clock now starts itself while animate() subscribers exist —
  // no unconditional global rAF loop.
  applyTheme('Macro');

  return (
    <Router root={RootLayout} url={props.url}>
      <Route path="/" component={HomePage} />
      <Route path="/replace-apps" component={RouteReplaceApps} />
      <Route path="/docs" component={DocumentationPage} />
      <Route path="/docs/*" component={DocumentationPage} />
      <Route path="/startups" component={RouteStartupsRedirect} />
      <For each={Object.keys(PRODUCT_PAGES)}>
        {(path) => (
          <Route
            path={path}
            component={path === '/sdk' ? RoxSdkPage : ProductPage}
          />
        )}
      </For>
      <Route
        path="/projects"
        component={() => {
          const location = useLocation();
          return <Navigate href={`/tasks${location.search}${location.hash}`} />;
        }}
      />

      <Route path="/pricing" component={PricingPage} />
      <Route path="/changelog" component={RouteChangelog} />
      <Route path="/directory" component={RouteDirectory} />
      <Route path="/plugins/:package?" component={RoutePlugins} />
      <Route path="/download" component={RouteDownload} />
      {/* Texts that bind the company, once it has approved them. */}
      {OPEN.legal && (
        <>
          <Route path="/legal" component={RouteLegal} />
          <Route path="/terms" component={RouteTerms} />
          <Route path="/privacy" component={RoutePrivacy} />
          <Route path="/delete-account" component={RouteDeleteAccount} />
          <Route path="/dpa" component={RouteDpa} />
          <Route path="/partners" component={RoutePartners} />
          <Route path="/partners/terms" component={RoutePartnerTerms} />
        </>
      )}
      {/* The retired phone email capture forwards old links to app signup. */}
      <Route path="/mobile-signup" component={RouteMobileSignupRedirect} />
      <Route path="/mobile-signup-sent" component={RouteMobileSignupRedirect} />
      {/* The switching guide. Prerendered and in the sitemap; reached from the
          versus posts and the footer rather than the header nav. */}
      <Route
        path="/migrate"
        component={() => {
          const location = useLocation();
          return (
            <Navigate
              href={`/docs/switch-to-macro${location.search}${location.hash}`}
            />
          );
        }}
      />
      <Route path="/test" component={RouteTest} />
    </Router>
  );
};
