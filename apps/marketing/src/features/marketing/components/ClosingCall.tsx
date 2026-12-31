import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { MODULES } from '../core/modules';
import { toneOf } from '../core/tones';
import { isCalm, stopAll, whenSeen } from '../primitives/motion';
import { Words } from './PageHeading';
import { RoxAppIcon } from './RoxAppIcon';
import { SignupButton } from './SignupButton';
import { SiteIcon } from './SiteIcon';
import './closing-call.css';

const SIDE = 4;
const STEP_MS = 1500;
/** Fifteen parts and Rox itself fill a four by four board. */
const PARTS = MODULES.slice(0, SIDE * SIDE - 1);
/** Rox starts inside the board, not in a corner of it. */
const ROX_START = 5;
const START = PARTS.map((_, index) => (index < ROX_START ? index : index + 1));

/** The cells next to `cell`, without leaving the board. */
function around(cell: number) {
  const column = cell % SIDE;
  return [
    ...(column > 0 ? [cell - 1] : []),
    ...(column < SIDE - 1 ? [cell + 1] : []),
    ...(cell >= SIDE ? [cell - SIDE] : []),
    ...(cell < SIDE * (SIDE - 1) ? [cell + SIDE] : []),
  ];
}

const place = (cell: number) => ({
  '--column': cell % SIDE,
  '--row': Math.floor(cell / SIDE),
});

/** Instead of travelling, the two parts show up in their new cells. */
function appear(...cells: readonly (Element | null)[]) {
  for (const cell of cells)
    cell?.firstElementChild?.animate(
      [
        { opacity: 0, scale: 0.9 },
        { opacity: 1, scale: 1 },
      ],
      { duration: 480, easing: 'ease-out' }
    );
}

/** The parts of Rox come together on one board, and Rox walks among them. */
function PartsBoard() {
  let board!: HTMLElement;
  const [apart, setApart] = createSignal(false);
  const [cells, setCells] = createSignal<readonly number[]>(START);
  const [rox, setRox] = createSignal(ROX_START);
  let previous = ROX_START;

  const step = () => {
    // Nobody has to chase a link: the board waits under a pointer or a focus.
    if (document.hidden || board.matches(':hover, :focus-within')) return;
    const from = rox();
    const ways = around(from).filter((cell) => cell !== previous);
    const to = ways[Math.floor(Math.random() * ways.length)];
    previous = from;
    const moved = cells().indexOf(to);
    setCells((all) => all.map((cell) => (cell === to ? from : cell)));
    setRox(to);
    if (isCalm()) appear(board.children[moved], board.lastElementChild);
  };

  onMount(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    let timer: number | undefined;
    const rest = () => window.clearInterval(timer);
    if (!isCalm() && board.getBoundingClientRect().top > window.innerHeight)
      setApart(true);
    onCleanup(
      stopAll(
        whenSeen(board, () => setApart(false), { once: true }),
        whenSeen(
          board,
          () => {
            rest();
            timer = window.setInterval(step, STEP_MS);
          },
          { leave: rest }
        ),
        rest
      )
    );
  });

  return (
    <nav
      ref={board}
      class="rx-board"
      classList={{ 'is-apart': apart() }}
      aria-label="Разделы Rox"
    >
      <For each={PARTS}>
        {(part, index) => (
          <a
            href={part.href}
            data-tone={toneOf(part.icon)}
            style={place(cells()[index()])}
          >
            <span>
              <SiteIcon name={part.icon} size={22} />
              <b>{part.title}</b>
            </span>
          </a>
        )}
      </For>
      <i class="rx-board-rox" style={place(rox())} aria-hidden="true">
        <RoxAppIcon size={96} />
      </i>
    </nav>
  );
}

/** Every page closes with the same call. */
export function ClosingCall(props: { plans?: boolean }) {
  return (
    <section class="rx-section rx-closing" aria-labelledby="rx-begin">
      <div class="rx-end">
        <div class="rx-end-text">
          <h2 id="rx-begin">
            <Words text="Соберите работу" />{' '}
            <span class="rx-quiet">
              <Words text="в одном приложении" />
            </span>
          </h2>
          <p>Начните один или позовите команду.</p>
          <div class="rx-end-actions">
            <SignupButton event="closing" big />
            <Show when={props.plans}>
              <a class="rx-button rx-button-big rx-button-line" href="/pricing">
                Тарифы и модели
              </a>
            </Show>
          </div>
        </div>
        <PartsBoard />
      </div>
    </section>
  );
}
