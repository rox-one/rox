/** The mark: four equal quarter discs in a square. They never move or change
 * shape, they only turn in place, and their turns spell R, O and X. */

/** Side of one quarter and the gap between two, in a 100-unit tile. */
export const side = 26;
const GAP = 2;
const START = (100 - 2 * side - GAP) / 2;
const [near, far] = [START + side / 2, START + side * 1.5 + GAP];

/** Centers of the quarters: top left, top right, bottom left, bottom right. */
export const centers = [
  [near, near],
  [far, near],
  [near, far],
  [far, far],
] as const;

/** Which color each quarter has, in the order of `centers`: the left column is
 * the stem of R, the top right its bowl, the bottom right its leg. Each keeps
 * its own color while the letters change: see `Finish.tones`. */
export const partOf = [0, 1, 0, 2] as const;

/** One value per part: the stem, the bowl and the leg. */
export type Parts<T = string> = readonly [stem: T, bowl: T, leg: T];

/** One value per quarter, in the order of `centers`. */
export type Turns = [number, number, number, number];

/** Quarter turns clockwise. At 0 the right-angled corner points to the top left. */
export const letters: Turns[] = [
  [0, 3, 3, 3], // R
  [2, 3, 1, 0], // O
  [0, 1, 3, 2], // X
];

const wrap = (n: number) => ((n % 4) + 4) % 4;

/** Always forward: a quarter that looks the same in both letters turns fully. */
export const steps = letters.map(
  (from, i) =>
    from.map(
      (turn, q) => wrap(letters[(i + 1) % letters.length][q] - turn) || 4
    ) as Turns
);

/** Where each letter starts, counted without going back to zero. */
export const starts = letters.map(
  (_, i) =>
    letters[0].map(
      (turn, q) => turn + steps.slice(0, i).reduce((n, step) => n + step[q], 0)
    ) as Turns
);

/** How long a letter rests and how long it takes to become the next, in ms.
 * Multiples of 40, the step of the packs for the Dock and the tray. */
export type Tempo = { hold: number; move: number };
export const calm: Tempo = { hold: 920, move: 1760 };
/** A loader rests only long enough to be read. */
export const busy: Tempo = { hold: 200, move: 1040 };

export const loopMs = ({ hold, move }: Tempo) => (hold + move) * letters.length;
export const signatureMs = loopMs(calm);

/** The quarters leave one after another, so the turn runs through the mark. */
const LAG = 0.15;
const SPAN = 1 + LAG * (centers.length - 1);

/** The part of a letter's move in which one quarter turns. */
export const windowOf = (quarter: number) =>
  [(LAG * quarter) / SPAN, (1 + LAG * quarter) / SPAN] as const;

const ease = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (2 - 2 * t) ** 5 / 2);

/** The letter on screen, its rest still to come and how far its move is. */
export function letterAt(ms: number, { hold, move }: Tempo = calm) {
  const t = ms % loopMs({ hold, move });
  const index = Math.floor(t / (hold + move));
  const since = t - index * (hold + move);
  return {
    index,
    rest: hold - since,
    phase: Math.max(0, since - hold) / move,
  };
}

export function turnsAt(ms: number, tempo: Tempo = calm): Turns {
  const { index, phase } = letterAt(ms, tempo);
  return starts[index].map((turn, q) => {
    const [from, to] = windowOf(q);
    const t = Math.min(1, Math.max(0, (phase - from) / (to - from)));
    return turn + steps[index][q] * ease(t);
  }) as Turns;
}

function quarter(index: number, turns: number) {
  const angle = (turns * Math.PI) / 2;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [cx, cy] = centers[index];
  const half = side / 2;
  const at = (x: number, y: number) =>
    `${+(cx + x * cos - y * sin).toFixed(2)} ${+(cy + x * sin + y * cos).toFixed(2)}`;
  return `M${at(-half, -half)}L${at(half, -half)}A${side} ${side} 0 0 1 ${at(-half, half)}Z`;
}

/** Filled outlines of the stem, the bowl and the leg, one for each color. */
export function outlines(turns: Turns): Parts {
  const [top, bowl, bottom, leg] = turns.map((turn, q) => quarter(q, turn));
  return [top + bottom, bowl, leg];
}
