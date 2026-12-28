import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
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
        <span
          class="rs-title rs-text"
          ref={hint({
            icon: 'chat',
            title: 'Канал «Заявки»',
            note: 'Анна и Павел, последнее сегодня в 10:42',
          })}
        >
          <SiteIcon name="chat" size={14} />
          Канал «Заявки»
        </span>
      </p>
      <div
        class="rs-message rs-text"
        ref={hint(() => ({
          who: 'anna',
          title: 'Анна',
          online: true,
          note: 'Черновик, ещё не отправлен',
          rows: [
            inserted()
              ? ['Вставлено', 'из сниппета']
              : ['Список', 'открыт знаком «;»'],
          ],
        }))}
      >
        <Avatar person="anna" doing="пишет сообщение" />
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
                ref={hint({
                  icon: 'note',
                  title: snippet.title,
                  note: 'Нажмите, чтобы вставить',
                  rows: [
                    ['Автор', 'Анна'],
                    ['Доступ', 'вся команда'],
                  ],
                })}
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
