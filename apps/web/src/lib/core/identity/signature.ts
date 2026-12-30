import { contour, type Gesture, type Glyph } from './geometry';

type Beat = {
  from: Glyph;
  /** Index in `Finish.tones` while the symbol rests. It turns into the next
   * beat's color on the way. */
  tone: number;
  hold: number;
  move: number;
  path: (t: number) => string;
};

const { PI, SQRT1_2, sin, pow, exp } = Math;
/** `up` is `arrow` turned by 45 degrees and fitted to the same square again. */
const ARROW_X = 1 / (1.54 * SQRT1_2);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Leaves at once and settles slowly. */
const dart = (t: number) => 1 - pow(1 - t, 2.6);
/** Winds up, then arrives fast. */
const drop = (t: number) => pow(t, 2.2);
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
const bump = (t: number) => sin(PI * t);

function step(
  from: Glyph,
  to: Glyph,
  curve: (t: number) => number,
  move?: (t: number) => Gesture
) {
  return (t: number) => contour(from, to, curve(t), 0, move?.(t));
}

/** Every symbol spins while it turns into the next one, each by its own angle.
 * Between square and O the outline is squashed, but it never rests there.
 * No two steps take equally long. Times are in ms and multiples of 40, the step of every exported track. */
export const signature: Beat[] = [
  {
    from: 'r',
    tone: 0,
    hold: 560,
    move: 640,
    // The foot curls in and the letter rolls backwards onto its nose.
    path: step('r', 'triangle', smooth, (t) => ({
      turn: -1.5 * PI * swing(t),
    })),
  },
  {
    from: 'play',
    tone: 1,
    hold: 200,
    move: 600,
    // Play spins the long way round, grows a shaft and jumps.
    path: step('play', 'right', smooth, (t) => ({
      turn: 1.5 * PI * swing(t),
      lift: 9 * bump(t) * t,
    })),
  },
  {
    from: 'up',
    tone: 2,
    hold: 160,
    move: 560,
    // It whirls off and the shaft swings open into a square.
    path: step('arrow', 'square', drop, (t) => ({
      turn: PI / 4 + 1.25 * PI * dart(t),
      x: ARROW_X + (1 - ARROW_X) * dart(t),
      y: SQRT1_2 + (1 - SQRT1_2) * dart(t),
      lift: 6 * bump(t),
    })),
  },
  {
    from: 'square',
    tone: 3,
    hold: 160,
    move: 720,
    // The corners melt while it tumbles, then it wobbles into O.
    path: step('square', 'o', dart, (t) => ({
      turn: -PI * smooth(t),
      x: 1 - 0.3 * jelly(t, 2.5),
      y: 1 + 0.3 * jelly(t, 2.5),
    })),
  },
  {
    from: 'o',
    tone: 2,
    hold: 360,
    move: 520,
    // The ring is pinched at four points as it turns.
    path: step('o', 'x', smooth, (t) => ({
      turn: 0.75 * PI * dart(t),
      x: 1 - (1 - SQRT1_2) * smooth(t),
      y: 1 - (1 - SQRT1_2) * smooth(t),
    })),
  },
  {
    from: 'plus',
    tone: 1,
    hold: 120,
    move: 880,
    // One and an eighth turns, slow to start, past the end and back.
    path: step('plus', 'x', smooth, (t) => ({ turn: 2 * PI * swing(t) })),
  },
  {
    from: 'x',
    tone: 3,
    hold: 520,
    move: 680,
    // X looks the same after half a turn, so R can unwind out of it.
    path: step('x', 'r', smooth, (t) => ({ turn: PI * (swing(t) - 1) })),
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

/** The color runs ahead of the shape, so every symbol is seen in two. */
export function signatureTone(ms: number): Tone {
  const { beat, next, phase } = signatureAt(ms);
  return {
    from: beat.tone,
    to: next.tone,
    mix: smooth(Math.min(1, phase / 0.8)),
  };
}
