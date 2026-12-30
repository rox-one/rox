import GmailLogo from '@assets/icons/logo-gmail.svg';
import ArrowLeft from '@icon/system/regular/arrow-left.svg';
import UserPlus from '@icon/system/regular/user-plus.svg';
import { createSignal, For, onMount, Show } from 'solid-js';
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
type Task = { title: string; who: Person; due: string };

type Mail = {
  id: string;
  box: Box;
  from: string;
  title: string;
  text: string;
  /** The first lines, for the hint. */
  body: string;
  time: string;
  /** Date and time as the open letter shows them. */
  at: string;
  unread?: boolean;
  /** Who answers it; only letters of the team's box have somebody. */
  owner?: Owner;
  /** Some letters have a prepared example instead of the usual defaults. */
  task?: Task;
  /** Too old for the list of all mailboxes, seen in its own one. */
  older?: true;
};

const MAILS: readonly Mail[] = [
  {
    id: 'edits',
    box: 'work',
    from: 'Марк',
    title: 'Правки к договору',
    task: {
      title: 'Согласовать правки к договору',
      who: 'mark',
      due: 'Сегодня',
    },
    text: 'отметил два пункта, посмотрите',
    body: 'Посмотрел договор. Поправил срок оплаты в пункте 4 и подпись на последней странице. Остальное подходит, можно отправлять.',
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
    body: 'Здравствуйте! Нас двадцать человек, работаем в двух городах. Подскажите, сколько стоит внедрение и сколько времени оно займёт?',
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
    body: 'Добрый день! Хотим увидеть Rox в работе. Удобно в четверг после обеда, нас будет трое.',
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
    body: 'Ссылка на звонок и повестка внутри. Главное: решить, кто выбирает снимки и когда меняем цены.',
    time: '9:42',
    at: '13 января, 9:42',
  },
  {
    id: 'bill',
    box: 'personal',
    from: 'Лена',
    title: 'Счёт за декабрь',
    task: {
      title: 'Оплатить счёт за декабрь',
      who: 'anna',
      due: 'До пятницы',
    },
    text: 'оплата до пятницы',
    body: 'Отправляю счёт за декабрь. Оплатить нужно до пятницы, реквизиты прежние.',
    time: '9:10',
    at: '13 января, 9:10',
  },
  {
    id: 'invoice',
    box: 'team',
    from: 'Бухгалтерия',
    title: 'Закрывающие документы',
    text: 'просят прислать до пятницы',
    body: 'Просим прислать закрывающие документы за декабрь до пятницы. Список приложен к письму.',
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
    body: 'Собрал фотографии и тексты в одну папку. Лучшие снимки отметил, остальные можно удалить.',
    time: '8:55',
    at: '13 января, 8:55',
  },
  {
    id: 'host',
    box: 'work',
    from: 'Берег',
    title: 'Договор на площадку',
    text: 'подписали со своей стороны',
    body: 'Подписали договор со своей стороны и приложили копию. Оригинал приедет с курьером в среду.',
    time: 'вчера',
    at: '12 января, 18:20',
    older: true,
  },
  {
    id: 'news',
    box: 'work',
    from: 'Марк',
    title: 'Итоги недели',
    text: 'сделали семь задач из девяти',
    body: 'Сделали семь задач из девяти. Две перенесли: снимки ждут Лену, цены ждут решения после созвона.',
    time: 'вчера',
    at: '12 января, 17:05',
    older: true,
  },
  {
    id: 'photo',
    box: 'work',
    from: 'Лена',
    title: 'Снимки для обложки',
    text: 'три варианта, выберите один',
    body: 'Оставила три варианта обложки. Мне больше нравится второй: на нём видно продукт целиком.',
    time: 'вчера',
    at: '12 января, 15:40',
    older: true,
  },
  {
    id: 'trip',
    box: 'personal',
    from: 'Поезда',
    title: 'Билеты на 20 января',
    text: 'отправление в 8:40',
    body: 'Билеты оформлены. Отправление 20 января в 8:40, вагон 5, места 11 и 12.',
    time: 'вчера',
    at: '12 января, 21:10',
    older: true,
  },
  {
    id: 'gym',
    box: 'personal',
    from: 'Спортзал',
    title: 'Расписание на январь',
    text: 'добавили утренние часы',
    body: 'Добавили утренние часы по вторникам и четвергам. Записаться можно ответом на это письмо.',
    time: 'вчера',
    at: '12 января, 19:30',
    older: true,
  },
  {
    id: 'mom',
    box: 'personal',
    from: 'Вера',
    title: 'Фотографии с праздника',
    text: 'собрала всё в один альбом',
    body: 'Собрала все фотографии в один альбом. Посмотри, там есть и наша общая.',
    time: '11 янв.',
    at: '11 января, 20:15',
    older: true,
  },
  {
    id: 'hire',
    box: 'team',
    from: 'Нина',
    title: 'Вопрос по тарифу',
    text: 'хотят перейти с нового месяца',
    body: 'Мы уже пробуем Rox втроём и хотим перейти на платный тариф с нового месяца. Что для этого нужно?',
    time: 'вчера',
    at: '12 января, 16:55',
    owner: 'mark',
    older: true,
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

function MailTask(props: { mail: Mail; onBack: () => void }) {
  const { mail } = props;
  const task: Task = mail.task ?? {
    title: mail.title,
    who: 'anna',
    due: 'Сегодня',
  };
  let back!: HTMLButtonElement;
  onMount(() => {
    hint('Вернуться к письмам · Esc')(back);
    back.focus();
  });

  return (
    <section
      class="rs-mail-task"
      aria-label={`Задача из письма «${mail.title}»`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          props.onBack();
        }
      }}
    >
      <div class="rs-head">
        <button
          type="button"
          class="rs-title"
          ref={back}
          aria-keyshortcuts="Escape"
          onClick={props.onBack}
        >
          <ArrowLeft width="14" height="14" aria-hidden="true" />К письмам
        </button>
        <small>Задача из письма</small>
      </div>
      <h4 class="rs-card-title">
        <SiteIcon name="task" size={17} />
        <span
          ref={hint({
            icon: 'task',
            title: task.title,
            rows: [
              ['Исполнитель', PEOPLE[task.who].name],
              ['Срок', task.due],
            ],
          })}
        >
          {task.title}
        </span>
      </h4>
      <dl>
        <dt>Исполнитель</dt>
        <dd>
          <Avatar person={task.who} doing="отвечает за задачу" />
          {PEOPLE[task.who].name}
        </dd>
        <dt>Срок</dt>
        <dd>
          <SiteIcon name="calendar" size={14} />
          {task.due}
        </dd>
        <dt>Статус</dt>
        <dd>
          <span class="rs-status" data-status="todo" />К выполнению
        </dd>
      </dl>
      <div
        class="rs-mail-source"
        ref={hint({
          icon: 'mail',
          title: mail.title,
          note: `${mail.from}, ${mail.at}`,
          rows: [['Ящик', BOXES[mail.box].title]],
        })}
      >
        <b class="rs-title">
          <SiteIcon name="mail" size={14} />
          {mail.title}
        </b>
        <small>
          {mail.from} · {mail.at}
        </small>
        <p>{mail.body}</p>
      </div>
    </section>
  );
}

/** Own and shared mailboxes in one list; letters of the team have a person. */
export function MailScene() {
  const scene = createScene({ steps: STEPS.length, rest: 1, interval: 2000 });
  const [tasks, setTasks] = createSignal<readonly string[]>([]);
  const [task, setTask] = createSignal<Mail>();
  let trigger: HTMLButtonElement | undefined;
  const closeTask = () => {
    setTask(undefined);
    trigger?.focus();
  };
  const [given, setGiven] = createSignal<Readonly<Record<string, Owner>>>({});
  const [asked, setAsked] = createSignal<string>();
  const now = () => STEPS[scene.step()] ?? STEPS[1]!;
  const filter = () => now().filter;
  const ownerOf = (mail: Mail) =>
    given()[mail.id] ??
    mail.owner ??
    (mail.id === FREE && now().given ? 'lena' : undefined);
  const isPicking = (id: string) =>
    asked() === id || (id === FREE && Boolean(now().picking) && !given()[id]);
  const hold = () => scene.go(scene.step());

  return (
    <div
      class="rs-panel rs-mail"
      ref={scene.ref}
      data-task-open={Boolean(task())}
    >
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
              (filter() === mail.box || (filter() === 'all' && !mail.older)) &&
              (index() > 0 || scene.step() > 0);
            const linked = () => tasks().includes(mail.id);
            const action = () => {
              if (mail.box === 'team') return;
              if (linked()) return 'linked';
              const first = filter() === 'personal' ? 'bill' : 'edits';
              return mail.id === first ? 'primary' : 'secondary';
            };
            const owner = () => ownerOf(mail);
            return (
              <li inert={!open()}>
                <Fold open={open()}>
                  <div
                    class="rs-mail-row"
                    data-unread={mail.unread}
                    data-action={action()}
                    ref={hint(() => ({
                      icon: 'mail',
                      title: mail.title,
                      note: `${mail.from}, ${mail.at}`,
                      text: mail.body,
                      rows: [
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
                          onClick={(event) => {
                            scene.take();
                            setAsked(undefined);
                            trigger = event.currentTarget;
                            if (!linked())
                              setTasks((list) => [...list, mail.id]);
                            setTask(mail);
                          }}
                          ref={hint(() =>
                            linked()
                              ? 'Открыть связанную задачу'
                              : 'Завести задачу из письма'
                          )}
                          aria-label={`${linked() ? 'Открыть задачу' : 'В задачу'}: письмо «${mail.title}»`}
                        >
                          <SiteIcon name="task" size={13} />
                          {linked() ? 'Открыть задачу' : 'В задачу'}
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
      <Show when={task()} keyed>
        {(mail) => <MailTask mail={mail} onBack={closeTask} />}
      </Show>
    </div>
  );
}
