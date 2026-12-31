import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { SiteIcon } from '../../SiteIcon';
import { createTaskLink, TaskPanel } from '../ContractPanel';
import { CONTRACT_MAIL } from '../contract';
import { hint } from '../hint';
import { Avatar, Fold, PEOPLE, type Person, Tick } from '../parts';
import { Face, Line, Press, Say, Step, Story, Tag, Thing, Typed } from './kit';

const STATES = [
  { tone: 'gray', text: 'К выполнению' },
  { tone: 'orange', text: 'В работе' },
  { tone: 'green', text: 'Готово' },
] as const;

/* ---- Tasks ---- */

/** One press on a letter makes a task that remembers the letter. */
export function FromMailStory() {
  const link = createTaskLink();
  const { task, title, from, time, body } = CONTRACT_MAIL;
  return (
    <Story icon="task" title="Задача из письма" beats={5}>
      {(at, beat) => {
        createEffect(on(beat, link.dismiss, { defer: true }));
        return (
          <>
            <div
              class="rs-two"
              style={{ display: link.detail() ? 'none' : undefined }}
            >
              <div class="rs-card-quiet">
                <p class="rs-side-title">
                  <SiteIcon name="mail" size={14} />
                  <b>{title}</b>
                  <small>
                    {from}, {time}
                  </small>
                </p>
                <p>{body}</p>
                <Press
                  on={at(1)}
                  text={link.contract.linked() ? 'Открыть задачу' : 'В задачу'}
                  onPress={(trigger) => link.open(trigger)}
                />
              </div>
              <div>
                <Fold open={at(2)}>
                  <Line icon="task" title={task.title} note={task.id} lit>
                    <Tag
                      tone={link.contract.done() ? 'green' : 'orange'}
                      text={link.contract.status()}
                    />
                  </Line>
                </Fold>
                <Fold open={at(3)}>
                  <Line who={task.who} title="Исполнитель" note={from} />
                </Fold>
                <Fold open={at(4)}>
                  <Line icon="calendar" title="Срок" note={task.due} />
                </Fold>
                <Fold open={at(5)}>
                  <Line icon="link" title="Источник" note={task.link} />
                </Fold>
              </div>
            </div>
            <TaskPanel link={link} back="К примеру" />
          </>
        );
      }}
    </Story>
  );
}

/** A task given to the agent starts at once and shows its work. */
export function AgentTaskStory() {
  return (
    <Story icon="task" title="T-44 Обновить цены в таблице" beats={6}>
      {(at) => {
        const state = () => STATES[at(6) ? 2 : at(2) ? 1 : 0]!;
        return (
          <div class="rs-two">
            <div>
              <Line icon="task" title="Статус">
                <Tag tone={state().tone} text={state().text} />
              </Line>
              <Line
                who={at(1) ? 'agent' : 'oleg'}
                title="Исполнитель"
                note={at(1) ? 'Агент Rox' : 'Олег'}
                lit={at(1)}
              />
              <Line icon="table" title="Связано" note="Цены на февраль" />
              <Line icon="calendar" title="Срок" note="сегодня" />
            </div>
            <div class="rs-card-quiet">
              <p class="rs-side-title">
                <Face who="agent" doing="Выполняет задачу" />
                <b>Ход работы</b>
              </p>
              <Step on={at(2)} done={at(3)}>
                Открыл таблицу и письмо с новыми ценами
              </Step>
              <Step on={at(3)} done={at(4)}>
                Обновил 12 строк
              </Step>
              <Step on={at(4)} done={at(5)}>
                Сверил итоги с прошлым месяцем
              </Step>
              <Fold open={at(6)}>
                <Thing icon="table" title="Цены на февраль" note="обновлено" />
              </Fold>
            </div>
          </div>
        );
      }}
    </Story>
  );
}

/** A task takes an hour in the calendar. */
export function TaskHourStory() {
  const hours = ['10:00', '11:00', '12:00', '13:00'];
  return (
    <Story icon="calendar" title="Время на работу" note="среда" beats={4}>
      {(at) => (
        <div class="rs-two">
          <div>
            <Line icon="task" title="Согласовать правки" note="Марк" />
            <Line
              icon="task"
              title="Подготовить страницу"
              note="Лена"
              lit={at(1)}
            >
              <Show when={at(2)}>
                <Tag tone="violet" text="12:00" />
              </Show>
            </Line>
            <Line icon="task" title="Обновить цены" note="Олег" />
            <Step on={at(4)} done={at(4)}>
              Коллеги видят, что час занят
            </Step>
          </div>
          <div class="rs-hours">
            <For each={hours}>
              {(hour) => (
                <p>
                  <time>{hour}</time>
                  <Show when={hour === '10:00'}>
                    <span
                      data-tone="blue"
                      data-on
                      ref={hint({
                        icon: 'calendar',
                        title: 'Планёрка',
                        note: '10:00, 4 участника',
                      })}
                    >
                      Планёрка
                    </span>
                  </Show>
                  <Show when={hour === '12:00'}>
                    <span
                      data-tone="violet"
                      data-on={at(2)}
                      ref={hint({
                        icon: 'task',
                        title: 'Подготовить страницу',
                        note: 'Задача занимает час в календаре',
                      })}
                    >
                      Подготовить страницу
                    </span>
                  </Show>
                </p>
              )}
            </For>
          </div>
        </div>
      )}
    </Story>
  );
}

/* ---- Documents ---- */

/** A phrase is selected, discussed and settled. */
export function CommentStory() {
  return (
    <Story icon="doc" title="Договор, версия 3" beats={5}>
      {(at) => (
        <>
          <p class="rs-prose">
            Оплата проходит <mark data-on={at(1)}>в течение пяти дней</mark>{' '}
            после подписания.
          </p>
          <Fold open={at(2)}>
            <Say who="mark" text="Давайте десять, как в прошлый раз" />
          </Fold>
          <Fold open={at(3)}>
            <Say who="anna" text="Согласна, меняю" />
          </Fold>
          <Step on={at(4)} done={at(5)}>
            {at(5) ? 'Обсуждение закрыто' : 'Анна правит текст'}
          </Step>
        </>
      )}
    </Story>
  );
}

/** Every version is kept and can be opened. */
export function VersionsStory() {
  const [mine, setMine] = createSignal<number>();
  const versions: readonly (readonly [string, Person, string])[] = [
    ['Сейчас', 'lena', 'Запуск назначен на четверг, 11:00.'],
    ['Сегодня, 10:12', 'mark', 'Запуск назначен на четверг.'],
    ['Вчера, 18:40', 'anna', 'Запуск назначен на январь.'],
  ];
  return (
    <Story icon="doc" title="История версий" beats={4}>
      {(_, beat) => {
        const open = () => mine() ?? [0, 1, 2, 1, 0][beat()] ?? 0;
        return (
          <>
            <p class="rs-prose">
              <Show when={versions[open()]} keyed>
                {(version) => <Typed on text={version[2]} />}
              </Show>
            </p>
            <div class="rs-versions">
              <For each={versions}>
                {([when, who], index) => (
                  <button
                    type="button"
                    aria-pressed={open() === index()}
                    onClick={() => setMine(index())}
                    ref={hint({
                      who,
                      title: when,
                      note: `Менял текст: ${PEOPLE[who].name}`,
                    })}
                  >
                    <Avatar person={who} doing="менял этот текст" />
                    <b>{when}</b>
                    <small>{PEOPLE[who].name}</small>
                  </button>
                )}
              </For>
            </div>
          </>
        );
      }}
    </Story>
  );
}

/* ---- Notes ---- */

/** Plain signs turn into a heading, a list and a checkbox. */
export function MarkdownStory() {
  return (
    <Story icon="note" title="Новая заметка" beats={5}>
      {(at) => (
        <div class="rs-markdown">
          <h4 data-on={at(2)}>
            <i># </i>Встреча с «Севером»
          </h4>
          <Fold open={at(1)}>
            <p data-on={at(3)}>
              <i>- </i>Внедрение для двадцати человек
            </p>
          </Fold>
          <Fold open={at(3)}>
            <p data-on={at(4)}>
              <i>- </i>Два города, запуск в январе
            </p>
          </Fold>
          <Fold open={at(4)}>
            <p class="rs-todo" data-on={at(5)}>
              <i>[] </i>
              <Tick on={at(5)} />
              Отправить расчёт
            </p>
          </Fold>
        </div>
      )}
    </Story>
  );
}

/** A mention shows how the thing is doing now. */
export function MentionStory() {
  const found = [
    ['task', 'Обновить цены', 'задача'],
    ['doc', 'Цены на февраль', 'документ'],
    ['mail', 'Письмо о ценах', 'почта'],
  ] as const;
  return (
    <Story icon="note" title="Планы на неделю" beats={5}>
      {(at) => (
        <>
          <p class="rs-prose">
            До среды:{' '}
            <Show when={at(3)} fallback={<b class="rs-mention">@цены</b>}>
              <Thing
                icon="task"
                title="Обновить цены"
                rows={[
                  ['Исполнитель', 'Олег'],
                  ['Срок', 'среда'],
                ]}
              />{' '}
              <Tag
                tone={at(5) ? 'green' : 'orange'}
                text={at(5) ? 'Готово' : 'В работе'}
              />
            </Show>
          </p>
          <Fold open={!at(3)}>
            <div class="rs-card-quiet">
              <For each={found}>
                {([icon, title, note], index) => (
                  <Line
                    icon={icon}
                    title={title}
                    note={note}
                    lit={at(1) && index() === 0}
                  />
                )}
              </For>
            </div>
          </Fold>
          <Step on={at(4)} done={at(5)}>
            Статус в заметке меняется вместе с задачей
          </Step>
        </>
      )}
    </Story>
  );
}

/* ---- Databases ---- */

/** The agent fills an empty column. */
export function FillStory() {
  const rows = [
    ['Альфа', 'Казань', 'Мебель'],
    ['Вектор', 'Тверь', 'Доставка'],
    ['Лагуна', 'Сочи', 'Отели'],
    ['Омега', 'Пермь', 'Обучение'],
  ] as const;
  return (
    <Story icon="database" title="Поставщики" beats={6}>
      {(at) => (
        <>
          <Say who="anna" mine text="Заполни отрасль по их письмам" />
          <table class="rs-grid">
            <thead>
              <tr>
                <th>Название</th>
                <th>Город</th>
                <th data-lit={at(1)}>Отрасль</th>
              </tr>
            </thead>
            <tbody>
              <For each={rows}>
                {([name, city, field], index) => (
                  <tr
                    ref={hint({
                      icon: 'database',
                      title: name,
                      note: `${city}, ${field.toLowerCase()}`,
                    })}
                  >
                    <td>{name}</td>
                    <td>{city}</td>
                    <td>
                      <span class="rs-late" data-on={at(index() + 2)}>
                        <Tag tone="green" text={field} />
                      </span>
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <Step on={at(6)} done={at(6)}>
            Агент заполнил 4 строки
          </Step>
        </>
      )}
    </Story>
  );
}

/** A record is joined to people, documents and tasks. */
export function RelationsStory() {
  return (
    <Story icon="database" title="Вектор" note="поставщик" beats={5}>
      {(at) => (
        <div class="rs-relations">
          <Fold open={at(1)}>
            <Line who="oleg" title="Олег" note="отвечает" />
          </Fold>
          <Fold open={at(2)}>
            <Line icon="doc" title="Договор на 2027" note="документ" />
          </Fold>
          <Fold open={at(3)}>
            <Line icon="task" title="Продлить доставку" note="задача">
              <Tag tone="orange" text="В работе" />
            </Line>
          </Fold>
          <Fold open={at(4)}>
            <Line icon="database" title="Заказы" note="связанная таблица">
              <Tag tone="blue" text="12" />
            </Line>
          </Fold>
          <Fold open={at(5)}>
            <Line icon="table" title="Сумма заказов" note="формула">
              <b>486 тыс.</b>
            </Line>
          </Fold>
        </div>
      )}
    </Story>
  );
}

/* ---- CRM ---- */

/** A letter to a new company makes its card. */
export function NewClientStory() {
  return (
    <Story icon="crm" title="Новая компания" note="из переписки" beats={5}>
      {(at) => (
        <>
          <Line icon="mail" title="Письмо в «Берег»" note="Анна, 10:20" />
          <div class="rs-drop" data-on={at(1)} aria-hidden="true">
            <i />
          </div>
          <Fold open={at(2)}>
            <Line icon="crm" title="Берег" note="bereg.example" lit>
              <Tag tone="blue" text="новая" />
            </Line>
          </Fold>
          <Fold open={at(3)}>
            <Line icon="team" title="Контакт" note="Ирина, закупки" />
          </Fold>
          <Fold open={at(4)}>
            <Line who="anna" title="Последнее общение" note="сегодня" />
          </Fold>
          <Step on={at(5)} done={at(5)}>
            Карточка собрана без ручного ввода
          </Step>
        </>
      )}
    </Story>
  );
}

/** A question about clients ends with drafts of letters. */
export function SilentClientsStory() {
  const clients = [
    ['Маяк', '9 дней'],
    ['Линия', '12 дней'],
    ['Омега', '3 недели'],
  ] as const;
  return (
    <Story icon="crm" title="Вопрос агенту" beats={5}>
      {(at) => (
        <>
          <Say who="anna" mine text="Кому мы давно не отвечали?" />
          <For each={clients}>
            {([name, time], index) => (
              <Fold open={at(index() + 1)}>
                <Line icon="crm" title={name} note={`молчим ${time}`}>
                  <Show when={at(5)}>
                    <Tag tone="green" text="письмо готово" />
                  </Show>
                </Line>
              </Fold>
            )}
          </For>
          <Step on={at(4)} done={at(5)}>
            Готовит письма, отправите их вы
          </Step>
        </>
      )}
    </Story>
  );
}

/* ---- Spreadsheets ---- */

/** Selected cells become a chart. */
export function ChartStory() {
  const months = [
    ['Янв', 42],
    ['Фев', 63],
    ['Мар', 91],
    ['Апр', 78],
    ['Май', 100],
  ] as const;
  return (
    <Story icon="table" title="Продажи" note="по месяцам" beats={6}>
      {(at) => (
        <>
          <div class="rs-columns rs-columns-tall">
            <For each={months}>
              {([month, value], index) => (
                <i
                  data-label={month}
                  style={{
                    transform: `scaleY(${at(index() + 1) ? value / 100 : 0.04})`,
                  }}
                  ref={hint({ title: month, note: `${value * 10} тыс.` })}
                />
              )}
            </For>
          </div>
          <p class="rs-axis">
            <For each={months}>{([month]) => <small>{month}</small>}</For>
          </p>
          <Step on={at(6)} done={at(6)}>
            Диаграмма следит за ячейками
          </Step>
        </>
      )}
    </Story>
  );
}

/** A question about selected cells gets a number and leaves them as they are. */
export function AskCellsStory() {
  const cells = ['420', '630', '910', '780'];
  return (
    <Story icon="table" title="Выделено 4 ячейки" beats={5}>
      {(at) => (
        <>
          <div class="rs-cells" data-on={at(1)}>
            <For each={cells}>{(cell) => <span>{cell}</span>}</For>
          </div>
          <Say who="anna" mine text="Сколько в среднем и какой месяц лучший?" />
          <Step on={at(2)} done={at(3)}>
            Посчитал среднее
          </Step>
          <Step on={at(3)} done={at(4)}>
            Сравнил месяцы
          </Step>
          <Fold open={at(4)}>
            <p class="rs-big">
              685 <small>в среднем, лучший месяц март</small>
            </p>
          </Fold>
          <Step on={at(5)} done={at(5)}>
            Ячейки не изменились
          </Step>
        </>
      )}
    </Story>
  );
}

/* ---- Boards ---- */

/** Things on a board show their state of today and lead to each other. */
export function LiveBlockStory() {
  const Way = (props: { on: boolean }) => (
    <svg viewBox="0 0 60 20" aria-hidden="true" data-on={props.on}>
      <path d="M2 10H56M49 4l7 6-7 6" pathLength="1" />
    </svg>
  );
  return (
    <Story icon="canvas" title="План запуска" beats={6} class="rs-dots-paper">
      {(at) => {
        const state = () => STATES[at(3) ? 2 : at(1) ? 1 : 0]!;
        return (
          <div class="rs-blocks">
            <div>
              <Line icon="task" title="Страница запуска" lit={at(1)}>
                <Tag tone={state().tone} text={state().text} />
              </Line>
              <Line who="lena" title="Лена" note="исполнитель" />
              <Fold open={at(2)}>
                <Say who="lena" text="Страница почти готова" />
              </Fold>
            </div>
            <Way on={at(3)} />
            <div>
              <Line icon="mail" title="Письмо клиентам" lit={at(4)}>
                <Tag
                  tone={at(5) ? 'green' : at(4) ? 'orange' : 'gray'}
                  text={at(5) ? 'Готово' : at(4) ? 'В работе' : 'К выполнению'}
                />
              </Line>
              <Line who="agent" title="Агент" note="готовит черновик" />
              <Fold open={at(4)}>
                <Thing icon="doc" title="Черновик письма" note="доска" />
              </Fold>
            </div>
            <Way on={at(5)} />
            <div>
              <Line icon="calendar" title="День запуска" lit={at(6)}>
                <Tag tone={at(6) ? 'blue' : 'gray'} text="14 января" />
              </Line>
              <Line who="mark" title="Марк" note="ведёт созвон" />
              <Fold open={at(6)}>
                <Step on={at(6)} done={at(6)}>
                  Всё готово к запуску
                </Step>
              </Fold>
            </div>
          </div>
        );
      }}
    </Story>
  );
}

/** A thought drawn by hand: a page, the same on a phone, and a remark. */
export function SketchStory() {
  return (
    <Story icon="canvas" title="Набросок" beats={6} class="rs-dots-paper">
      {(at) => (
        <svg
          class="rs-sketch"
          viewBox="0 0 640 250"
          role="img"
          aria-label="Набросок страницы и её вида на телефоне, нарисованный от руки"
        >
          <path
            data-on={at(1)}
            pathLength="1"
            d="M22 24c96-6 206-4 306 0 3 62 3 130-1 200-104 5-206 4-305-1-4-64-4-134 0-199Zm1 32c102-3 204-3 305 1M40 40h2m10 0h2m10 0h2"
          />
          <path
            data-on={at(2)}
            pathLength="1"
            d="M44 82c30-3 72-3 108 0M44 102c26 2 52 2 82-1M44 118c20 2 40 1 64 0M46 146c20-3 42-3 62 0 2 8 2 14 0 22-20 2-42 2-62 0-2-8-2-14 0-22Z"
          />
          <path
            data-on={at(3)}
            data-tone="blue"
            pathLength="1"
            d="M184 80c40-4 86-3 124 1 2 36 1 74-1 118-42 3-82 3-123-1-2-40-2-80 0-118Zm6 104c14-24 26-42 38-56 14 16 22 28 30 38 12-16 20-26 30-36 8 12 12 24 14 36M282 100c8-2 12 4 10 10-4 8-16 4-16-4 0-4 2-6 6-6"
          />
          <path
            data-on={at(4)}
            data-tone="orange"
            pathLength="1"
            d="M346 124c22-14 44-14 64-2m-13-11c6 3 10 7 14 12-7 1-12 3-18 6"
          />
          <path
            data-on={at(5)}
            pathLength="1"
            d="M432 30c26-4 56-4 82 0 6 60 6 126 1 190-28 4-56 4-83 0-5-62-5-128 0-190Zm26 12c10-1 20-1 30 0M446 66c18-2 36-2 54 0 2 20 2 36 0 54-18 2-36 2-54 0-2-18-2-34 0-54Zm0 72c18-2 36-2 56 0M446 154c12 2 24 2 38 0M448 180c16-3 34-3 52 0 2 6 2 12 0 18-18 2-36 2-52 0-2-6-2-12 0-18Z"
          />
          <path
            data-on={at(6)}
            data-tone="green"
            pathLength="1"
            d="M548 104c10 8 16 16 22 26 12-26 28-46 48-62M546 160c24-3 46-3 70 0M548 178c14 2 28 2 46 0"
          />
        </svg>
      )}
    </Story>
  );
}

/* ---- Routines ---- */

/** An instruction in plain words. */
export function WordsStory() {
  return (
    <Story icon="routine" title="Новый сценарий" beats={6} rest={5}>
      {(at, _beat, go) => (
        <div class="rs-two">
          <div class="rs-card-quiet">
            <p class="rs-side-title">
              <b>Что делать</b>
              <small>обычными словами</small>
            </p>
            <p>
              <Typed
                on={at(1)}
                text="Каждый будний день в 9:00 собери мои задачи и встречи и пришли сводку в канал «запуск»."
              />
            </p>
          </div>
          <div>
            <Fold open={at(2)}>
              <Line icon="calendar" title="Когда" note="по будням, 9:00" />
            </Fold>
            <Fold open={at(3)}>
              <Line icon="task" title="Откуда" note="задачи и календарь" />
            </Fold>
            <Fold open={at(4)}>
              <Line icon="chat" title="Куда" note="канал «запуск»" />
            </Fold>
            <Fold open={at(5)}>
              <Line
                who="agent"
                title="Агент Rox"
                note={at(6) ? 'Демо включено' : 'Демо выключено'}
              >
                <Press
                  on={at(6)}
                  text={at(6) ? 'Выключить' : 'Включить'}
                  onPress={() => go(at(6) ? 5 : 6)}
                />
              </Line>
            </Fold>
          </div>
        </div>
      )}
    </Story>
  );
}

/** Every run is kept with its time and result. */
export function RunsStory() {
  const [mine, setMine] = createSignal<number>();
  const runs = [
    ['Сегодня, 9:00', '14 с', ['Собрал 6 задач', 'Отправил сводку']],
    ['Вчера, 9:00', '11 с', ['Собрал 4 задачи', 'Отправил сводку']],
    ['Пятница, 9:00', '19 с', ['Нашёл просроченную', 'Написал Олегу']],
  ] as const;
  return (
    <Story icon="routine" title="Утренняя сводка" note="запуски" beats={5}>
      {(at, beat) => {
        const open = () => mine() ?? [0, 0, 1, 2, 2, 2][beat()] ?? 2;
        return (
          <div class="rs-two">
            <div class="rs-versions">
              <For each={runs}>
                {([when, time], index) => (
                  <button
                    type="button"
                    aria-pressed={open() === index()}
                    onClick={() => setMine(index())}
                    ref={hint({
                      icon: 'routine',
                      title: when,
                      note: `Готово за ${time}`,
                    })}
                  >
                    <Tick on />
                    <b>{when}</b>
                    <small>{time}</small>
                  </button>
                )}
              </For>
            </div>
            <div class="rs-card-quiet">
              <p class="rs-side-title">
                <Face who="agent" doing="Выполнил запуск" />
                <b>{runs[open()]?.[0]}</b>
              </p>
              <For each={runs[open()]?.[2]}>
                {(step) => (
                  <Step on done={at(1)}>
                    {step}
                  </Step>
                )}
              </For>
              <Thing icon="chat" title="Сводка" note="канал «запуск»" />
            </div>
          </div>
        );
      }}
    </Story>
  );
}

/* ---- Forms ---- */

/** An answer decides what comes next. */
export function ConditionStory() {
  const [mine, setMine] = createSignal<boolean>();
  return (
    <Story icon="form" title="Отклик на вакансию" beats={4}>
      {(at) => {
        const yes = () => mine() ?? at(2);
        const isAnswered = () => at(1) || mine() !== undefined;
        return (
          <>
            <p>
              <b>Есть опыт работы от года?</b>
            </p>
            <div class="rs-times">
              <For each={[true, false]}>
                {(value) => (
                  <button
                    type="button"
                    aria-pressed={isAnswered() && yes() === value}
                    onClick={() => setMine(value)}
                    ref={hint(value ? 'Ответить «да»' : 'Ответить «нет»')}
                  >
                    {value ? 'Да' : 'Нет'}
                  </button>
                )}
              </For>
            </div>
            <Fold class="rs-swap" open={isAnswered() && yes()}>
              <Line
                icon="form"
                title="Следующая страница"
                note="о проектах"
                lit
              />
              <Line icon="calendar" title="В конце" note="выбор времени" />
            </Fold>
            <Fold class="rs-swap" open={isAnswered() && !yes()}>
              <Line
                icon="chat"
                title="Ваше сообщение"
                note="«Спасибо, сохраним»"
              />
            </Fold>
            <Step on={at(4)} done={at(4)}>
              Каждый видит только свои вопросы
            </Step>
          </>
        );
      }}
    </Story>
  );
}

/** Whoever passes the conditions picks a time at once. */
export function FormMeetingStory() {
  return (
    <Story icon="form" title="Последний шаг" beats={4}>
      {(at) => (
        <>
          <Step on done={at(1)}>
            Ответы приняты
          </Step>
          <p>
            <b>Когда удобно поговорить?</b>
          </p>
          <div class="rs-choices">
            <For each={['Вт, 11:00', 'Ср, 14:30', 'Чт, 16:00']}>
              {(time, index) => (
                <span
                  data-lit={at(2) && index() === 1}
                  ref={hint(`Записаться: ${time}`)}
                >
                  {time}
                </span>
              )}
            </For>
          </div>
          <Fold open={at(3)}>
            <Thing icon="calendar" title="Павел, 14:30" note="среда" />
          </Fold>
          <Fold open={at(4)}>
            <Line
              icon="database"
              title="Ответы Павла"
              note="строка в базе"
              lit
            />
          </Fold>
        </>
      )}
    </Story>
  );
}
