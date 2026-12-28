import Plus from '@icon/system/regular/plus.svg';
import Video from '@icon/system/regular/video-camera.svg';
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { OPEN } from '../../core/availability';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Avatar, PEOPLE, type Person, Pills, Tick } from './parts';

const HOURS = [10, 11, 12, 13, 14, 15] as const;
const FIRST_HOUR = HOURS[0];
const LAST_HOUR = 16;
/** Lengths change by a quarter of an hour, from half an hour to two. */
const QUARTER = 0.25;
const SHORTEST = 0.5;
const LONGEST = 2;

const TAGS = [
  { id: 'launch', title: 'Запуск', tone: 'blue' },
  { id: 'client', title: 'Клиент', tone: 'orange' },
  { id: 'hiring', title: 'Найм', tone: 'violet' },
  { id: 'urgent', title: 'Важно', tone: 'red' },
] as const;
type TagId = (typeof TAGS)[number]['id'];

type Kind = 'team' | 'client' | 'own';
const KINDS: readonly { id: 'all' | Kind; title: string; about: string }[] = [
  { id: 'all', title: 'Весь день', about: 'Все события дня' },
  { id: 'team', title: 'Команда', about: 'Встречи своей команды' },
  { id: 'client', title: 'Клиенты', about: 'Встречи с людьми не из команды' },
  { id: 'own', title: 'Своё время', about: 'Время без встреч' },
];

type Meeting = {
  id: string;
  title: string;
  kind: Kind;
  at: number;
  long: number;
  tone: string;
  people: readonly Person[];
  /** Somebody from outside, invited by a link. */
  guest?: string;
  tags: readonly TagId[];
  agent?: boolean;
};
const DAY: readonly Meeting[] = [
  {
    id: 'hire',
    title: 'Интервью: дизайнер',
    kind: 'team',
    at: 11,
    long: 1,
    tone: 'violet',
    people: ['anna', 'lena'],
    guest: 'Кандидат',
    tags: ['hiring'],
  },
  {
    id: 'north',
    title: 'Показ для «Севера»',
    kind: 'client',
    at: 12,
    long: 1,
    tone: 'orange',
    people: ['anna', 'oleg'],
    guest: 'Ирина, «Север»',
    tags: ['client'],
  },
  {
    id: 'focus',
    title: 'Тексты для запуска',
    kind: 'own',
    at: 13.25,
    long: 0.75,
    tone: 'gray',
    people: ['anna'],
    tags: [],
  },
  {
    id: 'launch',
    title: 'Созвон по запуску',
    kind: 'team',
    at: 15,
    long: 0.75,
    tone: 'blue',
    people: ['anna', 'mark', 'lena'],
    tags: ['launch'],
  },
];
const LAUNCH = DAY[3]!;

const clock = (hour: number) =>
  `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;
const minutes = (long: number) => `${Math.round(long * 60)} мин`;

/** A day of meetings: people, length, tags, the call and an agent on it. */
export function CalendarScene() {
  const scene = createScene({ steps: 6, rest: 5, interval: 1900 });
  const [kind, setKind] = createSignal<'all' | Kind>('all');
  const [picked, setPicked] = createSignal(LAUNCH.id);
  const [long, setLong] = createSignal<Readonly<Record<string, number>>>({
    launch: 1,
  });
  const [tags, setTags] = createSignal<
    Readonly<Record<string, readonly TagId[]>>
  >({ launch: ['launch', 'urgent'] });
  const [agents, setAgents] = createSignal<readonly string[]>(['launch']);
  const [joined, setJoined] = createSignal<string>();
  const [held, setHeld] = createSignal<string>();

  // It walks over the day, then prepares the call; the visitor's hand ends it.
  createEffect(
    on(
      scene.step,
      (step) => {
        setPicked(step === 0 ? 'hire' : step === 1 ? 'north' : 'launch');
        setLong({ launch: step >= 3 ? 1 : 0.75 });
        setTags({ launch: step >= 4 ? ['launch', 'urgent'] : ['launch'] });
        setAgents(step >= 5 ? ['launch'] : []);
      },
      { defer: true }
    )
  );

  const lengthOf = (item: Meeting) => long()[item.id] ?? item.long;
  const tagsOf = (item: Meeting) => tags()[item.id] ?? item.tags;
  const end = (item: Meeting) => item.at + lengthOf(item);
  const meeting = () => DAY.find((item) => item.id === picked()) ?? LAUNCH;
  const hasAgent = (id: string) => agents().includes(id);
  /** A meeting may grow until the next one starts. */
  const roomFor = (item: Meeting) => {
    const next = DAY.find((other) => other.at > item.at)?.at ?? LAST_HOUR;
    return Math.min(LONGEST, next - item.at);
  };
  const resize = (item: Meeting, value: number) => {
    scene.take();
    setPicked(item.id);
    const snapped = Math.round(value / QUARTER) * QUARTER;
    setLong((all) => ({
      ...all,
      [item.id]: Math.max(SHORTEST, Math.min(roomFor(item), snapped)),
    }));
  };
  const toggleTag = (tag: TagId) => {
    scene.take();
    const item = meeting();
    const before = tagsOf(item);
    setTags((all) => ({
      ...all,
      [item.id]: before.includes(tag)
        ? before.filter((id) => id !== tag)
        : [...before, tag],
    }));
  };

  function Grip(props: { item: Meeting }) {
    let from = 0;
    let before = 0;
    let hour = 1;
    return (
      <span
        class="rs-grip"
        role="slider"
        tabIndex={0}
        aria-label={`Длительность: ${props.item.title}`}
        aria-orientation="vertical"
        aria-valuemin={SHORTEST * 60}
        aria-valuemax={roomFor(props.item) * 60}
        aria-valuenow={lengthOf(props.item) * 60}
        aria-valuetext={minutes(lengthOf(props.item))}
        ref={hint('Потяните, чтобы изменить длительность')}
        onKeyDown={(event) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
          if (!step) return;
          event.preventDefault();
          event.stopPropagation();
          resize(props.item, lengthOf(props.item) + step * QUARTER);
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          from = event.clientY;
          before = lengthOf(props.item);
          const row = event.currentTarget
            .closest('.rs-day')
            ?.querySelector(':scope > span');
          hour = row?.getBoundingClientRect().height || 1;
          setHeld(props.item.id);
        }}
        onPointerMove={(event) => {
          if (held() !== props.item.id) return;
          resize(props.item, before + (event.clientY - from) / hour);
        }}
        onPointerUp={() => setHeld(undefined)}
        onPointerCancel={() => setHeld(undefined)}
      />
    );
  }

  return (
    <div class="rs-panel rs-calendar" ref={scene.ref}>
      <p class="rs-head">
        <span
          class="rs-title rs-text"
          ref={hint({
            icon: 'calendar',
            title: 'Среда, 13 января',
            note: 'Три встречи и время для работы',
          })}
        >
          <SiteIcon name="calendar" size={14} />
          Сегодня, 13 января
        </span>
      </p>
      <Pills
        label="Какие события показать"
        options={KINDS}
        value={kind()}
        onPick={(id) => {
          scene.take();
          setKind(id);
          const first = DAY.find((item) => item.kind === id);
          if (first) setPicked(first.id);
        }}
      />
      <div class="rs-day">
        <For each={HOURS}>{(hour) => <span>{hour}:00</span>}</For>
        <div>
          <For each={DAY}>
            {(item) => (
              <div
                class="rs-meeting"
                data-tone={item.tone}
                data-open={picked() === item.id}
                data-held={held() === item.id}
                data-dim={kind() !== 'all' && kind() !== item.kind}
                style={{
                  top: `calc(${item.at - FIRST_HOUR} * var(--rs-hour))`,
                  height: `calc(${lengthOf(item)} * var(--rs-hour) - 2px)`,
                }}
                // The details follow the pointer, so they can then be used.
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'mouse' || event.buttons) return;
                  setPicked(item.id);
                }}
              >
                <button
                  type="button"
                  aria-pressed={picked() === item.id}
                  onClick={() => {
                    scene.take();
                    setPicked(item.id);
                  }}
                  ref={hint(() => ({
                    icon: 'calendar',
                    title: item.title,
                    note: `${clock(item.at)}–${clock(end(item))}, ${minutes(lengthOf(item))}`,
                    rows: [
                      [
                        'Приглашены',
                        [
                          ...item.people.map((who) => PEOPLE[who].name),
                          ...(item.guest ? [item.guest] : []),
                        ].join(', '),
                      ],
                      [
                        'Метки',
                        TAGS.filter((tag) => tagsOf(item).includes(tag.id))
                          .map((tag) => tag.title)
                          .join(', ') || 'нет',
                      ],
                      ['Агент', hasAgent(item.id) ? 'придёт' : 'не приглашён'],
                    ],
                  }))}
                >
                  <b>{item.title}</b>
                  <Show when={hasAgent(item.id)}>
                    <span class="rs-meeting-agent">
                      <SiteIcon name="agent" size={11} />
                    </span>
                  </Show>
                  <span class="rs-meeting-faces" aria-hidden="true">
                    <For each={item.people}>
                      {(who) => (
                        <span class="rs-avatar" data-tone={PEOPLE[who].tone}>
                          {PEOPLE[who].name[0]}
                        </span>
                      )}
                    </For>
                  </span>
                </button>
                <Grip item={item} />
              </div>
            )}
          </For>
          <i
            class="rs-now"
            ref={hint('Сейчас 10:45')}
            style={{ top: 'calc(0.75 * var(--rs-hour))' }}
          />
        </div>
      </div>

      {/* Keyed: another meeting opens as another card. */}
      <Show when={meeting()} keyed>
        {(item) => (
          <div class="rs-card rs-meeting-card">
            <p>
              <b>{item.title}</b>
              <time>
                {clock(item.at)}–{clock(end(item))}
              </time>
            </p>
            <div class="rs-meeting-people">
              <For each={item.people}>
                {(who, index) => (
                  <Avatar
                    person={who}
                    doing={index() === 0 ? 'собирает встречу' : 'придёт'}
                  />
                )}
              </For>
              <Show when={item.guest}>
                {(guest) => (
                  <span
                    class="rs-avatar"
                    data-tone="gray"
                    ref={hint({
                      title: guest(),
                      note: 'Гость, зайдёт по ссылке без аккаунта',
                    })}
                  >
                    {guest()[0]}
                  </span>
                )}
              </Show>
              <Show when={hasAgent(item.id)}>
                <AgentAvatar
                  doing={
                    OPEN.callNotes
                      ? 'Придёт на встречу и запишет договорённости'
                      : 'Придёт на встречу'
                  }
                />
              </Show>
              <small>
                {item.people.length +
                  (item.guest ? 1 : 0) +
                  (hasAgent(item.id) ? 1 : 0)}{' '}
                на встрече
              </small>
            </div>
            <fieldset class="rs-tags">
              <legend class="rx-sr-only">Метки встречи</legend>
              <For each={TAGS}>
                {(tag) => {
                  const on = () => tagsOf(item).includes(tag.id);
                  return (
                    <button
                      type="button"
                      class="rs-tag"
                      data-tone={tag.tone}
                      aria-pressed={on()}
                      onClick={() => toggleTag(tag.id)}
                      ref={hint(() =>
                        on()
                          ? `Снять метку «${tag.title}»`
                          : `Поставить метку «${tag.title}»`
                      )}
                    >
                      <Show when={!on()}>
                        <Plus width="9" height="9" aria-hidden="true" />
                      </Show>
                      {tag.title}
                    </button>
                  );
                }}
              </For>
            </fieldset>
            <Show when={item.kind !== 'own'}>
              <div class="rs-meeting-do">
                <button
                  type="button"
                  aria-pressed={hasAgent(item.id)}
                  onClick={() => {
                    scene.take();
                    setAgents((all) =>
                      all.includes(item.id)
                        ? all.filter((id) => id !== item.id)
                        : [...all, item.id]
                    );
                  }}
                  ref={hint(() =>
                    hasAgent(item.id)
                      ? OPEN.callNotes
                        ? 'Агент придёт на звонок и пришлёт итоги'
                        : 'Агент придёт на звонок'
                      : 'Позвать агента на этот звонок'
                  )}
                >
                  <Show
                    when={hasAgent(item.id)}
                    fallback={<SiteIcon name="agent" size={13} />}
                  >
                    <Tick on={true} />
                  </Show>
                  {hasAgent(item.id) ? 'Агент придёт' : 'Позвать агента'}
                </button>

                <button
                  type="button"
                  class="rs-join"
                  aria-pressed={joined() === item.id}
                  onClick={() => {
                    scene.take();
                    setJoined((now) => (now === item.id ? undefined : item.id));
                  }}
                  ref={hint(() =>
                    joined() === item.id
                      ? 'Вы на звонке. Нажмите, чтобы выйти'
                      : 'Зайти на звонок этой встречи'
                  )}
                >
                  <Video width="13" height="13" aria-hidden="true" />
                  {joined() === item.id ? 'Вы на звонке' : 'Зайти на звонок'}
                </button>
              </div>
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}
