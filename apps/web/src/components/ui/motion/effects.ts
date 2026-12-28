import { onCleanup } from 'solid-js';
import { canMove } from './can-move';
import { motionEngines } from './engines';
import { APPEAR_EASE, MOTION_MS } from './timing';

/*
 * Short effects that say what just happened. Each starts from a state that is
 * already on screen, so skipping one, or leaving it halfway, loses nothing.
 * Call them where the event is known, never merely because something mounted.
 */

const SETTLE = `cubicBezier(${APPEAR_EASE.join()})`;

/** Draws a stroke that has `pathLength="1"`, such as a check mark. */
export function drawStroke(stroke: SVGPathElement): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const drawing = engines.sequence(stroke, {
    strokeDashoffset: [1.2, 0],
    duration: MOTION_MS.glint,
    ease: SETTLE,
    onComplete: (self) => self.revert(),
  });
  onCleanup(() => drawing.revert());
}

/** Brings a small mark forward once, in its place. */
export function popMark(mark: HTMLElement): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const pop = engines.sequence(mark, {
    scale: [0.5, 1],
    opacity: [0, 1],
    duration: MOTION_MS.state,
    ease: SETTLE,
    onComplete: (self) => self.revert(),
  });
  onCleanup(() => pop.revert());
}

/**
 * Runs one light over a control as it confirms a press. The light lies on a
 * layer of its own, over a control that is positioned and clips it.
 */
export function flashLight(control: HTMLElement): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const light = document.createElement('span');
  light.setAttribute('aria-hidden', 'true');
  light.dataset.lensGlint = 'bright';
  light.className = 'pointer-events-none absolute inset-y-0 left-0 w-2/5';
  control.append(light);
  engines.sequence(light, {
    translateX: ['-100%', '250%'],
    duration: MOTION_MS.glint,
    ease: SETTLE,
    onComplete: () => light.remove(),
  });
}

/** Opens the place of a row that has just been added to a list on screen. */
export function unfoldRow(row: HTMLElement): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const { height } = row.getBoundingClientRect();
  if (height === 0) return;
  row.style.overflow = 'clip';
  const settle = () => {
    row.style.height = '';
    row.style.opacity = '';
    row.style.overflow = '';
  };
  const unfolding = engines.move(
    row,
    { height: [0, height], opacity: [0, 1] },
    { duration: MOTION_MS.panel / 1000, ease: APPEAR_EASE }
  );
  void unfolding.then(settle);
  onCleanup(() => unfolding.stop());
}

/** Lets a floating surface arrive from the side it belongs to. */
export function arrive(
  surface: HTMLElement,
  from: { x?: number; y?: number; scale?: number }
): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const { x = 0, y = 0, scale = 1 } = from;
  const arrival = engines.move(
    surface,
    {
      // `none` has no scale to move to, so the end is spelled out.
      transform: [
        `translate(${x}px, ${y}px) scale(${scale})`,
        'translate(0px, 0px) scale(1)',
      ],
    },
    { type: 'spring', visualDuration: MOTION_MS.panel / 1000, bounce: 0.12 }
  );
  void arrival.then(() => {
    surface.style.transform = '';
  });
  onCleanup(() => arrival.stop());
}
