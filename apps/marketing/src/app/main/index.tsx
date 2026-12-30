/* @refresh reload */
import { hydrate, render } from 'solid-js/web';
import './index.css';

import { preserveHeroEntrance } from '../utils/utilHeroEntrance';
import { keepStills } from '../../features/marketing/components/scenes/stills';
import { App, preloadProductRoute } from './App';

const root = document.getElementById('root');

if (import.meta.env.DEV && !(root instanceof HTMLElement)) {
  throw new Error(
    'Root element not found. Did you forget to add it to your index.html? Or maybe the id attribute got misspelled?'
  );
}

async function startWebsite() {
  // Keep the first paint until the requested page and its styles exist.
  // Do not await this at module scope: a lazy route may import shared code
  // the bundler placed in this entry, so the entry must finish evaluating first.
  await preloadProductRoute(window.location.pathname);
  // The prerendered page carries the styles of what it shows; what the scripts
  // add needs the full files, see scripts/pageCss.ts.
  await Promise.all(
    [...document.querySelectorAll<HTMLLinkElement>('link[data-later=""]')].map(
      (link) =>
        new Promise<void>((resolve) => {
          link.addEventListener('load', () => resolve(), { once: true });
          link.addEventListener('error', () => resolve(), { once: true });
        })
    )
  );

  // Solid render appends rather than hydrates product pages.
  if (root!.hasAttribute('data-hydrate-homepage')) {
    hydrate(() => <App />, root!);
  } else {
    const finishHeroHandoff = preserveHeroEntrance(root!);
    keepStills(root!);
    root!.textContent = '';
    render(() => <App />, root!);
    finishHeroHandoff();
  }
  root!.dataset.publicReady = 'true';
}

startWebsite().catch((error) => {
  console.error('Unable to initialize the public website', error);
});
