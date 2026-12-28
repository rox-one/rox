import { For, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createKanban, type Lanes } from './createKanban';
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
  who: Person;
  /** Start and length on the timeline, in percent. */
  span: readonly [number, number];
  tone: string;
}[] = [
  {
    title: 'Страница',
    who: 'lena',
    span: [8, 42],
    tone: 'blue',
  },
  {
    title: 'Договор',
    who: 'mark',
    span: [0, 34],
    tone: 'violet',
  },
  {
    title: 'Рассылка',
    who: 'anna',
    span: [46, 34],
    tone: 'orange',
  },
  {
    title: 'Цены',
    who: 'oleg',
    span: [22, 32],
    tone: 'green',
  },
  {
    title: 'Обзор',
    who: 'anna',
    span: [62, 38],
    tone: 'yellow',
  },
];
const FIRST: Lanes = [['Рассылка', 'Обзор'], ['Страница', 'Договор'], ['Цены']];
const ROW = 38;

function spot(record: (typeof RECORDS)[number], index: number, view: View) {
  const [start, length] = view === 'time' ? record.span : [0, 100];
  return {
    left: `${start}%`,
    width: `${length}%`,
    top: `${index * ROW}px`,
    height: view === 'time' ? '28px' : `${ROW}px`,
    translate: '0px 0px',
  };
}

/** The same five records glide from a table to a board and a timeline. A stage
    changed in one view is changed in all of them. */
export function DatabaseScene() {
  const scene = createScene({ steps: VIEWS.length, rest: 0, interval: 3200 });
  const view = (): View => VIEWS[scene.step()]?.id ?? 'table';
  const board = createKanban({
    titles: STAGES,
    first: FIRST,
    height: 196,
    card: 42,
    step: 50,
    onTake: scene.take,
    draggable: () => view() === 'board',
  });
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
      <div class="rs-base-rows">
        <Show when={board.slot()}>
          {(slot) => <i class="rs-slot" style={slot()} />}
        </Show>
        <For each={RECORDS}>
          {(record, index) => (
            <button
              type="button"
              class="rs-drag"
              data-tone={record.tone}
              data-held={board.held()?.id === record.title}
              style={
                view() === 'board'
                  ? {
                      width: 'calc(33.333% - 8px)',
                      height: '42px',
                      ...board.place(record.title),
                    }
                  : spot(record, index(), view())
              }
              aria-label={`${record.title}, этап «${STAGES[board.lane(record.title)]}». Стрелки двигают запись`}
              {...board.handlers(record.title)}
            >
              <b>{record.title}</b>
              <span class="rs-tag" data-tone={record.tone}>
                {STAGES[board.lane(record.title)]}
              </span>
              <Avatar person={record.who} />
            </button>
          )}
        </For>
      </div>
      <span class="rx-sr-only" role="status">
        {board.said()}
      </span>
    </div>
  );
}
