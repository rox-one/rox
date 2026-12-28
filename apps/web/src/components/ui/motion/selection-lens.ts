import { isModality } from '@core/mobile/inputModality';
import { onCleanup } from 'solid-js';
import { canMove } from './can-move';
import { motionEngines, warmUpMotion } from './engines';
import { MOTION_MS, MOVE_EASE } from './timing';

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

/** Less than this apart is rounding of `offsetWidth`, not a scale. */
const ROUNDING_PX = 0.5;

/** How much larger `element` is drawn than laid out, given its drawn width. */
function scaleOf(element: HTMLElement, width: number): number {
  const isScaled = Math.abs(width - element.offsetWidth) > ROUNDING_PX;
  return isScaled ? width / element.offsetWidth || 1 : 1;
}

/**
 * Where `element` stands in `group`, in the group's own pixels. A menu or a
 * dialog is measured while it still grows into place, and an option while the
 * press still shrinks it around its middle, so both scales are taken out:
 * nothing reports the end of a transform.
 */
export function boxWithin(element: HTMLElement, group: HTMLElement): Box {
  const own = element.getBoundingClientRect();
  const outer = group.getBoundingClientRect();
  const scale = scaleOf(group, outer.width);
  const drawn = { width: own.width / scale, height: own.height / scale };
  const press = scaleOf(element, drawn.width);
  const width = drawn.width / press;
  const height = drawn.height / press;
  const left = (own.left - outer.left) / scale - (width - drawn.width) / 2;
  const top = (own.top - outer.top) / scale - (height - drawn.height) / 2;
  return {
    x: left - group.clientLeft + group.scrollLeft,
    y: top - group.clientTop + group.scrollTop,
    width,
    height,
  };
}

const frameOf = ({ x, y, width, height }: Box) => ({
  transform: `translate(${x}px, ${y}px)`,
  width: `${width}px`,
  height: `${height}px`,
});

const isSameBox = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.width - b.width) < 0.5 &&
  Math.abs(a.height - b.height) < 0.5;

/**
 * Keeps `lens` behind the chosen option of the group it stands in. A click
 * sends it there from wherever it is, also in the middle of another trip; a
 * key and a resize place it at once. Reduced motion does too in Mercury, and
 * leaves the other themes a short slide in place. `glint` is the light that
 * runs over it after a trip.
 *
 * Sizes are only read when the browser reports them, after layout and before
 * paint, so a group costs no layout of its own as it mounts.
 */
export function attachSelectionLens(
  group: HTMLElement,
  lens: HTMLElement,
  glint: HTMLElement
): void {
  // jsdom has none, and without sizes there is nothing to place.
  if (typeof ResizeObserver === 'undefined') return;
  let option: HTMLElement | null = null;
  let goal: Box | undefined;
  let isChosenAnew = false;
  let trip: Animation | undefined;
  let light: { revert: () => unknown } | undefined;

  const stop = () => {
    trip?.cancel();
    trip = undefined;
    light?.revert();
    light = undefined;
  };

  const place = (box: Box) => Object.assign(lens.style, frameOf(box));

  /**
   * The lens stands at its goal from the start and the trip only runs over
   * that. The browser's own animation leaves no value behind, so a trip that
   * is cut short cannot strand the lens on its way.
   */
  const travel = (to: Box) => {
    const from = boxWithin(lens, group);
    stop();
    place(to);
    trip = lens.animate([frameOf(from), frameOf(to)], {
      duration: MOTION_MS.travel,
      easing: `cubic-bezier(${MOVE_EASE.join(', ')})`,
    });
    light = motionEngines()?.sequence(glint, {
      translateX: ['-100%', '220%'],
      opacity: [0, 1, 0],
      delay: MOTION_MS.travel / 2,
      duration: MOTION_MS.glint,
      ease: 'linear',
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
    const isPointerTrip = isTrip && !isModality('keyboard');
    if (isPointerTrip && canMove()) return travel(next);
    stop();
    // Themes without Mercury's motion move it by a CSS transition.
    lens.toggleAttribute('data-gliding', isPointerTrip);
    place(next);
    if (canMove()) warmUpMotion();
  };

  const sizes = new ResizeObserver(settle);
  const follow = (changes: readonly MutationRecord[]) => {
    const chosen = chosenIn(group);
    const isSame = chosen === option;
    if (isSame && !changes.some(({ type }) => type === 'childList')) return;
    if (option) sizes.unobserve(option);
    option = chosen;
    if (!isSame) isChosenAnew = true;
    // Its first report comes with the next layout. An option that only moved
    // among the others keeps its size, so it is asked for that report again.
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
  follow([]);
  onCleanup(() => {
    choices.disconnect();
    sizes.disconnect();
    stop();
  });
}
