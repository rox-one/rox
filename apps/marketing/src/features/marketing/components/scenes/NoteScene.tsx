import Caret from '@icon/system/regular/caret-right.svg';
import { createSignal, For, type JSX } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { type Hint, hint } from './hint';
import { Fold, Pills } from './parts';

const VIEWS = [
  { id: 'outline', title: 'Структура', about: 'Пункты с вложенностью' },
  { id: 'table', title: 'Таблица', about: 'Те же пункты строками таблицы' },
  {
    id: 'graph',
    title: 'Граф связей',
    about: 'Какие записи ссылаются друг на друга',
  },
] as const;
type View = (typeof VIEWS)[number]['id'];

const ROWS: readonly { what: string; who: string; when: string }[] = [
  { what: 'Сроки в договоре', who: 'Марк', when: 'сегодня' },
  { what: 'Цены на февраль', who: 'Олег', when: 'пятница' },
  { what: 'Снимки для сайта', who: 'Лена', when: 'четверг' },
];

const NODES: readonly {
  id: string;
  title: string;
  x: number;
  y: number;
  tone: string;
}[] = [
  { id: 'launch', title: 'Запуск', x: 50, y: 46, tone: 'blue' },
  { id: 'meeting', title: 'Встреча', x: 24, y: 24, tone: 'orange' },
  { id: 'contract', title: 'Договор', x: 80, y: 26, tone: 'violet' },
  { id: 'prices', title: 'Цены', x: 78, y: 74, tone: 'green' },
  { id: 'ideas', title: 'Идеи', x: 30, y: 78, tone: 'yellow' },
  { id: 'mark', title: 'Марк', x: 54, y: 12, tone: 'red' },
];
const EDGES: readonly (readonly [string, string])[] = [
  ['launch', 'meeting'],
  ['launch', 'contract'],
  ['launch', 'prices'],
  ['launch', 'ideas'],
  ['meeting', 'mark'],
  ['contract', 'mark'],
];
const node = (id: string) => NODES.find((item) => item.id === id)!;

const WRITTEN: Hint = {
  who: 'anna',
  title: 'Анна',
  note: 'Записала сегодня в 15:20',
};

function QuestionTable() {
  return (
    <table class="rs-table">
      <thead>
        <tr>
          <th>Вопрос</th>
          <th>Кто</th>
          <th>Срок</th>
        </tr>
      </thead>
      <tbody>
        <For each={ROWS}>
          {(row) => (
            <tr>
              <td
                ref={hint({
                  title: row.what,
                  note: 'Создан сегодня на встрече',
                })}
              >
                {row.what}
              </td>
              <td ref={hint({ title: row.who, note: 'Отвечает за вопрос' })}>
                {row.who}
              </td>
              <td
                ref={hint({
                  title: `Срок: ${row.when}`,
                  note: 'Вопрос открыт',
                })}
              >
                {row.when}
              </td>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  );
}

function Node(props: {
  title: JSX.Element;
  open: boolean;
  onToggle: () => void;
  name: string;
  children: JSX.Element;
}) {
  return (
    <li>
      <button
        type="button"
        class="rs-node"
        aria-expanded={props.open}
        aria-label={props.name}
        onClick={props.onToggle}
        ref={hint(() => ({
          title: props.name,
          note: props.open
            ? 'Нажмите, чтобы свернуть'
            : 'Нажмите, чтобы раскрыть',
          rows: [
            ['Вложено', 'два пункта'],
            ['Изменено', 'сегодня в 15:20'],
          ],
        }))}
      >
        <Caret width="11" height="11" aria-hidden="true" />
        <span class="rs-dot" />
        {props.title}
      </button>
      <Fold open={props.open}>
        <ul>{props.children}</ul>
      </Fold>
    </li>
  );
}

/** Notes as an outline with a table inside, a table of notes, and a graph. */
export function NoteScene() {
  const scene = createScene({ steps: VIEWS.length, rest: 0, interval: 4600 });
  const view = (): View => VIEWS[scene.step()]?.id ?? 'outline';
  const [meeting, setMeeting] = createSignal(true);
  const [ideas, setIdeas] = createSignal(false);
  const [near, setNear] = createSignal<string>();
  const linked = (edge: readonly [string, string]) =>
    near() !== undefined && edge.includes(near()!);
  return (
    <div class="rs-panel rs-notes" ref={scene.ref}>
      <div class="rs-head">
        <SiteIcon name="note" size={14} />
        Запуск
        <Pills
          label="Вид заметки"
          options={VIEWS}
          value={view()}
          onPick={(id) => scene.go(VIEWS.findIndex((item) => item.id === id))}
        />
      </div>
      <div class="rs-views">
        <ul class="rs-outline" data-shown={view() === 'outline'}>
          <Node
            name="Встреча с командой"
            title={
              <>
                Встреча с командой
                <span class="rs-tag" data-tone="orange">
                  #встреча
                </span>
              </>
            }
            open={meeting()}
            onToggle={() => setMeeting(!meeting())}
          >
            <li>
              <span class="rs-node" ref={hint(WRITTEN)}>
                <span class="rs-dot" />
                Запуск переносим на 14 января
              </span>
            </li>
            <li>
              <span class="rs-node" ref={hint(WRITTEN)}>
                <span class="rs-dot" />
                Что решить до запуска
              </span>
              <QuestionTable />
            </li>
          </Node>
          <Node
            name="Идеи"
            title={
              <>
                Идеи
                <span class="rs-tag" data-tone="yellow">
                  #идея
                </span>
              </>
            }
            open={ideas()}
            onToggle={() => setIdeas(!ideas())}
          >
            <li>
              <span class="rs-node" ref={hint(WRITTEN)}>
                <span class="rs-dot" />
                Показать запуск на примере команды
              </span>
            </li>
            <li>
              <span class="rs-node" ref={hint(WRITTEN)}>
                <span class="rs-dot" />
                Собрать вопросы в одну страницу
              </span>
            </li>
          </Node>
          <li>
            <span class="rs-node">
              <span class="rs-dot" />
              <span
                class="rs-link"
                ref={hint({
                  icon: 'doc',
                  title: 'Договор, версия 3',
                  note: 'Документ, изменил агент сегодня',
                })}
              >
                Договор, версия 3
              </span>
            </span>
          </li>
        </ul>

        <div class="rs-notes-table" data-shown={view() === 'table'}>
          <QuestionTable />
          <p class="rs-note">Те же пункты, собранные в таблицу</p>
        </div>

        <div class="rs-graph" data-shown={view() === 'graph'}>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <For each={EDGES}>
              {(edge) => (
                <line
                  x1={node(edge[0]).x}
                  y1={node(edge[0]).y}
                  x2={node(edge[1]).x}
                  y2={node(edge[1]).y}
                  data-near={linked(edge)}
                />
              )}
            </For>
          </svg>
          <For each={NODES}>
            {(item) => (
              <span
                class="rs-graph-node"
                data-tone={item.tone}
                data-near={
                  near() === item.id ||
                  EDGES.some((edge) => linked(edge) && edge.includes(item.id))
                }
                style={{ left: `${item.x}%`, top: `${item.y}%` }}
                ref={hint({
                  title: item.title,
                  note: `Связей: ${EDGES.filter((edge) => edge.includes(item.id)).length}`,
                  rows: [
                    [
                      'Рядом',
                      EDGES.filter((edge) => edge.includes(item.id))
                        .map(
                          (edge) =>
                            node(edge[0] === item.id ? edge[1] : edge[0]).title
                        )
                        .join(', '),
                    ],
                  ],
                })}
                onFocusIn={() => setNear(item.id)}
                onFocusOut={() => setNear(undefined)}
                onPointerEnter={() => setNear(item.id)}
                onPointerLeave={() => setNear(undefined)}
              >
                <i />
                {item.title}
              </span>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
