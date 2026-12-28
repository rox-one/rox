import Calendar from '@icon/system/regular/calendar-blank.svg';
import Folder from '@icon/system/regular/folder-simple.svg';
import High from '@icon/system/regular/priority-high.svg';
import Low from '@icon/system/regular/priority-low.svg';
import Medium from '@icon/system/regular/priority-medium.svg';
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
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
    id: 'T-41',
    title: 'Согласовать правки к договору',
    priority: 'high',
    who: 'mark',
    due: 'Сегодня',
    note: 'Марк отметил два пункта. Нужны сроки и порядок оплаты.',
    parts: ['Прочитать правки', 'Ответить по срокам', 'Отправить версию 3'],
    tag: 'Договоры',
    link: 'Письмо: правки к договору',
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
  id === 'T-41' ? 'сегодня в 10:02' : 'вчера в 16:10';
const FIRST: Readonly<Record<string, Status>> = {
  'T-41': 'doing',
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
  const [status, setStatus] = createSignal<Record<string, Status>>({
    ...FIRST,
  });
  const [picked, setPicked] = createSignal('T-41');
  const [parts, setParts] = createSignal<readonly string[]>([
    'Прочитать правки',
    'Ответить по срокам',
  ]);
  const task = () => TASKS.find((item) => item.id === picked()) ?? TASKS[0]!;
  const isDone = (id: string) => status()[id] === 'done';

  // The scene ticks off one task by itself until the visitor takes over.
  createEffect(
    on(
      scene.step,
      (step) => {
        const [first, second] = [TASKS[0]!, TASKS[1]!];
        setPicked(step < 5 ? first.id : second.id);
        setParts([...first.parts.slice(0, Math.min(step, 3))]);
        setStatus({ ...FIRST, [first.id]: step >= 4 ? 'done' : 'doing' });
      },
      { defer: true }
    )
  );

  let list!: HTMLDivElement;
  const toggleTask = (id: string) => {
    scene.take();
    const inList = list.contains(document.activeElement);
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
    setParts((all) =>
      all.includes(part) ? all.filter((p) => p !== part) : [...all, part]
    );
  };

  return (
    <div class="rs-panel rs-tasks" ref={scene.ref}>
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
                  note: `Задач с этим статусом: ${TASKS.filter((item) => status()[item.id] === group.id).length}`,
                }))}
              >
                <span class="rs-status" data-status={group.id} />
                {group.title}
                <small>
                  {
                    TASKS.filter((item) => status()[item.id] === group.id)
                      .length
                  }
                </small>
              </p>
              <For each={TASKS}>
                {(item) => (
                  <Show when={status()[item.id] === group.id}>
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
                  rows: [
                    ['Создала', 'Анна'],
                    ['Изменена', 'сегодня в 10:15'],
                  ],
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
            <span
              class="rs-object"
              ref={hint({
                icon: 'link',
                title: current.link,
                note: 'Связано с этой задачей',
              })}
            >
              <SiteIcon name="link" size={13} />
              {current.link}
            </span>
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
    </div>
  );
}
