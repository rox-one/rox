import Cursor from '@icon/system/regular/cursor.svg';
import { createSignal, For } from 'solid-js';
import { createScene } from './createScene';
import { hint } from './hint';

const CARDS: readonly {
  id: string;
  title: string;
  tone: string;
  at: readonly [number, number];
  by: string;
}[] = [
  {
    id: 'idea',
    title: 'Идея',
    tone: 'yellow',
    at: [20, 26],
    by: 'Добавила Анна, сегодня в 9:40',
  },
  {
    id: 'draft',
    title: 'Черновик',
    tone: 'blue',
    at: [70, 20],
    by: 'Добавил Марк, сегодня в 9:52',
  },
  {
    id: 'check',
    title: 'Проверка',
    tone: 'violet',
    at: [30, 72],
    by: 'Добавила Лена, сегодня в 10:05',
  },
  {
    id: 'launch',
    title: 'Запуск',
    tone: 'green',
    at: [76, 70],
    by: 'Добавил Олег, сегодня в 10:12',
  },
];
const LINES: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [2, 3],
];
/** Where the second person's cursor walks. */
const PATH = [
  [58, 48],
  [82, 34],
  [44, 58],
  [66, 84],
] as const;
const STEP = 4;
const inside = (value: number) => Math.min(88, Math.max(12, value));

/** A shared board: the cards can be dragged, and the arrows follow them. */
export function BoardScene() {
  const scene = createScene({ steps: PATH.length, rest: 0, interval: 1800 });
  let board!: HTMLDivElement;
  /** From the pointer to the middle of the held card, in percent. */
  let grip: readonly [number, number] = [0, 0];
  const [spots, setSpots] = createSignal<
    readonly (readonly [number, number])[]
  >(CARDS.map((card) => card.at));
  const [held, setHeld] = createSignal<number>();
  const move = (index: number, x: number, y: number) =>
    setSpots((all) =>
      all.map((spot, i) => (i === index ? [inside(x), inside(y)] : spot))
    );
  const drag = (event: PointerEvent, index: number) => {
    if (held() !== index) return;
    const box = board.getBoundingClientRect();
    move(
      index,
      grip[0] + (event.clientX / box.width) * 100,
      grip[1] + (event.clientY / box.height) * 100
    );
  };
  const KEYS: Record<string, readonly [number, number]> = {
    ArrowLeft: [-STEP, 0],
    ArrowRight: [STEP, 0],
    ArrowUp: [0, -STEP],
    ArrowDown: [0, STEP],
  };
  const cursor = () => PATH[scene.step()] ?? PATH[0];
  return (
    <div
      class="rs-panel rs-board"
      ref={(element) => {
        board = element;
        scene.ref(element);
      }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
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
      <For each={CARDS}>
        {(card, index) => (
          <button
            type="button"
            data-tone={card.tone}
            data-held={held() === index()}
            style={{
              left: `${spots()[index()]![0]}%`,
              top: `${spots()[index()]![1]}%`,
            }}
            aria-label={`${card.title}. Двигайте стрелками или мышью`}
            ref={hint({
              title: card.title,
              note: card.by,
              rows: [
                [
                  'Связи',
                  LINES.filter((line) => line.includes(index()))
                    .map(
                      ([from, to]) => CARDS[from === index() ? to : from]!.title
                    )
                    .join(', '),
                ],
                ['Двигать', 'мышью или стрелками'],
              ],
            })}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              const box = board.getBoundingClientRect();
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
              const [x, y] = spots()[index()]!;
              move(index(), x + shift[0], y + shift[1]);
            }}
          >
            {card.title}
          </button>
        )}
      </For>
      <span
        class="rs-cursor"
        style={{ left: `${cursor()[0]}%`, top: `${cursor()[1]}%` }}
        aria-hidden="true"
      >
        <Cursor width="15" height="15" />
        <i>Лена</i>
      </span>
    </div>
  );
}
