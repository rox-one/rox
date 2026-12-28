import Plus from '@icon/system/regular/plus.svg';
import {
  For,
  type JSX,
  onCleanup,
  onMount,
  type ParentProps,
  Show,
} from 'solid-js';
import type { Tone } from '../core/tones';
import {
  giveWay,
  pullToPointer,
  riseIntoView,
  unfoldDetails,
  washOnPress,
} from '../motion/behaviours';
import { loadSpring, onEngine } from '../motion/engines';
import { followPointer } from '../primitives/followPointer';
import { revealWords, stopAll } from '../primitives/motion';
import { PageHeading, Words } from './PageHeading';
import { SignupButton } from './SignupButton';
import '../views/page.css';
import '../views/product-page.css';
import '../views/inner-pages.css';

/** The sheet every page of the website except the guides is written on. */
export function Page(props: ParentProps<{ class?: string; tone?: Tone }>) {
  let page!: HTMLElement;
  onMount(() => {
    followPointer(page);
    const headings = [...page.querySelectorAll<HTMLElement>('h2')].map((h2) =>
      revealWords([...h2.querySelectorAll<HTMLElement>('.rx-word')])
    );
    onCleanup(stopAll(washOnPress(page), ...headings));
  });
  onEngine(loadSpring, (engine) => {
    const stops = [
      riseIntoView(page, engine),
      unfoldDetails(page, engine),
      pullToPointer(page, engine),
      giveWay(
        {
          hero: page.querySelector<HTMLElement>('.rx-hero-text'),
          stage: page.querySelector<HTMLElement>('.rx-stage'),
        },
        engine
      ),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  });
  return (
    <main
      ref={page}
      class={`rx rx-page rx-inner ${props.class ?? ''}`}
      data-tone={props.tone}
      lang="ru"
    >
      {props.children}
    </main>
  );
}

/** The opening of a page: what it is about and what to do next. */
export function PageHero(
  props: ParentProps<{
    icon: JSX.Element;
    heading: string;
    lead: JSX.Element;
    soon?: boolean;
    /** What moves behind the texts. */
    behind?: JSX.Element;
  }>
) {
  return (
    <section class="rx-section rx-hero">
      {props.behind}
      <div class="rx-hero-text">
        <span class="rx-hero-chip">{props.icon}</span>
        <Show when={props.soon}>
          <span class="rx-soon">Скоро</span>
        </Show>
        <PageHeading text={props.heading} />
        <p>{props.lead}</p>
        <Show when={props.children}>
          <div class="rx-hero-actions">{props.children}</div>
        </Show>
      </div>
    </section>
  );
}

export type Question = { q: string; a: JSX.Element };

/** The build reads the questions of a page by these class names and hands them
    to search engines, see `extractFaq` in scripts/prerender.ts. */
export function PageQuestions(props: { items: readonly Question[] }) {
  return (
    <section
      class="rx-section rx-questions rx-spaced"
      aria-labelledby="questions"
    >
      <div class="rx-ask rx-card" data-rise>
        <h2 id="questions">Вопросы</h2>
        <div>
          <p>Не нашли ответ? Напишите нам, и мы поможем.</p>
          <a class="rx-button rx-button-line" href="/docs/support">
            Поддержка
          </a>
        </div>
      </div>
      <div class="rx-answers">
        <For each={props.items}>
          {(item) => (
            <details class="rx-faq__item">
              <summary>
                <span>{item.q}</span>
                <Plus width="16" height="16" aria-hidden="true" />
              </summary>
              <div class="rx-faq__answer">{item.a}</div>
            </details>
          )}
        </For>
      </div>
    </section>
  );
}

/** Every page closes with the same call. */
export function PageEnd(props: { heading?: string }) {
  return (
    <section class="rx-section rx-closing" aria-labelledby="rx-begin">
      <div class="rx-end">
        <h2 id="rx-begin">
          <Words text={props.heading ?? 'Соберите работу в одном приложении'} />
        </h2>
        <p>Начните один или позовите команду.</p>
        <SignupButton event="closing" big />
      </div>
    </section>
  );
}
