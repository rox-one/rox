import { useLocation } from '@solidjs/router';
import { For, Show } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { ModuleTile } from '../components/ModuleTile';
import { MotionSwitch } from '../components/MotionSwitch';
import {
  Page,
  PageEnd,
  PageHero,
  PageQuestions,
} from '../components/PageParts';
import { SignupButton } from '../components/SignupButton';
import { SiteIcon } from '../components/SiteIcon';
import { SceneHost } from '../components/scenes/SceneHost';
import { MODULES } from '../core/modules';
import { PRODUCT_PAGES } from '../core/product-pages';
import { DOCS_PATH, isExternal } from '../core/site-links';
import { forwardGuideHash } from '../primitives/forwardGuideHash';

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

/** The one layout of the product pages; their texts are in core/product-pages. */
export default function ProductPage() {
  const path = useLocation().pathname.replace(/\/$/, '');
  const page = PRODUCT_PAGES[path];
  if (!page) throw new Error(`No product page for ${path}`);
  setPageSeo({ ...page.seo, path, lang: 'ru' });
  forwardGuideHash(() => page.guide);
  const action = page.action ?? {
    title: 'Как это работает',
    href: page.guide ?? DOCS_PATH,
  };
  const related = MODULES.filter((module) => page.related.includes(module.id));
  return (
    <Page class="rx-product">
      <PageHero
        icon={<SiteIcon name={page.icon} size={28} />}
        heading={page.heading}
        lead={page.lead}
        soon={page.soon}
      >
        <SignupButton event="hero" big />
        <Link class="rx-button rx-button-big rx-button-line" {...action} />
      </PageHero>

      <section class="rx-section" aria-label={`${page.name}: живой пример`}>
        <div class="rx-tile rx-stage">
          <SceneHost id={page.scene} />
        </div>
        <div class="rx-stage-note">
          <small>Пример живой: нажимайте на кнопки и строки</small>
          <MotionSwitch />
        </div>
      </section>

      <section
        class="rx-section rx-spaced"
        aria-label={`${page.name}: возможности`}
      >
        <ul class="rx-features">
          <For each={page.features}>
            {(feature) => (
              <li class="rx-feature">
                <SiteIcon name={feature.icon} />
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
              </li>
            )}
          </For>
        </ul>
      </section>

      <section class="rx-section" aria-labelledby="related">
        <h2 id="related">Работает вместе</h2>
        <div class="rx-bento rx-related">
          <For each={related}>{(module) => <ModuleTile module={module} />}</For>
        </div>
      </section>

      <PageQuestions
        items={page.questions.map(({ q, a }) => ({ q, a: <p>{a}</p> }))}
      />
      <PageEnd />
    </Page>
  );
}
