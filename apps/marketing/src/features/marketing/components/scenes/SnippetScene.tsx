import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { Avatar, Fold } from './parts';

const SNIPPETS = [
  {
    title: 'Ответ на заявку',
    text: 'Спасибо за заявку! Посмотрю её сегодня и вернусь с ответом до вечера.',
  },
  {
    title: 'Как подключиться',
    text: 'Ссылка на звонок уже в приглашении. Если что-то не откроется, напишите сюда.',
  },
  {
    title: 'Итоги недели',
    text: 'Готово на этой неделе: … Дальше берёмся за … Нужна помощь с …',
  },
] as const;
/** The menu stands on an entry, then its text is in the message. */
const PHASES = 2;

/** A semicolon opens the snippets, and the picked text lands in the message. */
export function SnippetScene() {
  const scene = createScene({
    steps: SNIPPETS.length * PHASES,
    rest: 1,
    interval: 1900,
  });
  const index = () => Math.floor(scene.step() / PHASES);
  const inserted = () => scene.step() % PHASES === 1;
  const text = () => (SNIPPETS[index()] ?? SNIPPETS[0]).text;
  return (
    <div class="rs-panel rs-snippet" ref={scene.ref}>
      <p class="rs-head">
        <SiteIcon name="chat" size={14} />
        Канал «Заявки»
      </p>
      <div class="rs-message">
        <Avatar person="anna" />
        <div>
          <p>Павел, добрый день!</p>
          <p class="rs-snippet-text" data-on={inserted()}>
            {inserted() ? text() : ';'}
          </p>
        </div>
      </div>
      <ul>
        <For each={SNIPPETS}>
          {(snippet, place) => (
            <li>
              <button
                type="button"
                aria-pressed={index() === place()}
                onClick={() => scene.go(place() * PHASES + 1)}
              >
                <SiteIcon name="note" size={14} />
                <b>{snippet.title}</b>
              </button>
              <Fold open={index() === place()}>
                <small>{snippet.text}</small>
              </Fold>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
