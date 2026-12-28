import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { Avatar, type Person, Pills } from './parts';

const VIEWS = [
  { id: 'table', title: 'Таблица' },
  { id: 'board', title: 'Доска' },
  { id: 'time', title: 'Хронология' },
] as const;
type View = (typeof VIEWS)[number]['id'];
const STAGES = ['Идея', 'В работе', 'Готово'] as const;

const RECORDS: readonly {
  title: string;
  stage: 0 | 1 | 2;
  who: Person;
  /** Start and length on the timeline, in percent. */
  span: readonly [number, number];
  /** Place inside its column on the board. */
  place: number;
  tone: string;
}[] = [
  {
    title: 'Страница',
    stage: 1,
    who: 'lena',
    span: [8, 42],
    place: 0,
    tone: 'blue',
  },
  {
    title: 'Договор',
    stage: 1,
    who: 'mark',
    span: [0, 34],
    place: 1,
    tone: 'violet',
  },
  {
    title: 'Рассылка',
    stage: 0,
    who: 'anna',
    span: [46, 34],
    place: 0,
    tone: 'orange',
  },
  {
    title: 'Цены',
    stage: 2,
    who: 'oleg',
    span: [22, 32],
    place: 0,
    tone: 'green',
  },
  {
    title: 'Обзор',
    stage: 0,
    who: 'anna',
    span: [62, 38],
    place: 1,
    tone: 'yellow',
  },
];
const ROW = 38;

function spot(record: (typeof RECORDS)[number], index: number, view: View) {
  if (view === 'board')
    return {
      left: `calc(${(record.stage * 100) / 3}% + 4px)`,
      width: 'calc(33.333% - 8px)',
      top: `${record.place * 50}px`,
      height: '42px',
    };
  const [start, length] = view === 'time' ? record.span : [0, 100];
  return {
    left: `${start}%`,
    width: `${length}%`,
    top: `${index * ROW}px`,
    height: view === 'time' ? '28px' : `${ROW}px`,
  };
}

/** The same five records glide from a table to a board and a timeline. */
export function DatabaseScene() {
  const scene = createScene({ steps: VIEWS.length, rest: 0, interval: 3200 });
  const view = (): View => VIEWS[scene.step()]?.id ?? 'table';
  return (
    <div class="rs-panel rs-base" ref={scene.ref} data-view={view()}>
      <div class="rs-head">
        <SiteIcon name="database" size={14} />
        Запуск
        <Pills
          label="Вид базы данных"
          options={VIEWS}
          value={view()}
          onPick={(id) => scene.go(VIEWS.findIndex((item) => item.id === id))}
        />
      </div>
      <p class="rs-base-heads" aria-hidden="true">
        <For
          each={
            view() === 'table'
              ? ['Запись', 'Этап', 'Кто']
              : view() === 'board'
                ? STAGES
                : ['Янв.', 'Фев.', 'Март']
          }
        >
          {(title) => <span>{title}</span>}
        </For>
      </p>
      <ul>
        <For each={RECORDS}>
          {(record, index) => (
            <li data-tone={record.tone} style={spot(record, index(), view())}>
              <b>{record.title}</b>
              <span class="rs-tag" data-tone={record.tone}>
                {STAGES[record.stage]}
              </span>
              <Avatar person={record.who} />
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
