import { drawInk, type Gesture, gesture } from './geometry';

// The four outlines the logo turns through, each built as one figure whose
// measures change. Blending the control points of two finished letters instead
// knots the line halfway: here every frame is a shape a hand could draw.
type Point = [x: number, y: number];
/** Two cubics, seven points, as everywhere in the mark. */
type Stroke = Point[];

const { PI, SQRT1_2, sin, cos, tan } = Math;
/** Half the height of a letter's center line, in tile units. */
const HALF = 23.4;
/** R is drawn a little narrower than O and X. */
const R_HALF = 20.9;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
/** The share of `t` between `from` and `to`, eased. */
const during = (t: number, from: number, to: number) =>
  ease((t - from) / (to - from));

const line = ([a, b]: Point, [c, d]: Point): Point[] => [
  [a, b],
  [mix(a, c, 1 / 3), mix(b, d, 1 / 3)],
  [mix(a, c, 2 / 3), mix(b, d, 2 / 3)],
  [c, d],
];
/** A quarter corner from `a` to `c` around `b`; `pull` 0.5523 is a circle. */
const corner = (a: Point, b: Point, c: Point, pull: number): Point[] => [
  a,
  [mix(a[0], b[0], pull), mix(a[1], b[1], pull)],
  [mix(c[0], b[0], pull), mix(c[1], b[1], pull)],
  c,
];
const join = (a: Point[], b: Point[]): Stroke => [...a, ...b.slice(1)];
const CIRCLE = 0.5523;
/** The rounded square's corners are a little fuller than a circle's. */
const SQUARE = { radius: 0.46, pull: 0.62 };
const R = { shoulder: 0.3, bowl: 0.555, waist: 0.11, knee: 0.085 };

/** Every outline has five strokes, or SVG could not animate between frames. */
export const STROKES = 5;

function draw(strokes: Stroke[], half: number, move: Gesture = {}) {
  const all = [...strokes];
  // A spare stroke rests as a dot inside the line that is already there.
  while (all.length < STROKES) all.push(Array(7).fill(strokes[0][0]));
  const vec = all.flat().flatMap(([x, y]) => [50 + x * half, 50 + y * HALF]);
  return drawInk(gesture(vec, move));
}

const quarter = ([x, y]: Point, turns: number): Point =>
  [
    [x, y],
    [-y, x],
    [-x, -y],
    [y, -x],
  ][turns] as Point;
const fourTimes = (stroke: Stroke) =>
  [0, 1, 2, 3].map((n) => stroke.map((p) => quarter(p, n)));

/** The waist of R sinks to the ground and becomes the lower edge. Both feet are
 * drawn in before it lands, so no stub is left at the corners. */
export function rToSquare(t: number, move?: Gesture) {
  const u = clamp(t);
  const shoulder = mix(R.shoulder, SQUARE.radius, u);
  const radius = mix(R.bowl, SQUARE.radius, u);
  const pull = mix(CIRCLE, SQUARE.pull, u);
  const waist = mix(R.waist, 1, u);
  const heel = SQUARE.radius * during(u, 0.3, 0.75);
  const right = 1 - radius;
  const knee: Point = [mix(R.knee, right, u), waist];
  const leg = 1 - during(u, 0, 0.72);
  return draw(
    [
      join(
        corner([-1 + shoulder, -1], [-1, -1], [-1, -1 + shoulder], pull),
        line([-1, -1 + shoulder], [-1, waist - heel + (1 - R.waist) * leg])
      ),
      join(
        line([-1 + shoulder, -1], [right, -1]),
        corner([right, -1], [1, -1], [1, -1 + radius], pull)
      ),
      join(
        line([1, -1 + radius], [1, waist - radius]),
        corner([1, waist - radius], [1, waist], [right, waist], pull)
      ),
      join(
        corner([-1, waist - heel], [-1, waist], [-1 + heel, waist], pull),
        line([-1 + heel, waist], [right, waist])
      ),
      join(
        line(knee, knee),
        line(knee, [
          knee[0] + (1 - R.knee) * leg,
          knee[1] + (1 - R.waist) * leg,
        ])
      ),
    ],
    mix(R_HALF, HALF, u),
    move
  );
}

/** The corners of the square grow until they meet as a ring. */
export function squareToO(t: number, move?: Gesture) {
  const r = mix(SQUARE.radius, 1, clamp(t));
  const pull = mix(SQUARE.pull, CIRCLE, clamp(t));
  return draw(
    fourTimes(
      join(
        line([-1 + r, -1], [1 - r, -1]),
        corner([1 - r, -1], [1, -1], [1, -1 + r], pull)
      )
    ),
    HALF,
    move
  );
}

/** The ring draws its four sides in: diamond, star, plus. */
export function oToPlus(t: number, move?: Gesture) {
  const u = clamp(t);
  const m = SQRT1_2 * (1 - u);
  const handle = (4 / 3) * tan(PI / 16) * (1 - u);
  const d = handle * SQRT1_2;
  return draw(
    fourTimes([
      [0, -1],
      [handle, -1 + u / 3],
      [m - d, -m - d],
      [m, -m],
      [m + d, -m + d],
      [1 - u / 3, -handle],
      [1, 0],
    ]),
    HALF,
    move
  );
}

/** The left half of X straightens into the stem and leaves a crossbar behind.
 * Its upper right arm then curls over, as a hand writes R, and closes the bowl. */
export function xToR(t: number, move?: Gesture) {
  const stem = during(t, 0, 0.62);
  const curl = during(t, 0.08, 0.94);
  const reach = during(t, 0.4, 1);
  const waist = R.waist * stem;
  const joint: Point = [-stem, waist];
  const knee: Point = [R.knee * stem, waist];
  const shoulder = R.shoulder * during(t, 0.76, 1);

  // The arm keeps one bend of 180 degrees at most between two straight ends.
  const straight = [0.445 - R.knee, PI * R.bowl, 2 - R.shoulder - R.bowl];
  const full = straight[0] + straight[1] + straight[2];
  const long = mix(Math.SQRT2, full, reach) / full;
  const bend = PI * curl;
  let heading = mix(-PI / 4, 0, curl);
  let at = knee;
  const ahead = (length: number) => {
    const from = at;
    at = [from[0] + cos(heading) * length, from[1] + sin(heading) * length];
    return line(from, at);
  };
  const turn = (length: number, angle: number): Point[] => {
    const h =
      angle < 1e-4 ? length / 3 : (4 / 3) * tan(angle / 4) * (length / angle);
    const chord = angle < 1e-4 ? length : (2 * length * sin(angle / 2)) / angle;
    const from = at;
    const a: Point = [from[0] + cos(heading) * h, from[1] + sin(heading) * h];
    const middle = heading - angle / 2;
    at = [from[0] + cos(middle) * chord, from[1] + sin(middle) * chord];
    heading -= angle;
    return [from, a, [at[0] - cos(heading) * h, at[1] - sin(heading) * h], at];
  };
  const arm = [
    ahead(straight[0] * long),
    turn((straight[1] / 2) * long, bend / 2),
    turn((straight[1] / 2) * long, bend / 2),
    ahead(straight[2] * long),
  ];
  return draw(
    [
      join(
        corner([-1 + shoulder, -1], [-1, -1], [-1, -1 + shoulder], CIRCLE),
        line([-1, -1 + shoulder], joint)
      ),
      join(arm[0], arm[1]),
      join(arm[2], arm[3]),
      join(line([-1, 1], joint), line(joint, knee)),
      join(line(knee, knee), line(knee, [1, 1])),
    ],
    mix(HALF, R_HALF, ease(t)),
    move
  );
}

/** Two bars, from upright to diagonal. The arms reach further on the diagonal. */
export function plusToX(t: number, move: Gesture = {}) {
  const arm = mix(1, Math.SQRT2, ease(t));
  return draw(
    fourTimes(join(line([0, -arm], [0, 0]), line([0, 0], [arm, 0]))),
    HALF,
    { ...move, turn: (move.turn ?? 0) + (PI / 4) * ease(t) }
  );
}
