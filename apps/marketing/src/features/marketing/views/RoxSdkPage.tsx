import { For, Show } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { ModuleTile } from '../components/ModuleTile';
import {
  Page,
  PageEnd,
  PageHero,
  PageQuestions,
} from '../components/PageParts';
import {
  createPromptCopy,
  PromptNotice,
  SetupWithAgentButton,
} from '../components/SetupWithAgent';
import { SignupButton } from '../components/SignupButton';
import { SiteIcon } from '../components/SiteIcon';
import { SceneHost } from '../components/scenes/SceneHost';
import { MODULES } from '../core/modules';
import { PRODUCT_PAGES } from '../core/product-pages';
import { SDK_AGENT_PROMPT } from '../core/sdk-agent-prompt';
import './rox-sdk-page.css';

const PATH = '/sdk';

/** The page of the SDK. Its texts are the `/sdk` record of core/product-pages;
    the view is its own because of the prompt for a coding agent. */
export default function RoxSdkPage() {
  const page = PRODUCT_PAGES[PATH];
  setPageSeo({ ...page.seo, path: PATH, lang: 'ru' });
  const { outcome, copy } = createPromptCopy();
  const related = MODULES.filter((module) => page.related.includes(module.id));
  return (
    <Page class="rx-product rx-sdk">
      <PageHero
        icon={<SiteIcon name={page.icon} size={26} />}
        heading={page.heading}
        lead={page.lead}
      >
        <SignupButton event="hero" big />
        <a
          class="rx-button rx-button-big rx-button-line"
          href={page.action?.href}
        >
          {page.action?.title}
        </a>
        <SetupWithAgentButton onPress={copy} />
      </PageHero>

      <section class="rx-section" aria-label={`${page.name}: живой пример`}>
        <div class="rx-tile rx-stage">
          <SceneHost id={page.scene} />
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
                <h2>{feature.title}</h2>
                <p>{feature.text}</p>
                <Show when={feature.link}>
                  {(link) => (
                    <a
                      href={link().href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {link().title}
                    </a>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
      </section>

      <section class="rx-section rx-sdk-prompt" aria-labelledby="agent-prompt">
        <h2 id="agent-prompt">Настройку можно поручить агенту</h2>
        <p>
          Скопируйте промпт и отправьте его своему агенту. Он установит пакет,
          подскажет, где взять ключ, и проверит подключение.
        </p>
        <details>
          <summary>Посмотреть промпт</summary>
          <pre tabindex="0">{SDK_AGENT_PROMPT}</pre>
        </details>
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
      <PromptNotice outcome={outcome()} />
    </Page>
  );
}
