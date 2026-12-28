import { type Accessor, createSignal, type JSX } from 'solid-js';

/** Card ids by lane, from top to bottom. */
export type Lanes = readonly (readonly string[])[];

/** How far a pointer travels before a press becomes a drag. */
const SLOP_PX = 5;
/** How far a held card may leave the lanes, so it never widens the page. */
const OUT_PX = 12;

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/** Takes a card out of its lane and puts it into `lane` at `row`. */
export function moveCard(
  lanes: Lanes,
  id: string,
  lane: number,
  row: number
): Lanes {
  return lanes.map((cards, index) => {
    const rest = cards.filter((card) => card !== id);
    if (index !== lane) return rest;
    const at = clamp(row, rest.length);
    return [...rest.slice(0, at), id, ...rest.slice(at)];
  });
}

type Spot = { lane: number; row: number };
type Held = {
  id: string;
  lane: number;
  top: number;
  x: number;
  y: number;
};

/**
 * Lanes of cards that are moved by dragging, by a press or with the arrows.
 *
 * A held card stays laid out where it was taken and follows the pointer with
 * `translate`; on release its place and its shift glide together, so the styles
 * must give `left`, `top` and `translate` one duration and one easing. Cards
 * need `touch-action: pan-y`: a finger moves a card sideways and still scrolls
 * the page.
 */
export function createKanban(options: {
  titles: readonly string[];
  first: Lanes;
  /** Heights in px: the lanes, one card, and the step from card to card. */
  height: number;
  card: number;
  step: number;
  /** Called before the visitor changes anything. */
  onTake: () => void;
  /** Dragging needs lanes on screen; a press works in every view. */
  draggable?: Accessor<boolean>;
}) {
  const [lanes, setLanes] = createSignal<Lanes>(options.first);
  const [held, setHeld] = createSignal<Held>();
  const [said, setSaid] = createSignal('');
  let press: { pointer: number; x: number; y: number } | undefined;
  let before: Lanes = options.first;
  let dragged = false;
  const draggable = () => options.draggable?.() ?? true;

  const find = (id: string): Spot => {
    const lane = lanes().findIndex((cards) => cards.includes(id));
    return { lane, row: lanes()[lane]?.indexOf(id) ?? 0 };
  };
  /** A full lane draws its cards closer together. */
  const step = (lane: number) => {
    const gaps = (lanes()[lane]?.length ?? 0) - 1;
    return gaps < 1
      ? options.step
      : Math.min(options.step, (options.height - options.card) / gaps);
  };
  const top = (spot: Spot) => spot.row * step(spot.lane);
  const left = (lane: number) =>
    `calc(${(lane * 100) / options.titles.length}% + 4px)`;
  const say = (id: string) => {
    const { lane, row } = find(id);
    setSaid(`${id}: ${options.titles[lane]}, место ${row + 1}`);
  };
  const move = (id: string, lane: number, row: number) => {
    options.onTake();
    setLanes((all) => moveCard(all, id, lane, row));
    say(id);
  };

  const drag = (event: PointerEvent, id: string) => {
    if (press?.pointer !== event.pointerId) return;
    const x = event.clientX - press.x;
    const y = event.clientY - press.y;
    let card = held();
    if (!card) {
      if (Math.hypot(x, y) < SLOP_PX) return;
      const spot = find(id);
      card = { id, lane: spot.lane, top: top(spot), x, y };
      dragged = true;
    }
    const board = (event.currentTarget as HTMLElement).offsetParent;
    if (!board) return;
    const box = board.getBoundingClientRect();
    const across = (card.lane * box.width) / options.titles.length;
    const widest = box.width - box.width / options.titles.length;
    setHeld({
      ...card,
      x: clamp(x + across + OUT_PX, widest + 2 * OUT_PX) - across - OUT_PX,
      y:
        clamp(
          y + card.top + OUT_PX,
          options.height - options.card + 2 * OUT_PX
        ) -
        card.top -
        OUT_PX,
    });
    const lane = clamp(
      Math.floor(
        ((event.clientX - box.left) / box.width) * options.titles.length
      ),
      options.titles.length - 1
    );
    const row = Math.round((card.top + y) / step(lane));
    const spot = find(id);
    const others = (lanes()[lane]?.length ?? 0) - (spot.lane === lane ? 1 : 0);
    if (spot.lane === lane && spot.row === clamp(row, others)) return;
    setLanes((all) => moveCard(all, id, lane, row));
  };
  const drop = (event: PointerEvent, id: string) => {
    if (press?.pointer !== event.pointerId) return;
    press = undefined;
    if (!held()) return;
    setHeld(undefined);
    say(id);
  };

  /** The page took the finger to scroll, or the release never came. */
  const putBack = (event: PointerEvent) => {
    if (press?.pointer !== event.pointerId) return;
    press = undefined;
    if (!held()) return;
    setHeld(undefined);
    setLanes(before);
  };

  return {
    lanes,
    setLanes,
    held,
    /** What a screen reader hears after a move. */
    said,
    lane: (id: string) => find(id).lane,
    /** Where a card is drawn. */
    place: (id: string): JSX.CSSProperties => {
      const card = held();
      if (card?.id === id)
        return {
          left: left(card.lane),
          top: `${card.top}px`,
          translate: `${card.x}px ${card.y}px`,
        };
      const spot = find(id);
      return {
        left: left(spot.lane),
        top: `${top(spot)}px`,
        translate: '0px 0px',
      };
    },
    /** Where the held card will land. */
    slot: (): JSX.CSSProperties | undefined => {
      const card = held();
      if (!card) return;
      const spot = find(card.id);
      return { left: left(spot.lane), top: `${top(spot)}px` };
    },
    handlers: (id: string) => ({
      onPointerDown: (event: PointerEvent) => {
        dragged = false;
        // Ctrl with a press opens the context menu, which swallows the release.
        if (press || event.button !== 0 || event.ctrlKey || !draggable())
          return;
        // From the first touch, or the scene could move the card under it.
        options.onTake();
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        press = {
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
        before = lanes();
      },
      onPointerMove: (event: PointerEvent) => drag(event, id),
      onPointerUp: (event: PointerEvent) => drop(event, id),
      onPointerCancel: putBack,
      // Follows every release too; by then nothing is held.
      onLostPointerCapture: putBack,
      onClick: (event: MouseEvent) => {
        // The end of a drag also counts as a click; a key press never does.
        if (dragged && event.detail > 0) {
          dragged = false;
          return;
        }
        const next = (find(id).lane + 1) % options.titles.length;
        move(id, next, lanes()[next]!.length);
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
          return;
        const { lane, row } = find(id);
        const last = options.titles.length - 1;
        const to: Record<string, Spot> = {
          ArrowLeft: { lane: clamp(lane - 1, last), row },
          ArrowRight: { lane: clamp(lane + 1, last), row },
          ArrowUp: { lane, row: row - 1 },
          ArrowDown: { lane, row: row + 1 },
        };
        const spot = to[event.key];
        // Without lanes on screen a card has a stage but no visible place.
        if (!spot || (spot.lane === lane && !draggable())) return;
        event.preventDefault();
        move(id, spot.lane, spot.row);
      },
    }),
  };
}
