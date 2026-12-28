import UserPlus from '@icon/system/regular/user-plus.svg';
import GmailLogo from '@assets/icons/logo-gmail.svg';
import { createSignal, For, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import {
  AgentAvatar,
  AgentMark,
  Avatar,
  Fold,
  PEOPLE,
  type Person,
  Pills,
} from './parts';

/** Two mailboxes of one's own and one that the whole team answers from. */
type Box = 'work' | 'personal' | 'team';
type Owner = Person | 'agent';

const MAILS: readonly {
  id: string;
  box: Box;
  from: string;
  title: string;
  text: string;
  time: string;
  /** Date and time as the open letter shows them. */
  at: string;
  unread?: boolean;
  /** Who answers it; only letters of the team's box have somebody. */
  owner?: Owner;
}[] = [
  {
    id: 'edits',
    box: 'work',
    from: 'Марк',
    title: 'Правки к договору',
    text: 'отметил два пункта, посмотрите',
    time: '9:58',
    at: '13 января, 9:58',
    unread: true,
  },
  {
    id: 'price',
    box: 'team',
    from: 'Север',
    title: 'Сколько стоит внедрение?',
    text: 'нужен расчёт на двадцать человек',
    time: '9:51',
    at: '13 января, 9:51',
    unread: true,
    owner: 'oleg',
  },
  {
    id: 'demo',
    box: 'team',
    from: 'Павел',
    title: 'Заявка на показ',
    text: 'удобно в четверг после обеда',
    time: '9:47',
    at: '13 января, 9:47',
    unread: true,
  },
  {
    id: 'call',
    box: 'work',
    from: 'Анна',
    title: 'Созвон в 15:00',
    text: 'прислала ссылку и повестку',
    time: '9:42',
    at: '13 января, 9:42',
  },
  {
    id: 'bill',
    box: 'personal',
    from: 'Лена',
    title: 'Счёт за декабрь',
    text: 'оплата до пятницы',
    time: '9:10',
    at: '13 января, 9:10',
  },
  {
    id: 'invoice',
    box: 'team',
    from: 'Бухгалтерия',
    title: 'Закрывающие документы',
    text: 'просят прислать до пятницы',
    time: '9:04',
    at: '13 января, 9:04',
    owner: 'agent',
  },
  {
    id: 'files',
    box: 'personal',
    from: 'Олег',
    title: 'Материалы для сайта',
    text: 'фотографии и тексты в папке',
    time: '8:55',
    at: '13 января, 8:55',
  },
];

const BOXES: Record<Box, { title: string; address: string }> = {
  work: { title: 'Рабочий ящик', address: 'anna@rox.one' },
  personal: { title: 'Личный ящик', address: 'Gmail' },
  team: { title: 'Командный ящик', address: 'team@rox.one' },
};

type Filter = 'all' | Box;
const FILTERS: readonly { id: Filter; title: string; about: string }[] = [
  { id: 'all', title: 'Все ящики', about: 'Письма всех ящиков в одном списке' },
  { id: 'work', title: 'Рабочий', about: 'Ваш адрес anna@rox.one' },
  { id: 'personal', title: 'Личный', about: 'Ваш ящик Gmail' },
  {
    id: 'team',
    title: 'Командный',
    about: 'Общий ящик, его видят все участники',
  },
];
/** Before the new letter, with it, one box after another, and in the team's
    box a letter that gets its person. */
const STEPS: readonly { filter: Filter; picking?: true; given?: true }[] = [
  { filter: 'all' },
  { filter: 'all' },
  { filter: 'work' },
  { filter: 'personal' },
  { filter: 'team' },
  { filter: 'team', picking: true },
  { filter: 'team', given: true },
];
const FREE = 'demo';
const TEAM: readonly Owner[] = ['anna', 'mark', 'lena', 'oleg', 'agent'];
const nameOf = (owner: Owner) =>
  owner === 'agent' ? 'Агент' : PEOPLE[owner].name;

/** Own and shared mailboxes in one list; letters of the team have a person. */
export function MailScene() {
  const scene = createScene({ steps: STEPS.length, rest: 1, interval: 2000 });
  const [tasks, setTasks] = createSignal<readonly string[]>([]);
  const [given, setGiven] = createSignal<Readonly<Record<string, Owner>>>({});
  const [asked, setAsked] = createSignal<string>();
  const now = () => STEPS[scene.step()] ?? STEPS[1]!;
  const filter = () => now().filter;
  const ownerOf = (mail: (typeof MAILS)[number]) =>
    given()[mail.id] ??
    mail.owner ??
    (mail.id === FREE && now().given ? 'lena' : undefined);
  const isPicking = (id: string) =>
    asked() === id || (id === FREE && Boolean(now().picking) && !given()[id]);
  const hold = () => scene.go(scene.step());

  return (
    <div class="rs-panel rs-mail" ref={scene.ref}>
      <Pills
        label="Почтовый ящик"
        options={FILTERS}
        value={filter()}
        onPick={(id) => {
          setAsked(undefined);
          scene.go(
            Math.max(
              1,
              STEPS.findIndex((step) => step.filter === id)
            )
          );
        }}
      />
      <Fold open={filter() !== 'all' && filter() !== 'personal'}>
        <p class="rs-mail-box">
          <span
            class="rs-text"
            ref={hint(() =>
              filter() === 'team'
                ? {
                    icon: 'team',
                    title: 'team@rox.one',
                    note: 'Общий ящик пространства. Читают и отвечают все участники',
                  }
                : {
                    icon: 'mail',
                    title: 'anna@rox.one',
                    note: 'Личный адрес с вашим именем',
                  }
            )}
          >
            {filter() === 'team' ? 'team@rox.one' : 'anna@rox.one'}
          </span>
          <Show when={filter() === 'team'}>
            <span class="rs-stack">
              <For each={['anna', 'mark', 'lena', 'oleg'] as const}>
                {(person) => (
                  <Avatar person={person} doing="видит командный ящик" />
                )}
              </For>
              <AgentAvatar doing="Разбирает командный ящик" />
            </span>
          </Show>
        </p>
      </Fold>
      <ul>
        <For each={MAILS}>
          {(mail, index) => {
            const open = () =>
              (filter() === 'all' || filter() === mail.box) &&
              (index() > 0 || scene.step() > 0);
            const done = () => tasks().includes(mail.id);
            const owner = () => ownerOf(mail);
            return (
              <li>
                <Fold open={open()}>
                  <div
                    class="rs-mail-row"
                    data-unread={mail.unread}
                    ref={hint(() => ({
                      icon: 'mail',
                      title: mail.title,
                      note: mail.text,
                      rows: [
                        ['От', mail.from],
                        ['Получено', mail.at],
                        ['Ящик', BOXES[mail.box].title],
                        ...(mail.box === 'team'
                          ? [
                              [
                                'Отвечает',
                                owner() ? nameOf(owner()!) : 'пока никто',
                              ] as const,
                            ]
                          : []),
                      ],
                    }))}
                  >
                    <span
                      class="rs-box"
                      data-box={mail.box}
                      ref={hint(
                        `${BOXES[mail.box].title}, ${BOXES[mail.box].address}`
                      )}
                    >
                      <Show
                        when={mail.box === 'personal'}
                        fallback={
                          <SiteIcon
                            name={mail.box === 'team' ? 'team' : 'mail'}
                            size={12}
                          />
                        }
                      >
                        <GmailLogo width="12" height="12" aria-hidden="true" />
                      </Show>
                    </span>
                    <span class="rs-mail-text">
                      <b>{mail.from}</b> {mail.title} <span>{mail.text}</span>
                    </span>
                    <time>{mail.time}</time>
                    <Show
                      when={mail.box === 'team'}
                      fallback={
                        <button
                          type="button"
                          class="rs-mini"
                          data-done={done()}
                          onClick={() => {
                            hold();
                            setTasks((list) =>
                              list.includes(mail.id)
                                ? list.filter((id) => id !== mail.id)
                                : [...list, mail.id]
                            );
                          }}
                          aria-pressed={done()}
                          ref={hint(() =>
                            done()
                              ? 'Задача связана с письмом'
                              : 'Завести задачу из письма'
                          )}
                          aria-label={`${done() ? 'Задача создана' : 'В задачу'}: письмо «${mail.title}»`}
                        >
                          <SiteIcon name="task" size={13} />
                          {done() ? 'Задача создана' : 'В задачу'}
                        </button>
                      }
                    >
                      <button
                        type="button"
                        class="rs-owner"
                        data-free={!owner()}
                        aria-expanded={isPicking(mail.id)}
                        aria-label={`${owner() ? `Отвечает ${nameOf(owner()!)}` : 'Назначить'}: письмо «${mail.title}»`}
                        onClick={() => {
                          const close = isPicking(mail.id);
                          // The scene itself opens this list in one step.
                          if (now().picking)
                            scene.go(
                              STEPS.findIndex((step) => step.filter === 'team')
                            );
                          else hold();
                          setAsked(close ? undefined : mail.id);
                        }}
                        ref={hint(() =>
                          owner()
                            ? `Отвечает ${nameOf(owner()!)}. Нажмите, чтобы передать другому`
                            : 'Назначить, кто ответит'
                        )}
                      >
                        <Show
                          when={owner()}
                          keyed
                          fallback={
                            <>
                              <UserPlus
                                width="13"
                                height="13"
                                aria-hidden="true"
                              />
                              Назначить
                            </>
                          }
                        >
                          {(who) => (
                            <>
                              <Show
                                when={who !== 'agent' && who}
                                fallback={
                                  <span class="rs-avatar rs-avatar-agent">
                                    <AgentMark />
                                  </span>
                                }
                              >
                                {(person) => (
                                  <span
                                    class="rs-avatar"
                                    data-tone={PEOPLE[person()].tone}
                                  >
                                    {PEOPLE[person()].name[0]}
                                  </span>
                                )}
                              </Show>
                              {nameOf(who)}
                            </>
                          )}
                        </Show>
                      </button>
                    </Show>
                  </div>
                  <Show when={mail.box === 'team'}>
                    <Fold open={open() && isPicking(mail.id)}>
                      <fieldset class="rs-pick">
                        <legend class="rx-sr-only">
                          Кто ответит на письмо «{mail.title}»
                        </legend>
                        <For each={TEAM}>
                          {(who) => (
                            <button
                              type="button"
                              aria-pressed={owner() === who}
                              onClick={() => {
                                hold();
                                setGiven((all) => ({ ...all, [mail.id]: who }));
                                setAsked(undefined);
                              }}
                              ref={hint(`Передать письмо: ${nameOf(who)}`)}
                            >
                              {nameOf(who)}
                            </button>
                          )}
                        </For>
                      </fieldset>
                    </Fold>
                  </Show>
                </Fold>
              </li>
            );
          }}
        </For>
      </ul>
      <p class="rs-note">
        <SiteIcon name="mail" size={13} />
        Свой адрес <b>имя@rox.one</b> и ящики Gmail. Outlook, Яндекс и Proton
        <span class="rx-soon">Скоро</span>
      </p>
    </div>
  );
}
