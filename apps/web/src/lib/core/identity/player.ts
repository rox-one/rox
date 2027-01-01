import { type Flow, flowFrame, type Step } from './flow';
import {
  holdMs,
  isSign,
  type MarkState,
  markFrame,
  signFrame,
  still,
} from './motion';
import type { Parts } from './signature';

/** The mark is three filled shapes, each in its own color. Signs and the loading
 * sequences people make themselves are one line. Only one kind shows. */
export type MarkParts = {
  stem: SVGPathElement;
  bowl: SVGPathElement;
  leg: SVGPathElement;
  line: SVGPathElement;
};

function set(path: SVGPathElement, d: string) {
  if (path.getAttribute('d') !== d) path.setAttribute('d', d);
}
export function showMark(parts: MarkParts, [stem, bowl, leg]: Parts) {
  set(parts.stem, stem);
  set(parts.bowl, bowl);
  set(parts.leg, leg);
  set(parts.line, '');
}
export function showLine(parts: MarkParts, d: string) {
  set(parts.stem, '');
  set(parts.bowl, '');
  set(parts.leg, '');
  set(parts.line, d);
}

// Repeated marks share one clock and one calculation per state.
// The mark turns for everyone, also under reduced motion: it is
// small, and a pose that only fades reads as a broken logo.
function createPlayer() {
  const active = new Map<
    SVGPathElement,
    { parts: MarkParts; state: MarkState; steps?: Step[] }
  >();
  const visible = new Set<SVGPathElement>();
  let request: number | undefined;
  let wake: number | undefined;
  let lastSlot = -1;

  function schedule(delay = 0) {
    if (wake !== undefined) {
      window.clearTimeout(wake);
      wake = undefined;
    }
    if (!visible.size || document.hidden || delay === Infinity) {
      if (request !== undefined) cancelAnimationFrame(request);
      request = undefined;
      lastSlot = -1;
    } else if (delay > 1000 / 60) {
      wake = window.setTimeout(schedule, delay);
    } else {
      request ??= requestAnimationFrame(draw);
    }
  }

  function draw(now: number) {
    request = undefined;
    // Use the display timestamp. Waiting 22 ms after each paint capped a
    // 60 Hz display at 30 fps, and 120 Hz at 40 fps.
    const slot = Math.round((now * 60) / 1000);
    if (slot === lastSlot) return schedule();
    lastSlot = slot;
    const marks = new Map<MarkState, Parts>();
    const flows = new Map<Step[], ReturnType<typeof flowFrame>>();
    let delay = Infinity;
    for (const path of visible) {
      const item = active.get(path);
      if (!item) continue;
      const { parts, state, steps } = item;
      if (steps) {
        const sample = flows.get(steps) ?? flowFrame(steps, now);
        flows.set(steps, sample);
        showLine(parts, sample.path);
        delay = Math.min(delay, Math.max(0, sample.delay));
        continue;
      }
      delay = Math.min(delay, holdMs(state, now));
      if (isSign(state)) {
        showLine(parts, signFrame(state, now));
        continue;
      }
      const mark = marks.get(state) ?? markFrame(state, now);
      marks.set(state, mark);
      showMark(parts, mark);
    }
    // Sleep only when every visible contour is holding its pose.
    schedule(delay > 0 ? now + delay - performance.now() : 0);
  }

  const observer =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (
              !(entry.target instanceof SVGPathElement) ||
              !active.has(entry.target)
            )
              continue;
            if (entry.isIntersecting) visible.add(entry.target);
            else visible.delete(entry.target);
          }
          schedule();
        });

  function remove(path: SVGPathElement) {
    if (!active.delete(path)) return;
    visible.delete(path);
    observer?.unobserve(path);
    if (!visible.size) schedule();
    if (!active.size) {
      document.removeEventListener('visibilitychange', resume);
      player = undefined;
    }
  }

  function resume() {
    schedule();
  }

  return (parts: MarkParts, state: MarkState, steps?: Step[]) => {
    if (!active.size) {
      document.addEventListener('visibilitychange', resume);
    }
    // Watch a part that is drawn: an empty path has no place on the screen.
    const path = steps || isSign(state) ? parts.line : parts.stem;
    active.set(path, {
      parts,
      state: state === 'intro' ? 'idle' : state,
      steps,
    });
    if (observer) observer.observe(path);
    else visible.add(path);
    schedule();
    return () => remove(path);
  };
}
let player: ReturnType<typeof createPlayer> | undefined;
/** `flow` is the person's own loading sequence, drawn in place of the mark. */
export function animateMark(parts: MarkParts, state: MarkState, flow?: Flow) {
  const steps = state === 'loading' ? flow?.steps : undefined;
  if (steps) showLine(parts, flowFrame(steps, 0).path);
  else if (isSign(state)) showLine(parts, still(state));
  else showMark(parts, markFrame(state, 0));
  if (
    state === 'error' ||
    state === 'success' ||
    typeof requestAnimationFrame === 'undefined'
  )
    return;
  player ??= createPlayer();
  return player(parts, state, steps);
}
