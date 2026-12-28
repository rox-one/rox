import { createSignal, For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Avatar, Fold, PEOPLE, type Person } from './parts';

const TALK: readonly {
  who: Person | 'agent';
  text: string;
  like: string;
  at: string;
}[] = [
  {
    who: 'lena',
    text: 'Страница запуска готова, посмотрите',
    like: '🔥',
    at: '10:42',
  },
  {
    who: 'mark',
    text: 'Отлично. Что осталось до четверга?',
    like: '👍',
    at: '10:43',
  },
  {
    who: 'agent',
    text: 'Осталось две задачи: снимки у Лены и цены у Олега.',
    like: '❤️',
    at: '10:43',
  },
];
/** Who else has reacted to each message. */
const LIKED = ['Анна и Марк', 'Лена и Анна', 'Лена и Марк'];
/** Each message is preceded by a step in which its author is typing. */
const STEPS = TALK.length * 2 + 2;

/** A team channel in which an agent answers next to people. */
export function ChatScene() {
  const scene = createScene({ steps: STEPS, rest: STEPS - 1, interval: 1200 });
  const [likes, setLikes] = createSignal<readonly number[]>([0]);
  const shown = (index: number) => scene.step() > index * 2;
  const typing = () => {
    const index = scene.step() / 2;
    return Number.isInteger(index) ? TALK[index]?.who : undefined;
  };
  return (
    <div class="rs-panel rs-chat" ref={scene.ref}>
      <p class="rs-head">
        <span
          class="rs-title rs-text"
          ref={hint({
            icon: 'chat',
            title: 'Канал «запуск»',
            note: 'Анна, Марк, Лена и агент',
            rows: [
              ['Создан', '8 января'],
              ['Последнее', 'сегодня в 10:43'],
            ],
          })}
        >
          <SiteIcon name="chat" size={14} />
          запуск
        </span>
        <span class="rs-stack">
          <Avatar person="anna" away="Не в сети, заходила в 10:44" />
          <Avatar person="mark" doing="читает канал" />
          <Avatar person="lena" doing="читает канал" />
          <AgentAvatar doing="Отвечает в канале" />
        </span>
      </p>
      <For each={TALK}>
        {(message, index) => {
          const liked = () => likes().includes(index());
          return (
            <Fold open={shown(index())}>
              <div
                class="rs-message rs-text"
                ref={hint({
                  who: message.who,
                  title:
                    message.who === 'agent'
                      ? 'Агент'
                      : PEOPLE[message.who].name,
                  note: `Отправлено сегодня, 13 января, ${message.at}`,
                  rows: [
                    ['Канал', 'запуск'],
                    ['Ответов', 'пока нет'],
                  ],
                })}
              >
                {message.who === 'agent' ? (
                  <AgentAvatar />
                ) : (
                  <Avatar person={message.who} />
                )}
                <div>
                  <b>
                    {message.who === 'agent'
                      ? 'Агент'
                      : PEOPLE[message.who].name}
                  </b>
                  <p>{message.text}</p>
                  <button
                    type="button"
                    class="rs-like"
                    aria-pressed={liked()}
                    aria-label={`${message.like} ${liked() ? 3 : 2}, реакция на сообщение: ${message.text}`}
                    disabled={!shown(index())}
                    ref={hint(() => ({
                      title: `${liked() ? 'Вы, ' : ''}${LIKED[index()]}`,
                      note: `Реакция ${message.like}`,
                    }))}
                    onClick={() =>
                      setLikes((list) =>
                        liked()
                          ? list.filter((item) => item !== index())
                          : [...list, index()]
                      )
                    }
                  >
                    <span>{message.like}</span>
                    {liked() ? 3 : 2}
                  </button>
                </div>
              </div>
            </Fold>
          );
        }}
      </For>
      <p class="rs-typing" data-on={typing() !== undefined}>
        <i />
        <i />
        <i />
      </p>
    </div>
  );
}
