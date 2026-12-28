import { isModality } from '@core/mobile/inputModality';
import { onCleanup } from 'solid-js';
import { canMove } from './can-move';
import { motionEngines, warmUpMotion } from './engines';
import { APPEAR_EASE, MOTION_MS, MOVE_EASE } from './timing';

/** How the groups that carry a lens mark their chosen option. */
const SELECTED =
  ':is([data-active], [data-checked], [aria-selected="true"], [data-view-sidebar-item][aria-current])';
const SELECTION_ATTRIBUTES = [
  'data-active',
  'data-checked',
  'aria-selected',
  'aria-current',
];

/** A group inside another one keeps its choice to itself. */
const chosenIn = (group: HTMLElement): HTMLElement | null =>
  [...group.querySelectorAll<HTMLElement>(SELECTED)].find(
    (option) => option.closest('[data-lens-group]') === group
  ) ?? null;

type Box = { x: number; y: number; width: number; height: number };

function boxWithin(element: HTMLElement, group: HTMLElement): Box {
  const own = element.getBoundingClientRect();
  const outer = group.getBoundingClientRect();
  return {
    x: own.left - outer.left - group.clientLeft + group.scrollLeft,
    y: own.top - outer.top - group.clientTop + group.scrollTop,
    width: own.width,
    height: own.height,
  };
}

const isSameBox = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.width - b.width) < 0.5 &&
  Math.abs(a.height - b.height) < 0.5;

/**
 * Keeps `lens` behind the chosen option of the group it stands in. A click
 * sends it there from wherever it is, also in the middle of another trip; a
 * key, a resize, and reduced motion place it at once. `glint` is the light
 * that runs over it after a trip.
 *
 * Sizes are only read when the browser reports them, after layout and before
 * paint, so a group costs no layout of its own as it mounts.
 */
export function attachSelectionLens(
  group: HTMLElement,
  lens: HTMLElement,
  glint: HTMLElement
): void {
  let option: HTMLElement | null = null;
  let goal: Box | undefined;
  let isChosenAnew = false;
  let trip: { stop: () => void } | undefined;
  let light: { revert: () => unknown } | undefined;

  const stop = () => {
    trip?.stop();
    trip = undefined;
    light?.revert();
    light = undefined;
  };

  const place = ({ x, y, width, height }: Box) => {
    lens.style.transform = `translate(${x}px, ${y}px)`;
    lens.style.width = `${width}px`;
    lens.style.height = `${height}px`;
  };

  const travel = (to: Box) => {
    const engines = motionEngines();
    if (!engines) return place(to);
    const from = boxWithin(lens, group);
    stop();
    trip = engines.move(
      lens,
      {
        transform: [
          `translate(${from.x}px, ${from.y}px)`,
          `translate(${to.x}px, ${to.y}px)`,
        ],
        width: [from.width, to.width],
        height: [from.height, to.height],
      },
      { duration: MOTION_MS.travel / 1000, ease: MOVE_EASE }
    );
    light = engines.sequence(glint, {
      translateX: ['-100%', '220%'],
      opacity: [0, 1, 0],
      delay: MOTION_MS.travel / 2,
      duration: MOTION_MS.glint,
      ease: `cubicBezier(${APPEAR_EASE.join()})`,
    });
  };

  const settle = () => {
    // A hidden group has no box to stand in.
    if (!option?.isConnected || lens.offsetParent === null) {
      goal = undefined;
      lens.style.opacity = '0';
      return;
    }
    const next = boxWithin(option, group);
    if (next.width === 0) return;
    const isTrip = isChosenAnew && goal !== undefined;
    isChosenAnew = false;
    if (goal && isSameBox(goal, next)) return;
    goal = next;
    lens.style.opacity = '1';
    lens.style.borderRadius = getComputedStyle(option).borderRadius;
    if (isTrip && canMove() && !isModality('keyboard')) return travel(next);
    stop();
    place(next);
    if (canMove()) warmUpMotion();
  };

  const sizes = new ResizeObserver(settle);
  const follow = () => {
    const chosen = chosenIn(group);
    if (chosen === option) return;
    if (option) sizes.unobserve(option);
    option = chosen;
    isChosenAnew = true;
    // Its first report comes with the next layout.
    if (option) sizes.observe(option);
    else settle();
  };
  const choices = new MutationObserver(follow);

  choices.observe(group, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: SELECTION_ATTRIBUTES,
  });
  sizes.observe(group);
  sizes.observe(lens);
  follow();
  onCleanup(() => {
    choices.disconnect();
    sizes.disconnect();
    stop();
  });
}
