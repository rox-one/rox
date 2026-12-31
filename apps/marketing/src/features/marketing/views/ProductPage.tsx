import { useLocation } from '@solidjs/router';
import { For, type JSX, onCleanup, onMount, Show } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { ModuleTile } from '../components/ModuleTile';
import { Words } from '../components/PageHeading';
import {
  Page,
  PageEnd,
  PageHero,
  PageQuestions,
} from '../components/PageParts';
import { SignupButton } from '../components/SignupButton';
import { SiteIcon } from '../components/SiteIcon';
import { createContract } from '../components/scenes/contract';
import { SceneHost } from '../components/scenes/SceneHost';
import { MODULES } from '../core/modules';
import {
  PART_GROUPS,
  PRODUCT_PAGES,
  type ProductPageText,
} from '../core/product-pages';
import { DOCS_PATH, isExternal, type SiteIconName } from '../core/site-links';
import { toneOf } from '../core/tones';
import { slideMark } from '../motion/behaviours';
import { loadSpring, onEngine } from '../motion/engines';
import { Glyph } from '../motion/Glyph';
import { HeroThreads, iconEnd } from '../motion/HeroThreads';
import { forwardGuideHash } from '../primitives/forwardGuideHash';
import { whenSeen } from '../primitives/motion';

function Link(props: { title: string; href: string; class?: string }) {
  const away = () => isExternal(props.href);
  return (
    <a
      class={props.class}
      href={props.href}
      target={away() ? '_blank' : undefined}
      rel={away() ? 'noopener noreferrer' : undefined}
    >
      {props.title}
    </a>
  );
}

/** The parts tied to the icon in the opening: the related ones and one more,
    so that both sides carry two. */
function neighbours(page: ProductPageText): SiteIconName[] {
  const near = MODULES.filter((module) => page.related.includes(module.id));
  const more = MODULES.find(
    (module) => module.icon !== page.icon && !near.includes(module)
  );
  return [...near, ...(more ? [more] : [])].map((module) => module.icon);
}

/** Every part one press away: four cards in the colours of the home page. */
function AllParts(props: { path: string }) {
  let row!: HTMLDivElement;
  onEngine(loadSpring, (engine) => {
    const stops = [...row.querySelectorAll<HTMLElement>('ul')].map((list) =>
      slideMark(list, engine)
    );
    return () => {
      for (const stop of stops) stop();
    };
  });
  // Their icons are drawn one after another once the row is reached.
  onMount(() => {
    if (row.getBoundingClientRect().top < window.innerHeight) return;
    let drawn: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => clearTimeout(drawn));
    onCleanup(
      whenSeen(
        row,
        () => {
          row.dataset.drawn = '';
          drawn = setTimeout(() => delete row.dataset.drawn, 2200);
        },
        { once: true }
      )
    );
  });
  return (
    <nav class="rx-section rx-parts" aria-labelledby="parts">
      <h2 id="parts">
        <Words text="Все части Rox" />
      </h2>
      <div ref={row}>
        <For each={PART_GROUPS}>
          {(group) => (
            <div
              class="rx-parts-group rx-card"
              data-tone={group.tone}
              data-rise
            >
              <h3>{group.title}</h3>
              <ul>
                <li class="rx-slide" aria-hidden="true" />
                <For each={group.paths}>
                  {(href, index) => (
                    <li>
                      <a
                        style={{ '--i': index() }}
                        href={href}
                        aria-current={href === props.path ? 'page' : undefined}
                      >
                        <SiteIcon name={PRODUCT_PAGES[href]!.icon} />
                        {PRODUCT_PAGES[href]!.name}
                      </a>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          )}
        </For>
      </div>
    </nav>
  );
}

/** The one layout of the product pages; their texts are in core/product-pages.
    A page may add buttons to the opening and a section after the features. */
export function ProductLayout(props: {
  path: string;
  class?: string;
  actions?: JSX.Element;
  children?: JSX.Element;
}) {
  const path = props.path;
  const page = PRODUCT_PAGES[path];
  if (!page) throw new Error(`No product page for ${path}`);
  setPageSeo({ ...page.seo, path, lang: 'ru' });
  forwardGuideHash(() => page.guide);
  const action = page.action ?? {
    title: 'Как это работает',
    href: page.guide ?? DOCS_PATH,
  };
  const contract = createContract();
  const related = MODULES.filter((module) => page.related.includes(module.id));
  return (
    <Page class={`rx-product ${props.class ?? ''}`} tone={toneOf(page.icon)}>
      <PageHero
        icon={<SiteIcon name={page.icon} size={30} />}
        heading={page.heading}
        lead={page.lead}
        soon={page.soon}
        behind={<HeroThreads ends={neighbours(page).map(iconEnd)} />}
      >
        <SignupButton event="hero" big />
        <Link class="rx-button rx-button-big rx-button-line" {...action} />
        {props.actions}
      </PageHero>

      <section class="rx-section" aria-label={`${page.name}: живой пример`}>
        <div class="rx-tile rx-stage">
          <SceneHost id={page.scene} contract={contract} />
        </div>
      </section>

      <section
        class="rx-section rx-spaced"
        aria-label={`${page.name}: возможности`}
      >
        <ul class="rx-features">
          <For each={page.features}>
            {(feature) => (
              <li class="rx-feature rx-card" data-glyph-card data-rise>
                <Glyph name={feature.icon} />
                <div>
                  <h2>
                    {feature.title}
                    <Show when={feature.soon}>
                      <span class="rx-soon">Скоро</span>
                    </Show>
                  </h2>
                  <p>{feature.text}</p>
                  <Show when={feature.link}>
                    {(link) => <Link {...link()} />}
                  </Show>
                </div>
              </li>
            )}
          </For>
        </ul>
      </section>

      {props.children}

      <section class="rx-section" aria-labelledby="related">
        <h2 id="related">
          <Words text="Работает вместе" />
        </h2>
        <div class="rx-bento rx-related">
          <For each={related}>
            {(module) => <ModuleTile module={module} contract={contract} />}
          </For>
        </div>
      </section>

      <AllParts path={path} />

      <PageQuestions
        items={page.questions.map(({ q, a }) => ({ q, a: <p>{a}</p> }))}
      />
      <PageEnd />
    </Page>
  );
}

export default function ProductPage() {
  return <ProductLayout path={useLocation().pathname.replace(/\/$/, '')} />;
}
