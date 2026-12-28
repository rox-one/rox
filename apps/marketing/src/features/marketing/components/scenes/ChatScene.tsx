import { createSignal, For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { AgentAvatar, Avatar, Fold, PEOPLE, type Person } from './parts';

const TALK: readonly { who: Person | 'agent'; text: string; like: string }[] = [
  { who: 'lena', text: 'Страница запуска готова, посмотрите', like: '🔥' },
  { who: 'mark', text: 'Отлично. Что осталось до четверга?', like: '👍' },
  {
    who: 'agent',
    text: 'Осталось две задачи: снимки у Лены и цены у Олега.',
    like: '❤️',
  },
];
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
        <SiteIcon name="chat" size={14} />
        запуск
        <span class="rs-stack">
          <Avatar person="anna" />
          <Avatar person="mark" />
          <Avatar person="lena" />
          <AgentAvatar />
        </span>
      </p>
      <For each={TALK}>
        {(message, index) => {
          const liked = () => likes().includes(index());
          return (
            <Fold open={shown(index())}>
              <div class="rs-message">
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
