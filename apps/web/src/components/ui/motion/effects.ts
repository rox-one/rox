import { onCleanup } from 'solid-js';
import { canMove } from './can-move';
import { motionEngines } from './engines';
import { APPEAR_EASE, MOTION_MS, MOVE_EASE } from './timing';

/*
 * Short effects that say what just happened. Each starts from a state that is
 * already on screen, so skipping one, or leaving it halfway, loses nothing.
 * Call them where the event is known, never merely because something mounted.
 */

/** Draws a stroke that has `pathLength="1"`, such as a check mark. */
export function drawStroke(stroke: SVGPathElement): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const drawing = engines.sequence(stroke, {
    strokeDashoffset: [1.2, 0],
    duration: MOTION_MS.glint,
    ease: engines.settle,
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
    ease: engines.settle,
    onComplete: (self) => self.revert(),
  });
  onCleanup(() => pop.revert());
}

/**
 * Runs one light over a positioned control as it confirms a press. The light
 * lies on a layer of its own, which clips it to the control's shape.
 */
export function flashLight(control: HTMLElement): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const layer = document.createElement('span');
  layer.setAttribute('aria-hidden', 'true');
  layer.className =
    'pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]';
  const light = document.createElement('span');
  light.dataset.lensGlint = 'bright';
  light.className = 'absolute inset-y-0 left-0 w-2/5';
  layer.append(light);
  control.append(layer);
  engines.sequence(light, {
    translateX: ['-100%', '250%'],
    duration: MOTION_MS.glint,
    ease: 'linear',
    onComplete: () => layer.remove(),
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
  Promise.resolve(unfolding).then(settle, settle);
  onCleanup(() => unfolding.stop());
}

type Offset = { x?: number; y?: number; scale?: number };

/** Lets a floating surface arrive from the side it belongs to. */
export function arrive(
  surface: HTMLElement,
  /** A function is asked only when the surface does move. */
  from: Offset | (() => Offset)
): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines) return;
  const {
    x = 0,
    y = 0,
    scale = 1,
  } = typeof from === 'function' ? from() : from;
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
  const settle = () => {
    surface.style.transform = '';
  };
  Promise.resolve(arrival).then(settle, settle);
  onCleanup(() => arrival.stop());
}

/** Where a picture of that shape lies inside a frame that shows all of it. */
function containedIn(frame: DOMRect, picture: HTMLImageElement): DOMRect {
  const ratio = picture.naturalWidth / picture.naturalHeight || 16 / 9;
  const width = Math.min(frame.width, frame.height * ratio);
  const height = width / ratio;
  return new DOMRect(
    frame.x + (frame.width - width) / 2,
    frame.y + (frame.height - height) / 2,
    width,
    height
  );
}

/**
 * Carries a picture between its thumbnail and the frame that shows it large,
 * on a copy above both. A thumbnail that has left the page has no way to go:
 * the frame then only fades with its dialog.
 */
export function carryPicture(
  thumbnail: HTMLImageElement | undefined,
  frame: HTMLElement,
  direction: 'open' | 'close'
): void {
  const engines = canMove() ? motionEngines() : undefined;
  if (!engines || !thumbnail?.isConnected) return;
  const small = thumbnail.getBoundingClientRect();
  if (small.width === 0) return;
  const large = containedIn(frame.getBoundingClientRect(), thumbnail);
  const copy = new Image();
  copy.src = thumbnail.src;
  copy.alt = '';
  copy.setAttribute('aria-hidden', 'true');
  copy.className =
    'pointer-events-none fixed z-drag origin-top-left rounded-xl object-cover';
  copy.style.left = `${large.x}px`;
  copy.style.top = `${large.y}px`;
  copy.style.width = `${large.width}px`;
  copy.style.height = `${large.height}px`;
  document.body.append(copy);
  const atThumbnail = `translate(${small.x - large.x}px, ${small.y - large.y}px) scale(${small.width / large.width}, ${small.height / large.height})`;
  const atFrame = 'translate(0px, 0px) scale(1, 1)';
  const flight = engines.move(
    copy,
    {
      transform:
        direction === 'open' ? [atThumbnail, atFrame] : [atFrame, atThumbnail],
      opacity: [1, 1, 0],
    },
    {
      duration: MOTION_MS.panel / 1000,
      ease: MOVE_EASE,
      opacity: { times: [0, 0.75, 1], duration: MOTION_MS.panel / 1000 },
    }
  );
  const remove = () => copy.remove();
  Promise.resolve(flight).then(remove, remove);
}
