import Reply from '@icon/system/regular/arrow-bend-up-left.svg';
import Hash from '@icon/system/regular/hash.svg';
import Send from '@icon/system/regular/paper-plane-tilt.svg';
import Close from '@icon/system/regular/x.svg';
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import {
  TOOLS,
  type ToolId,
  ToolPanel,
  Widget,
  type WidgetId,
} from './ChatTools';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Avatar, Fold, PEOPLE, type Person } from './parts';

type Author = Person | 'agent';
type Message = {
  who: Author;
  text: string;
  at: string;
  /** Who has reacted already, by reaction. */
  likes?: readonly (readonly [string, string])[];
  object?: { icon: SiteIconName; title: string; note: string };
  widget?: WidgetId;
  answers?: readonly { who: Author; text: string; at: string }[];
};
type Room = {
  id: string;
  title: string;
  about: string;
  /** A private talk has a face where a channel has its sign. */
  person?: Person;
  unread?: number;
  people: readonly Person[];
  draft: string;
  talk: readonly Message[];
};

const ROOMS: readonly Room[] = [
  {
    id: 'launch',
    title: 'запуск',
    about: 'Всё, что осталось до четверга',
    people: ['anna', 'mark', 'lena'],
    draft: 'Публикуем в четверг в 11:00',
    talk: [
      {
        who: 'lena',
        text: 'Страница запуска готова, посмотрите',
        at: '10:42',
        likes: [
          ['🔥', 'Анна и Марк'],
          ['👏', 'Марк'],
        ],
        object: {
          icon: 'doc',
          title: 'План запуска',
          note: 'документ, изменён сегодня',
        },
        answers: [
          { who: 'mark', text: 'Заголовок отличный', at: '10:43' },
          { who: 'anna', text: 'Поменяйте второй снимок', at: '10:44' },
          { who: 'agent', text: 'Завёл задачу на снимок', at: '10:44' },
        ],
      },
      {
        who: 'mark',
        text: 'Отлично. Голосуем за день, агент соберёт остальное',
        widget: 'poll',
        at: '10:43',
        likes: [['👍', 'Лена и Анна']],
      },
      {
        who: 'agent',
        text: 'Осталось две задачи: снимки у Лены и цены у Олега.',
        at: '10:43',
        likes: [['❤️', 'Лена и Марк']],
        widget: 'progress',
        answers: [
          { who: 'lena', text: 'Снимки пришлю сегодня', at: '10:45' },
          { who: 'agent', text: 'Напомню в 17:00', at: '10:45' },
        ],
      },
    ],
  },
  {
    id: 'contracts',
    title: 'договоры',
    about: 'Правки и подписи',
    unread: 2,
    people: ['anna', 'mark'],
    draft: 'Подпишу сегодня до 18:00',
    talk: [
      {
        who: 'mark',
        text: 'Отметил два пункта во второй версии',
        at: '10:02',
        object: {
          icon: 'doc',
          title: 'Договор, версия 3',
          note: 'документ, открыт у Марка',
        },
        answers: [{ who: 'anna', text: 'Смотрю', at: '10:05' }],
      },
      {
        who: 'agent',
        text: 'Сравнил версии: изменились сроки в 3.2 и оплата в 5.1.',
        widget: 'sign',
        at: '10:03',
        likes: [['👍', 'Марк']],
      },
    ],
  },
  {
    id: 'sales',
    title: 'продажи',
    about: 'Сделки и вопросы клиентов',
    people: ['anna', 'oleg'],
    draft: 'Отправлю счёт после созвона',
    talk: [
      {
        who: 'oleg',
        text: '«Север» просит счёт до пятницы',
        at: '9:31',
        object: {
          icon: 'crm',
          title: 'Север',
          note: 'сделка, этап «Договор»',
        },
        answers: [
          { who: 'agent', text: 'Черновик счёта готов', at: '9:32' },
          { who: 'oleg', text: 'Спасибо, проверю', at: '9:40' },
        ],
      },
      {
        who: 'anna',
        text: 'Договор согласован, можно выставлять',
        at: '9:44',
        likes: [['🎉', 'Олег']],
      },
      {
        who: 'agent',
        text: 'Обновил сводку за месяц',
        at: '9:45',
        widget: 'sales',
      },
    ],
  },
  {
    id: 'lena',
    title: 'Лена',
    about: 'Личные сообщения',
    person: 'lena',
    unread: 1,
    people: ['anna', 'lena'],
    draft: 'Да, давай после созвона',
    talk: [
      { who: 'lena', text: 'Есть пять минут по снимкам?', at: '10:40' },
      {
        who: 'lena',
        text: 'Сомневаюсь между двумя для обложки',
        at: '10:41',
        likes: [['👀', 'Анна']],
      },
    ],
  },
  {
    id: 'mark',
    title: 'Марк',
    about: 'Личные сообщения',
    person: 'mark',
    people: ['anna', 'mark'],
    draft: 'Увидимся в 15:00',
    talk: [
      { who: 'mark', text: 'Прислал правки письмом', at: '9:58' },
      { who: 'anna', text: 'Вижу, завела задачу', at: '10:02' },
    ],
  },
];
const LAUNCH = ROOMS[0]!;
const nameOf = (who: Author) => (who === 'agent' ? 'Агент' : PEOPLE[who].name);

/** The three messages, each after its typing, then a thread and its answers. */
const TALK_STEPS = LAUNCH.talk.length * 2;
/** The tools that open by themselves before the thread comes back. */
const TOUR: readonly ToolId[] = ['tasks', 'call', 'files'];
const TOUR_STEP = TALK_STEPS + 5;
const STEPS = TOUR_STEP + TOUR.length + 1;

function Face(props: { who: Author; doing?: string }) {
  return (
    <Show
      when={props.who !== 'agent' && props.who}
      fallback={<AgentAvatar doing={props.doing} />}
    >
      {(who) => <Avatar person={who()} doing={props.doing} />}
    </Show>
  );
}

/** A team's channels: the list, the talk and a thread that opens over it. */
export function ChatScene() {
  const scene = createScene({ steps: STEPS, rest: STEPS - 1, interval: 1100 });
  const [roomId, setRoomId] = createSignal(LAUNCH.id);
  const [thread, setThread] = createSignal<number | undefined>(0);
  const [tool, setTool] = createSignal<ToolId>();
  const [likes, setLikes] = createSignal<readonly string[]>(['launch-0-🔥']);
  const [read, setRead] = createSignal<readonly string[]>([]);
  const [sent, setSent] = createSignal<readonly string[]>([]);
  const [shown, setShown] = createSignal(LAUNCH.talk.length);
  const [answers, setAnswers] = createSignal(3);
  const [typing, setTyping] = createSignal<Author>();
  const room = () => ROOMS.find((item) => item.id === roomId()) ?? LAUNCH;

  // The first channel plays by itself until the visitor takes over.
  createEffect(
    on(
      scene.step,
      (step) => {
        setShown(Math.min(LAUNCH.talk.length, Math.ceil(step / 2)));
        setTyping(
          step < TALK_STEPS && step % 2 === 0
            ? LAUNCH.talk[step / 2]?.who
            : undefined
        );
        const shownTool = TOUR[step - TOUR_STEP];
        setTool(shownTool);
        setThread(step > TALK_STEPS && !shownTool ? 0 : undefined);
        setAnswers(Math.max(0, step - TALK_STEPS - 1));
      },
      { defer: true }
    )
  );
  const take = () => {
    scene.take();
    setTyping(undefined);
    setShown(LAUNCH.talk.length);
    setAnswers(3);
  };
  const enter = (next: Room) => {
    take();
    setRoomId(next.id);
    setTool(undefined);
    setRead((all) => [...all, next.id]);
    const first = next.talk.findIndex((item) => item.answers);
    setThread(first < 0 ? undefined : first);
  };
  const openThread = (index: number) => {
    take();
    setTool(undefined);
    setThread((now) => (now === index ? undefined : index));
  };
  const openTool = (id: ToolId) => {
    take();
    setThread(undefined);
    setTool((now) => (now === id ? undefined : id));
  };
  const toggleLike = (key: string) => {
    take();
    setLikes((all) =>
      all.includes(key) ? all.filter((item) => item !== key) : [...all, key]
    );
  };
  const opened = () => {
    const index = thread();
    return index === undefined ? undefined : room().talk[index];
  };

  function RoomButton(props: { room: Room }) {
    const unread = () =>
      read().includes(props.room.id) ? 0 : (props.room.unread ?? 0);
    return (
      <button
        type="button"
        aria-pressed={roomId() === props.room.id}
        data-unread={unread() > 0}
        onClick={() => enter(props.room)}
        ref={hint(() => ({
          title: props.room.person
            ? props.room.title
            : `Канал «${props.room.title}»`,
          note: props.room.about,
          rows: [
            ['Участники', props.room.people.map(nameOf).join(', ')],
            ['Новых', unread() ? String(unread()) : 'всё прочитано'],
          ],
        }))}
      >
        <Show
          when={props.room.person}
          fallback={<Hash width="13" height="13" aria-hidden="true" />}
        >
          {(person) => <Avatar person={person()} />}
        </Show>
        {props.room.title}
        <Show when={unread()}>
          <small>{unread()}</small>
        </Show>
      </button>
    );
  }

  return (
    <div
      class="rs-panel rs-chat"
      ref={scene.ref}
      data-thread={Boolean(opened() || tool())}
    >
      <div class="rs-chat-side">
        <b
          class="rs-text"
          ref={hint({
            icon: 'team',
            title: 'Команда запуска',
            note: 'Четыре человека и агент',
          })}
        >
          Команда запуска
        </b>
        <small>Каналы</small>
        <For each={ROOMS.filter((item) => !item.person)}>
          {(item) => <RoomButton room={item} />}
        </For>
        <small>Личные сообщения</small>
        <For each={ROOMS.filter((item) => item.person)}>
          {(item) => <RoomButton room={item} />}
        </For>
      </div>

      <div class="rs-chat-main">
        <p class="rs-head">
          <span
            class="rs-title rs-text"
            ref={hint(() => ({
              icon: 'chat',
              title: room().person
                ? `Разговор с человеком: ${room().title}`
                : `Канал «${room().title}»`,
              note: room().about,
            }))}
          >
            <Show when={!room().person}>
              <Hash width="14" height="14" aria-hidden="true" />
            </Show>
            <b>{room().title}</b>
          </span>
          <small>{room().about}</small>
          <span class="rs-stack">
            <For each={room().people}>
              {(person) => <Avatar person={person} doing="читает" />}
            </For>
            <AgentAvatar doing="Отвечает в канале" />
          </span>
        </p>

        <Show when={!room().person}>
          <div class="rs-chat-tools">
            <For each={TOOLS}>
              {(item) => (
                <button
                  type="button"
                  aria-expanded={tool() === item.id}
                  data-live={item.id === 'call'}
                  onClick={() => openTool(item.id)}
                  ref={hint({
                    icon: item.icon,
                    title: item.title,
                    note: 'Открывается рядом с разговором',
                  })}
                >
                  <SiteIcon name={item.icon} size={14} />
                  {item.title}
                  <small>{item.note}</small>
                </button>
              )}
            </For>
          </div>
        </Show>

        {/* Keyed, so another channel plays its entrance. */}
        <Show when={room()} keyed>
          {(current) => (
            <div class="rs-chat-talk">
              <For each={current.talk}>
                {(message, index) => {
                  const key = `${current.id}-${index()}`;
                  const visible = () => current !== LAUNCH || shown() > index();
                  return (
                    <Fold open={visible()}>
                      <div
                        class="rs-message"
                        data-open={thread() === index()}
                        ref={hint({
                          who: message.who,
                          title: nameOf(message.who),
                          note: `Отправлено сегодня, 13 января, ${message.at}`,
                          rows: [
                            ['Где', current.title],
                            [
                              'Ответов',
                              message.answers
                                ? String(message.answers.length)
                                : 'пока нет',
                            ],
                          ],
                        })}
                      >
                        <Face who={message.who} doing="пишет в канале" />
                        <div>
                          <b>{nameOf(message.who)}</b> <time>{message.at}</time>
                          <p>{message.text}</p>
                          <Show when={message.object}>
                            {(object) => (
                              <span
                                class="rs-object"
                                ref={hint({
                                  icon: object().icon,
                                  title: object().title,
                                  note: object().note,
                                })}
                              >
                                <SiteIcon name={object().icon} size={14} />
                                {object().title}
                              </span>
                            )}
                          </Show>
                          <Show when={message.widget} keyed>
                            {(id) => <Widget id={id} />}
                          </Show>
                          <div class="rs-message-foot">
                            <For each={message.likes}>
                              {([sign, who]) => {
                                const id = `${key}-${sign}`;
                                const mine = () => likes().includes(id);
                                const count = who.includes(' и ') ? 2 : 1;
                                return (
                                  <button
                                    type="button"
                                    class="rs-like"
                                    aria-pressed={mine()}
                                    aria-label={`${sign} ${count + (mine() ? 1 : 0)}, реакция на сообщение: ${message.text}`}
                                    onClick={() => toggleLike(id)}
                                    ref={hint(() => ({
                                      title: `${mine() ? 'Вы, ' : ''}${who}`,
                                      note: `Реакция ${sign}`,
                                    }))}
                                  >
                                    <span>{sign}</span>
                                    {count + (mine() ? 1 : 0)}
                                  </button>
                                );
                              }}
                            </For>
                            <Show when={message.answers}>
                              {(list) => (
                                <button
                                  type="button"
                                  class="rs-replies"
                                  aria-expanded={thread() === index()}
                                  onClick={() => openThread(index())}
                                  ref={hint('Открыть ветку обсуждения')}
                                >
                                  <Reply
                                    width="12"
                                    height="12"
                                    aria-hidden="true"
                                  />
                                  Ответов: {list().length}
                                </button>
                              )}
                            </Show>
                          </div>
                        </div>
                      </div>
                    </Fold>
                  );
                }}
              </For>
              <Fold open={sent().includes(current.id)}>
                <div class="rs-message">
                  <Avatar person="anna" />
                  <div>
                    <b>Анна</b> <time>сейчас</time>
                    <p>{current.draft}</p>
                  </div>
                </div>
              </Fold>
            </div>
          )}
        </Show>

        <div class="rs-chat-write">
          <p class="rs-typing" data-on={typing() !== undefined}>
            <i />
            <i />
            <i />
            <span>{typing() ? `${nameOf(typing()!)} печатает` : ''}</span>
          </p>
          <div data-sent={sent().includes(room().id)}>
            <span
              class="rs-text"
              ref={hint({
                title: 'Поле сообщения',
                note: 'Через @ зовут людей и агентов, прикладывают задачи и файлы',
              })}
            >
              {sent().includes(room().id)
                ? `Написать: ${room().title}`
                : room().draft}
            </span>
            <button
              type="button"
              aria-label={`Отправить: ${room().draft}`}
              aria-disabled={sent().includes(room().id)}
              onClick={() => {
                if (sent().includes(room().id)) return;
                take();
                setSent((all) => [...all, room().id]);
              }}
              ref={hint('Отправить сообщение')}
            >
              <Send width="14" height="14" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <Show when={TOOLS.find((item) => item.id === tool())} keyed>
        {(item) => (
          <div class="rs-card rs-thread">
            <p class="rs-head">
              <SiteIcon name={item.icon} size={15} />
              <b>{item.title}</b>
              <small>{room().title}</small>
              <button
                type="button"
                aria-label={`Закрыть: ${item.title}`}
                onClick={(event) => {
                  const panel = event.currentTarget.closest('.rs-chat');
                  take();
                  setTool(undefined);
                  panel
                    ?.querySelector<HTMLElement>('.rs-chat-tools button')
                    ?.focus();
                }}
                ref={hint('Закрыть')}
              >
                <Close width="13" height="13" aria-hidden="true" />
              </button>
            </p>
            <ToolPanel id={item.id} />
          </div>
        )}
      </Show>
      {/* Keyed: another thread opens as another card. */}
      <Show when={opened()} keyed>
        {(message) => (
          <div class="rs-card rs-thread">
            <p class="rs-head">
              <b>Ветка</b>
              <small>{room().title}</small>
              <button
                type="button"
                aria-label="Закрыть ветку"
                onClick={(event) => {
                  const panel = event.currentTarget.closest('.rs-chat');
                  take();
                  setThread(undefined);
                  // The button leaves with its card; the focus goes back.
                  panel?.querySelector<HTMLElement>('.rs-replies')?.focus();
                }}
                ref={hint('Закрыть ветку')}
              >
                <Close width="13" height="13" aria-hidden="true" />
              </button>
            </p>
            <div class="rs-message rs-thread-first">
              <Face who={message.who} />
              <div>
                <b>{nameOf(message.who)}</b> <time>{message.at}</time>
                <p>{message.text}</p>
              </div>
            </div>
            <For each={message.answers}>
              {(answer, index) => (
                <Fold open={room() !== LAUNCH || answers() > index()}>
                  <div
                    class="rs-message"
                    ref={hint({
                      who: answer.who,
                      title: nameOf(answer.who),
                      note: `Ответ в ветке, ${answer.at}`,
                    })}
                  >
                    <Face who={answer.who} />
                    <div>
                      <b>{nameOf(answer.who)}</b> <time>{answer.at}</time>
                      <p>{answer.text}</p>
                    </div>
                  </div>
                </Fold>
              )}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}
