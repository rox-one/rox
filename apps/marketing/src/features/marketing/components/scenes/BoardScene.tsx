import Cursor from '@icon/system/regular/cursor.svg';
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createKanban, type Lanes } from './createKanban';
import { createScene } from './createScene';
import { type FileKind, FilePicture } from './FilePicture';
import { hint } from './hint';
import { AgentAvatar, Avatar, type Person, Pills } from './parts';

/** The boards joined on one canvas, from left to right. */
const BOARDS = [
  { id: 'ideas', title: 'Идеи', about: 'Стикеры и связи между ними' },
  { id: 'folder', title: 'Папка', about: 'Папка с диска прямо на полотне' },
  { id: 'kanban', title: 'Канбан', about: 'Задачи, которые двигают вместе' },
] as const;
type BoardId = (typeof BOARDS)[number]['id'];

type Spot = readonly [number, number];
const NOTES: readonly {
  title: string;
  tone: string;
  at: Spot;
  by: string;
}[] = [
  {
    title: 'Показать на примере',
    tone: 'yellow',
    at: [24, 24],
    by: 'Добавила Анна, сегодня в 9:40',
  },
  {
    title: 'Письмо клиентам',
    tone: 'blue',
    at: [72, 34],
    by: 'Добавил Марк, сегодня в 9:52',
  },
  {
    title: 'Короткое видео',
    tone: 'violet',
    at: [26, 74],
    by: 'Добавила Лена, сегодня в 10:05',
  },
  {
    title: 'День запуска',
    tone: 'green',
    at: [74, 76],
    by: 'Добавил Олег, сегодня в 10:12',
  },
];
const LINES: readonly Spot[] = [
  [0, 1],
  [2, 3],
  [1, 3],
];
/** The note that Лена carries while the visitor looks. */
const CARRIED = 2;
const CARRIED_TO: Spot = [30, 62];
const STEP = 4;
const inside = (value: number, edge: number) =>
  Math.min(100 - edge, Math.max(edge, value));

const FILES: readonly { title: string; kind: FileKind; size: string }[] = [
  { title: 'План.docx', kind: 'text', size: '84 КБ' },
  { title: 'Обложка.png', kind: 'image', size: '2,1 МБ' },
  { title: 'Бюджет.xlsx', kind: 'sheet', size: '58 КБ' },
  { title: 'Договор.pdf', kind: 'pdf', size: '120 КБ' },
];

const STAGES = ['К работе', 'Делаем', 'Готово'] as const;
const CARDS: readonly {
  id: string;
  tone: string;
  who: Person | 'agent';
  tag: string;
}[] = [
  { id: 'Снимки', tone: 'orange', who: 'lena', tag: 'дизайн' },
  { id: 'Рассылка', tone: 'blue', who: 'mark', tag: 'тексты' },
  { id: 'Страница', tone: 'violet', who: 'agent', tag: 'сайт' },
  { id: 'Цены', tone: 'green', who: 'oleg', tag: 'финансы' },
  { id: 'Видео', tone: 'yellow', who: 'anna', tag: 'дизайн' },
];
const START: Lanes = [['Снимки', 'Рассылка'], ['Страница', 'Видео'], ['Цены']];
const MOVED: Lanes = [['Рассылка'], ['Страница', 'Видео', 'Снимки'], ['Цены']];
const DONE: Lanes = [['Рассылка'], ['Видео', 'Снимки'], ['Страница', 'Цены']];

/** Ideas, a note moves; the folder opens, its files land; two cards move. */
const PLAY: readonly BoardId[] = [
  'ideas',
  'ideas',
  'folder',
  'folder',
  'kanban',
  'kanban',
  'kanban',
];
const REST = PLAY.length - 1;

function Pointer(props: { who: string; tone: string; at: Spot }) {
  return (
    <span
      class="rs-cursor"
      data-tone={props.tone}
      style={{ left: `${props.at[0]}%`, top: `${props.at[1]}%` }}
      aria-hidden="true"
    >
      <Cursor width="15" height="15" />
      <i>{props.who}</i>
    </span>
  );
}

/** One canvas with three joined boards: notes, a folder and a kanban. A narrow
    card shows one board at a time. */
export function BoardScene() {
  const scene = createScene({
    steps: PLAY.length,
    rest: REST,
    interval: 1700,
  });
  let field!: HTMLDivElement;
  /** From the pointer to the middle of the held note, in percent. */
  let grip: Spot = [0, 0];
  const [picked, setPicked] = createSignal<BoardId>();
  const [spots, setSpots] = createSignal<readonly Spot[]>(
    NOTES.map((note) => note.at)
  );
  const [held, setHeld] = createSignal<number>();
  const kanban = createKanban({
    titles: STAGES,
    first: DONE,
    height: 228,
    card: 62,
    step: 72,
    onTake: scene.take,
  });
  const board = () => picked() ?? PLAY[scene.step()] ?? 'kanban';
  const isOpen = () => scene.step() >= 2 || picked() !== undefined;
  const isLoaded = () => scene.step() >= 3 || picked() !== undefined;

  const move = (index: number, x: number, y: number) =>
    setSpots((all) =>
      all.map((spot, i) =>
        i === index ? ([inside(x, 20), inside(y, 12)] as const) : spot
      )
    );
  createEffect(
    on(
      scene.step,
      (step) => {
        kanban.setLanes(step >= 6 ? DONE : step === 5 ? MOVED : START);
        const [x, y] = step === 1 ? CARRIED_TO : NOTES[CARRIED]!.at;
        move(CARRIED, x, y);
      },
      { defer: true }
    )
  );
  const drag = (event: PointerEvent, index: number) => {
    if (held() !== index) return;
    const box = field.getBoundingClientRect();
    move(
      index,
      grip[0] + (event.clientX / box.width) * 100,
      grip[1] + (event.clientY / box.height) * 100
    );
  };
  const KEYS: Record<string, Spot> = {
    ArrowLeft: [-STEP, 0],
    ArrowRight: [STEP, 0],
    ArrowUp: [0, -STEP],
    ArrowDown: [0, STEP],
  };

  return (
    <div class="rs-panel rs-space" ref={scene.ref} data-board={board()}>
      <div class="rs-head">
        <span class="rs-title">
          <SiteIcon name="canvas" size={15} />
          <b>Запуск</b>
        </span>
        <Pills
          label="Доска"
          options={BOARDS}
          value={board()}
          onPick={(id) => {
            scene.take();
            setPicked(id);
          }}
        />
        <span class="rs-stack">
          <Avatar person="lena" doing="двигает стикер" />
          <Avatar person="mark" doing="смотрит папку" />
          <Avatar person="anna" doing="на этой доске" />
          <AgentAvatar doing="Ведёт канбан" />
        </span>
      </div>
      <div class="rs-space-window">
        <div class="rs-space-plane">
          <section data-on={board() === 'ideas'}>
            <h4>Идеи</h4>
            <div class="rs-notes" ref={field}>
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <For each={LINES}>
                  {([from, to]) => (
                    <line
                      x1={spots()[from]![0]}
                      y1={spots()[from]![1]}
                      x2={spots()[to]![0]}
                      y2={spots()[to]![1]}
                    />
                  )}
                </For>
              </svg>
              <For each={NOTES}>
                {(note, index) => (
                  <button
                    type="button"
                    data-tone={note.tone}
                    data-held={held() === index()}
                    style={{
                      left: `${spots()[index()]![0]}%`,
                      top: `${spots()[index()]![1]}%`,
                    }}
                    aria-label={`${note.title}. Двигайте стрелками или мышью`}
                    ref={hint({
                      title: note.title,
                      note: note.by,
                      rows: [['Двигать', 'мышью или стрелками']],
                    })}
                    onPointerDown={(event) => {
                      scene.take();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      const box = field.getBoundingClientRect();
                      const [x, y] = spots()[index()]!;
                      grip = [
                        x - (event.clientX / box.width) * 100,
                        y - (event.clientY / box.height) * 100,
                      ];
                      setHeld(index());
                    }}
                    onPointerMove={(event) => drag(event, index())}
                    onPointerUp={() => setHeld(undefined)}
                    onPointerCancel={() => setHeld(undefined)}
                    onKeyDown={(event) => {
                      const shift = KEYS[event.key];
                      if (!shift) return;
                      event.preventDefault();
                      scene.take();
                      const [x, y] = spots()[index()]!;
                      move(index(), x + shift[0], y + shift[1]);
                    }}
                  >
                    {note.title}
                  </button>
                )}
              </For>
              <Pointer
                who="Лена"
                tone="orange"
                at={scene.step() === 1 ? [40, 68] : [44, 82]}
              />
            </div>
          </section>

          <i class="rs-joint" aria-hidden="true" />

          <section data-on={board() === 'folder'}>
            <h4>Папка с диска</h4>
            <div class="rs-unpack" data-open={isOpen()} data-tone="blue">
              <p
                ref={hint({
                  icon: 'drive',
                  title: 'Запуск',
                  note: 'Папка на диске, 48 файлов',
                  rows: [['Обновляется', 'вместе с диском']],
                })}
              >
                <span class="rs-folder">
                  <i />
                  <i />
                  <b />
                </span>
                <span>
                  <b>Запуск</b>
                  <small>
                    {isLoaded() ? '48 файлов на доске' : 'загружается'}
                  </small>
                  <span class="rs-space-load" data-on={isLoaded()} />
                </span>
              </p>
              <div>
                <For each={FILES}>
                  {(file, index) => (
                    <span
                      data-in={isLoaded()}
                      style={{ '--i': index() }}
                      ref={hint({
                        title: file.title,
                        note: file.size,
                        rows: [['Папка', 'Запуск']],
                      })}
                    >
                      <FilePicture kind={file.kind} />
                      <small>{file.title}</small>
                    </span>
                  )}
                </For>
              </div>
              <Pointer
                who="Марк"
                tone="green"
                at={isLoaded() ? [80, 88] : [38, 20]}
              />
            </div>
          </section>

          <i class="rs-joint" aria-hidden="true" />

          <section data-on={board() === 'kanban'}>
            <h4>Канбан</h4>
            <div class="rs-crm-heads">
              <For each={STAGES}>
                {(title, lane) => (
                  <p>
                    {title}
                    <small>{kanban.lanes()[lane()]?.length}</small>
                  </p>
                )}
              </For>
            </div>
            <div class="rs-crm-board">
              <Show when={kanban.slot()}>
                {(slot) => <i class="rs-slot" style={slot()} />}
              </Show>
              <For each={CARDS}>
                {(card) => (
                  <button
                    type="button"
                    class="rs-drag"
                    data-tone={card.tone}
                    data-held={kanban.held()?.id === card.id}
                    style={kanban.place(card.id)}
                    aria-label={`${card.id}, столбец «${STAGES[kanban.lane(card.id)]}». Стрелки двигают задачу`}
                    {...kanban.handlers(card.id)}
                    ref={hint(() => ({
                      icon: 'task',
                      title: card.id,
                      note: `Задача, «${STAGES[kanban.lane(card.id)]}»`,
                    }))}
                  >
                    <span>
                      <b>{card.id}</b>
                      {card.who === 'agent' ? (
                        <AgentAvatar doing="Делает эту задачу" />
                      ) : (
                        <Avatar person={card.who} doing="делает эту задачу" />
                      )}
                    </span>
                    <small class="rs-tag" data-tone={card.tone}>
                      {card.tag}
                    </small>
                  </button>
                )}
              </For>
            </div>
          </section>
        </div>
      </div>
      <span class="rx-sr-only" role="status">
        {kanban.said()}
      </span>
    </div>
  );
}
