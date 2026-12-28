import Plus from '@icon/system/regular/plus.svg';
import { For, type JSX, onMount, type ParentProps, Show } from 'solid-js';
import { followPointer } from '../primitives/followPointer';
import { PageHeading } from './PageHeading';
import { RoxAppIcon } from './RoxAppIcon';
import { SignupButton } from './SignupButton';
import { scenesMoving } from './scenes/motion';
import '../views/page.css';
import '../views/product-page.css';

/** The sheet every page of the website except the guides is written on. */
export function Page(props: ParentProps<{ class?: string }>) {
  let page!: HTMLElement;
  onMount(() => followPointer(page));
  return (
    <main
      ref={page}
      class={`rx rx-page ${props.class ?? ''}`}
      lang="ru"
      data-still={!scenesMoving()}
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
  }>
) {
  return (
    <section class="rx-section rx-hero">
      <span class="rx-hero-chip">{props.icon}</span>
      <Show when={props.soon}>
        <span class="rx-soon">Скоро</span>
      </Show>
      <PageHeading text={props.heading} />
      <p>{props.lead}</p>
      <div class="rx-hero-actions">{props.children}</div>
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
      <h2 id="questions">Вопросы</h2>
      <div>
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
export function PageEnd(props: { heading?: string; hidePricing?: boolean }) {
  return (
    <section class="rx-section rx-end" aria-labelledby="rx-begin">
      <RoxAppIcon size={56} />
      <h2 id="rx-begin">
        {props.heading ?? 'Соберите работу в одном приложении'}
      </h2>
      <p>
        Начните один или позовите команду.
        <Show when={!props.hidePricing}>
          {' '}
          <a href="/pricing">Тарифы</a>
        </Show>
      </p>
      <SignupButton event="closing" big />
    </section>
  );
}
