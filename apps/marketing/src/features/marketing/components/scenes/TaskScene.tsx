import Calendar from '@icon/system/regular/calendar-blank.svg';
import Folder from '@icon/system/regular/folder-simple.svg';
import High from '@icon/system/regular/priority-high.svg';
import Low from '@icon/system/regular/priority-low.svg';
import Medium from '@icon/system/regular/priority-medium.svg';
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createTaskLink, TaskPanel } from './ContractPanel';
import { CONTRACT_MAIL } from './contract';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Avatar, PEOPLE, type Person, Tick } from './parts';

type Status = 'doing' | 'todo' | 'done';
const STATUSES: readonly { id: Status; title: string }[] = [
  { id: 'doing', title: 'В работе' },
  { id: 'todo', title: 'К выполнению' },
  { id: 'done', title: 'Готово' },
];
const PRIORITY = { high: High, medium: Medium, low: Low };
const PRIORITY_NAMES = {
  high: 'Высокий',
  medium: 'Средний',
  low: 'Низкий',
};

type Task = {
  id: string;
  title: string;
  priority: keyof typeof PRIORITY;
  who: Person | 'agent';
  due: string;
  note: string;
  parts: readonly string[];
  tag: string;
  link: string;
};
const TASKS: readonly Task[] = [
  {
    ...CONTRACT_MAIL.task,
    priority: 'high',
    note: 'Марк просит изменить срок оплаты и подпись.',
    parts: ['Прочитать правки', 'Уточнить срок оплаты', 'Проверить подпись'],
    tag: 'Договоры',
  },
  {
    id: 'T-42',
    title: 'Собрать отзывы после созвона',
    priority: 'medium',
    who: 'agent',
    due: 'Сегодня',
    note: 'Взять расшифровку и выписать, что просили изменить.',
    parts: ['Прочитать расшифровку', 'Сгруппировать просьбы'],
    tag: 'Запуск',
    link: 'Звонок: запуск, 24 минуты',
  },
  {
    id: 'T-38',
    title: 'Подготовить страницу запуска',
    priority: 'medium',
    who: 'lena',
    due: '14 янв.',
    note: 'Тексты готовы, осталось выбрать снимки.',
    parts: ['Выбрать снимки', 'Проверить на телефоне'],
    tag: 'Запуск',
    link: 'Документ: план запуска',
  },
  {
    id: 'T-44',
    title: 'Обновить цены в таблице',
    priority: 'low',
    who: 'oleg',
    due: '15 янв.',
    note: 'Новые цены действуют с февраля.',
    parts: ['Сверить с договором'],
    tag: 'Финансы',
    link: 'Таблица: бюджет',
  },
  {
    id: 'T-35',
    title: 'Пригласить команду',
    priority: 'low',
    who: 'anna',
    due: 'Вчера',
    note: 'Все четверо уже в Rox.',
    parts: ['Отправить приглашения'],
    tag: 'Запуск',
    link: 'Канал: запуск',
  },
];
/** One task comes from a letter of this morning. */
const made = (id: string) =>
  id === CONTRACT_MAIL.task.id ? CONTRACT_MAIL.task.createdAt : 'вчера в 16:10';
const FIRST: Readonly<Record<string, Status>> = {
  'T-42': 'doing',
  'T-38': 'todo',
  'T-44': 'todo',
  'T-35': 'done',
};

const nameOf = (task: Task) =>
  task.who === 'agent' ? 'Агент' : PEOPLE[task.who].name;

/** Navigation, a grouped list and an open task card side by side. */
export function TaskScene() {
  const scene = createScene({ steps: 7, rest: 2, interval: 1700 });
  const [others, setStatus] = createSignal<Record<string, Status>>({
    ...FIRST,
  });
  const link = createTaskLink();
  const status = (id: string) => {
    if (id === CONTRACT_MAIL.task.id)
      return link.contract.done() ? 'done' : 'doing';
    return others()[id];
  };
  const [picked, setPicked] = createSignal<string>(CONTRACT_MAIL.task.id);
  // Once edited, a visitor's checklist takes precedence over playback.
  const [edits, setEdits] = createSignal<Record<string, readonly string[]>>({});
  const parts = () =>
    edits()[picked()] ??
    (picked() === CONTRACT_MAIL.task.id
      ? TASKS[0]!.parts.slice(0, Math.min(scene.step(), 3))
      : []);
  const task = () => TASKS.find((item) => item.id === picked()) ?? TASKS[0]!;
  const isDone = (id: string) => status(id) === 'done';

  // Playback previews the checklist. Only the visitor changes T-41's status.
  createEffect(
    on(
      scene.step,
      (step) => {
        const [first, second] = [TASKS[0]!, TASKS[1]!];
        setPicked(step < 5 ? first.id : second.id);
        link.dismiss();
      },
      { defer: true }
    )
  );

  let list!: HTMLDivElement;
  const toggleTask = (id: string) => {
    scene.take();
    const inList = list.contains(document.activeElement);
    if (id === CONTRACT_MAIL.task.id) link.contract.toggle();
    else
      setStatus((all) => ({
        ...all,
        [id]:
          all[id] === 'done'
            ? FIRST[id] === 'done'
              ? 'todo'
              : FIRST[id]!
            : 'done',
      }));
    // The row is drawn anew in its new group, so the focus follows it there.
    if (inList)
      list
        .querySelector<HTMLElement>(`[data-task="${id}"] .rs-round`)
        ?.focus({ preventScroll: true });
  };
  const togglePart = (part: string) => {
    scene.take();
    const before = parts();
    const next = before.includes(part)
      ? before.filter((p) => p !== part)
      : [...before, part];
    setEdits({ ...edits(), [picked()]: next });
  };

  return (
    <div
      class="rs-panel rs-tasks"
      ref={scene.ref}
      data-contract-open={!!link.detail()}
    >
      <div class="rs-tasks-side">
        <span
          ref={hint({ title: 'Мои задачи', note: 'Одна задача на сегодня' })}
        >
          <SiteIcon name="task" size={13} />
          Мои задачи
        </span>
        <span
          data-on="true"
          ref={hint({ title: 'Команда', note: 'Пять задач в трёх проектах' })}
        >
          <SiteIcon name="team" size={13} />
          Команда
        </span>
        <small>Проекты</small>
        <span ref={hint({ title: 'Запуск', note: 'Проект, три задачи' })}>
          <i data-tone="blue" />
          Запуск
        </span>
        <span ref={hint({ title: 'Финансы', note: 'Проект, одна задача' })}>
          <i data-tone="orange" />
          Финансы
        </span>
        <span ref={hint({ title: 'Договоры', note: 'Проект, одна задача' })}>
          <i data-tone="violet" />
          Договоры
        </span>
      </div>

      <div class="rs-tasks-list" ref={list}>
        <For each={STATUSES}>
          {(group) => (
            <section>
              <p
                ref={hint(() => ({
                  title: group.title,
                  note: `Задач с этим статусом: ${TASKS.filter((item) => status(item.id) === group.id).length}`,
                }))}
              >
                <span class="rs-status" data-status={group.id} />
                {group.title}
                <small>
                  {TASKS.filter((item) => status(item.id) === group.id).length}
                </small>
              </p>
              <For each={TASKS}>
                {(item) => (
                  <Show when={status(item.id) === group.id}>
                    <div
                      class="rs-task"
                      data-task={item.id}
                      data-open={picked() === item.id}
                    >
                      <button
                        type="button"
                        class="rs-round"
                        role="checkbox"
                        aria-checked={isDone(item.id)}
                        aria-label={`Готово: ${item.title}`}
                        onClick={() => toggleTask(item.id)}
                        ref={hint(() =>
                          isDone(item.id)
                            ? 'Вернуть в работу'
                            : 'Отметить готовой'
                        )}
                      >
                        <Tick on={isDone(item.id)} />
                      </button>
                      <button
                        type="button"
                        class="rs-task-open"
                        aria-pressed={picked() === item.id}
                        onClick={() => {
                          scene.take();
                          setPicked(item.id);
                        }}
                        ref={hint(() => ({
                          icon: 'task',
                          title: item.title,
                          note: `${item.id}, ${group.title.toLowerCase()}`,
                          rows: [
                            ['Исполнитель', nameOf(item)],
                            ['Приоритет', PRIORITY_NAMES[item.priority]],
                            ['Срок', item.due.toLowerCase()],
                            ['Проект', item.tag],
                          ],
                        }))}
                      >
                        <small>{item.id}</small>
                        <span>{item.title}</span>
                        <span
                          class="rs-priority"
                          ref={hint({
                            title: `Приоритет: ${PRIORITY_NAMES[item.priority].toLowerCase()}`,
                          })}
                        >
                          {PRIORITY[item.priority]({
                            width: 13,
                            height: 13,
                            'aria-hidden': 'true',
                          })}
                        </span>
                        <Show
                          when={item.who !== 'agent' && item.who}
                          fallback={<AgentAvatar doing="Исполнитель задачи" />}
                        >
                          {(who) => (
                            <Avatar person={who()} doing="исполнитель задачи" />
                          )}
                        </Show>
                        <time
                          ref={hint({
                            title: `Срок: ${item.due.toLowerCase()}`,
                          })}
                        >
                          {item.due}
                        </time>
                      </button>
                    </div>
                  </Show>
                )}
              </For>
            </section>
          )}
        </For>
      </div>

      {/* Keyed: another task opens as another card. */}
      <Show when={task()} keyed>
        {(current) => (
          <div class="rs-card">
            <div class="rs-card-title">
              <button
                type="button"
                class="rs-square"
                role="checkbox"
                aria-checked={isDone(current.id)}
                aria-label={`Готово: ${current.title}`}
                onClick={() => toggleTask(current.id)}
                ref={hint(() =>
                  isDone(current.id) ? 'Вернуть в работу' : 'Отметить готовой'
                )}
              >
                <Tick on={isDone(current.id)} />
              </button>
              <b
                class="rs-text"
                ref={hint({
                  icon: 'task',
                  title: current.id,
                  note: `Создана ${made(current.id)}`,
                  rows: [['Создала', 'Анна']],
                })}
              >
                {current.title}
              </b>
            </div>
            <p
              ref={hint({
                who: 'anna',
                title: 'Анна',
                note: `Написала описание ${made(current.id)}`,
              })}
            >
              {current.note}
            </p>
            <ul>
              <For each={current.parts}>
                {(part) => (
                  <li>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={parts().includes(part)}
                      onClick={() => togglePart(part)}
                      ref={hint(() => ({
                        title: part,
                        note: parts().includes(part)
                          ? 'Пункт выполнен'
                          : 'Пункт открыт',
                      }))}
                    >
                      <span class="rs-round">
                        <Tick on={parts().includes(part)} />
                      </span>
                      {part}
                    </button>
                  </li>
                )}
              </For>
            </ul>
            <Show
              when={current.id === CONTRACT_MAIL.task.id}
              fallback={
                <span class="rs-object">
                  <SiteIcon name="link" size={13} />
                  {current.link}
                </span>
              }
            >
              <button
                type="button"
                class="rs-object"
                onClick={(event) => link.open(event.currentTarget, true)}
              >
                <SiteIcon name="link" size={13} />
                {current.link}
              </button>
              <p role="status">{link.contract.lastChange()}</p>
            </Show>
            <div class="rs-card-foot">
              <span
                data-tone="yellow"
                ref={hint({
                  title: `Срок: ${current.due.toLowerCase()}`,
                  note: `Приоритет: ${PRIORITY_NAMES[current.priority].toLowerCase()}`,
                })}
              >
                <Calendar width="13" height="13" aria-hidden="true" />
                {current.due}
              </span>
              <span
                ref={hint({ title: current.tag, note: 'Проект этой задачи' })}
              >
                <Folder width="13" height="13" aria-hidden="true" />
                {current.tag}
              </span>
            </div>
          </div>
        )}
      </Show>
      <TaskPanel link={link} back="К задаче" />
    </div>
  );
}
