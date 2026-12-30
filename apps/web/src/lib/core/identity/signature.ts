import type { Gesture } from './geometry';
import { oToPlus, plusToX, rToSquare, squareToO, xToR } from './letters';

type Beat = {
  from: 'r' | 'square' | 'o' | 'plus' | 'x';
  /** Index in `Finish.tones` while the symbol rests. */
  tone: number;
  hold: number;
  move: number;
  path: (t: number) => string;
};

const { PI, pow, sin, exp } = Math;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Leaves at once and settles slowly. */
const dart = (t: number) => 1 - pow(1 - t, 2.6);
/** Swings back before it goes and past the end before it rests. */
const swing = (t: number) => {
  const c = 1.9;
  return t < 0.5
    ? (pow(2 * t, 2) * ((c + 1) * 2 * t - c)) / 2
    : (pow(2 * t - 2, 2) * ((c + 1) * (2 * t - 2) + c) + 2) / 2;
};
/** A shake that starts and ends at zero. */
const jelly = (t: number, turns: number) =>
  sin(2 * PI * turns * t) * exp(-3.2 * t) * (1 - t);

const step =
  (
    shape: (t: number, move?: Gesture) => string,
    curve: (t: number) => number,
    move: (t: number) => Gesture
  ) =>
  (t: number) =>
    shape(curve(t), move(t));

/** Places in `Finish.tones`. The three letters share one color, the shapes
 * between them another. On the way every color passes through the ink of the
 * page, so no hue is seen that the website does not use. */
const LETTER = 0;
const SHAPE = 1;
const INK = 2;

/** R, O and X rest; a square and a plus only pass between them. Every symbol
 * spins while it turns into the next, each by its own angle, and every frame in
 * between is a whole figure. No two steps take equally long. Times are in ms
 * and multiples of 40, the step of every exported track. */
export const signature: Beat[] = [
  {
    from: 'r',
    tone: LETTER,
    hold: 640,
    move: 720,
    // It rolls back onto its side and lands as a square.
    path: step(rToSquare, smooth, (t) => ({ turn: -0.5 * PI * swing(t) })),
  },
  {
    from: 'square',
    tone: SHAPE,
    hold: 120,
    move: 600,
    // It tumbles on, its corners wear off, and it wobbles to rest as O.
    path: step(squareToO, dart, (t) => ({
      turn: -0.5 * PI * dart(t),
      x: 1 - 0.2 * jelly(t, 2),
      y: 1 + 0.2 * jelly(t, 2),
    })),
  },
  {
    from: 'o',
    tone: LETTER,
    hold: 560,
    move: 640,
    path: step(oToPlus, smooth, (t) => ({ turn: PI * smooth(t) })),
  },
  {
    from: 'plus',
    tone: SHAPE,
    hold: 120,
    move: 880,
    // One and an eighth turns, slow to start, past the end and back.
    path: step(plusToX, smooth, (t) => ({ turn: 2 * PI * swing(t) })),
  },
  {
    from: 'x',
    tone: LETTER,
    hold: 600,
    move: 960,
    // X looks the same after half a turn. It is back upright when R is written.
    path: step(
      xToR,
      (t) => smooth(Math.max(0, (t - 0.28) / 0.72)),
      (t) => ({ turn: PI * (swing(Math.min(1, t / 0.62)) - 1) })
    ),
  },
];
export const signatureMs = signature.reduce((n, b) => n + b.hold + b.move, 0);
export const beatStarts = signature.map((_, i) =>
  signature.slice(0, i).reduce((n, b) => n + b.hold + b.move, 0)
);

export function signatureAt(ms: number) {
  let t = ms % signatureMs;
  let index = 0;
  while (t >= signature[index].hold + signature[index].move) {
    t -= signature[index].hold + signature[index].move;
    index++;
  }
  const beat = signature[index];
  const next = signature[(index + 1) % signature.length];
  return {
    beat,
    next,
    rest: beat.hold - t,
    phase: Math.max(0, t - beat.hold) / beat.move,
  };
}

export const signaturePath = (ms: number) => {
  const { beat, phase } = signatureAt(ms);
  return beat.path(phase);
};

/** Two indices in `Finish.tones` and how far the color is from the first. */
export type Tone = { from: number; to: number; mix: number };

/** The color runs ahead of the shape: to ink and out of it again. */
export function signatureTone(ms: number): Tone {
  const { beat, next, phase } = signatureAt(ms);
  const way = 2 * smooth(Math.min(1, phase / 0.8));
  if (way <= 1) return { from: beat.tone, to: INK, mix: way };
  return { from: INK, to: next.tone, mix: way - 1 };
}
