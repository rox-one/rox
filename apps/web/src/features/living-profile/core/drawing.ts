import type { Accuracy, AreaProgress, SourceProgress } from './profile';
import {
  PROFILE_AREAS,
  PROFILE_SOURCES,
  type ProfileArea,
  type ProfileSource,
} from './route';

/** Degrees an area takes around the twin and the sign. */
const SECTOR = 360 / PROFILE_AREAS.length;

/** The same numbers for the same seed, so a drawing never jumps. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type Point = readonly [x: number, y: number];

/** A point at `degrees` clockwise from the top. */
const polar = (center: number, radius: number, degrees: number): Point => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return [center + radius * Math.cos(angle), center + radius * Math.sin(angle)];
};

const at = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;

// ---------------------------------------------------------------------------
// The twin: how the person is, and how the app expected them to be.

export const TWIN_SIZE = 440;
const TWIN_LINES = 26;
/** The first lines around the empty middle belong to the person alone. */
const TWIN_EXPECTED_FROM = 8;
const TWIN_STEP = 2;

export type TwinLine = { d: string; opacity: number };
export type TwinDrawing = {
  actual: TwinLine[];
  actualEdge: string;
  /** Only where predictions were checked. */
  expected: TwinLine[];
  expectedEdge: string;
  /** Hairs between the two edges where the app was often wrong. */
  misses: TwinLine[];
  /** `lean` is the side a name leans out to: -1 left, 0 middle, 1 right. */
  labels: { area: ProfileArea; x: number; y: number; lean: number }[];
};

type Shares = readonly (number | undefined)[];

/** The share of wrong predictions at an angle, eased between two areas. */
function missAt(shares: Shares, degrees: number): number | undefined {
  const index = Math.floor(degrees / SECTOR) % shares.length;
  const part = (degrees % SECTOR) / SECTOR;
  const here = shares[index];
  const next = shares[(index + 1) % shares.length];
  const nearest = part < 0.5 ? here : next;
  if (nearest === undefined) return undefined;
  const ease = part * part * (3 - 2 * part);
  return (here ?? nearest) * (1 - ease) + (next ?? nearest) * ease;
}

export function drawTwin(
  accuracyOf: (area: ProfileArea) => Accuracy
): TwinDrawing {
  const center = TWIN_SIZE / 2;
  const shares: Shares = PROFILE_AREAS.map((area) => {
    const { hits, checked } = accuracyOf(area);
    return checked > 0 ? 1 - hits / checked : undefined;
  });
  const random = seeded(11);
  const waves = Array.from({ length: 7 }, () => ({
    phase: random() * 2 * Math.PI,
    height: 0.4 + random(),
  }));
  const wobble = (degrees: number, line: number) =>
    waves.reduce(
      (sum, { phase, height }, n) =>
        sum +
        height *
          Math.sin(
            ((n + 2) * degrees * Math.PI) / 180 + phase + line * 0.055 * (n + 1)
          ),
      0
    ) * 0.018;
  const radius = (degrees: number, line: number) =>
    TWIN_SIZE *
    (0.17 + 0.0108 * line) *
    (1 + wobble(degrees, line) * (1 + line * 0.05));
  const apart = (miss: number, line: number) =>
    TWIN_SIZE * 0.19 * miss * (line / TWIN_LINES) ** 1.5;

  const angles = Array.from(
    { length: 360 / TWIN_STEP },
    (_, n) => n * TWIN_STEP
  );
  const actualLine = (line: number) =>
    `M${angles.map((d) => at(polar(center, radius(d, line), d))).join('L')}Z`;
  const known = angles.map((degrees) => ({
    degrees,
    miss: missAt(shares, degrees),
  }));
  const whole = known.every(({ miss }) => miss !== undefined);
  const expectedLine = (line: number) => {
    let drawing = false;
    const path = known
      .map(({ degrees, miss }) => {
        if (miss === undefined) {
          drawing = false;
          return '';
        }
        const command = drawing ? 'L' : 'M';
        drawing = true;
        const r = radius(degrees, line) + apart(miss, line);
        return `${command}${at(polar(center, r, degrees))}`;
      })
      .join('');
    return whole ? `${path}Z` : path;
  };

  const last = TWIN_LINES - 1;
  const lines = Array.from({ length: TWIN_LINES }, (_, line) => line);
  return {
    actual: lines.map((line) => ({
      d: actualLine(line),
      opacity: 0.12 + 0.5 * (line / TWIN_LINES) ** 2,
    })),
    actualEdge: actualLine(last),
    expected: lines.slice(TWIN_EXPECTED_FROM).map((line) => ({
      d: expectedLine(line),
      opacity: 0.06 + 0.42 * (line / TWIN_LINES) ** 2,
    })),
    expectedEdge: expectedLine(last),
    misses: known.flatMap(({ degrees, miss }) => {
      if (miss === undefined || miss < 0.16) return [];
      const inner = radius(degrees, last);
      const from = polar(center, inner, degrees);
      const to = polar(center, inner + apart(miss, last), degrees);
      return [
        { d: `M${at(from)}L${at(to)}`, opacity: Math.min(0.75, miss * 1.7) },
      ];
    }),
    labels: PROFILE_AREAS.map((area, n) => {
      const angle = (n * SECTOR * Math.PI) / 180;
      // Names above, below and beside stand further out than the ones between,
      // so that neighbours keep different heights.
      const distance = 0.7 - 0.05 * Math.sin(2 * angle) ** 2;
      const [x, y] = polar(center, TWIN_SIZE * distance, n * SECTOR);
      return {
        area,
        x: x / TWIN_SIZE,
        y: y / TWIN_SIZE,
        lean: Math.sin(angle),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// The sign: a petal is an area, a line in it is one thing known.

export const SIGN_SIZE = 400;

/** One line: how long and how bright, both from 0 to 1. */
export type SignLine = { length: number; brightness: number };
export type SignPetal = {
  area: ProfileArea;
  lines: { d: string; opacity: number; tip?: Point }[];
};

export function drawSign(
  linesOf: (area: ProfileArea) => readonly SignLine[]
): SignPetal[] {
  const center = SIGN_SIZE / 2;
  const inner = SIGN_SIZE * 0.1;
  const outer = SIGN_SIZE * 0.47;

  return PROFILE_AREAS.map((area, n) => {
    const lines = linesOf(area);
    const random = seeded(n + 7);
    const middle = n * SECTOR;
    // A petal with few lines is narrow, so that it does not look like rays.
    const width = 13 * Math.min(1, 0.25 + lines.length / 14);
    return {
      area,
      lines: lines.map(({ length, brightness }, index) => {
        const side =
          lines.length === 1 ? 0 : (index / (lines.length - 1)) * 2 - 1;
        const spread = width * side;
        const reach =
          inner +
          (outer - inner) *
            (0.25 + 0.75 * length) *
            (1 - 0.42 * side * side) *
            (0.9 + 0.1 * random());
        const from = polar(
          center,
          inner * (0.6 + 0.35 * random()),
          middle + spread * 0.5
        );
        const bend = polar(center, reach * 0.55, middle + spread * 1.75);
        const tip = polar(center, reach, middle + spread * 0.62);
        return {
          d: `M${at(from)}Q${at(bend)} ${at(tip)}`,
          opacity: 0.3 + 0.6 * brightness,
          tip: brightness > 0.9 ? tip : undefined,
        };
      }),
    };
  });
}

/** Lines a petal gets where there is room for a few only. */
const SMALL_PETAL_LINES = 7;

/** The sign from counts alone, for the avatar: known without every fact. */
export function smallSignLines(progress: AreaProgress | undefined): SignLine[] {
  if (!progress || progress.facts === 0) return [];
  const count = Math.min(SMALL_PETAL_LINES, 1 + Math.floor(progress.facts / 3));
  return Array.from({ length: count }, () => ({
    length: progress.confidence / 100,
    brightness: 0.9,
  }));
}

// ---------------------------------------------------------------------------
// The rivers: from every source to the areas it tells about.

export type RiverNode<Id> = {
  id: Id;
  facts: number;
  top: number;
  height: number;
};
export type Rivers = {
  height: number;
  sources: RiverNode<ProfileSource>[];
  areas: RiverNode<ProfileArea>[];
  ribbons: {
    source: ProfileSource;
    area: ProfileArea;
    facts: number;
    d: string;
  }[];
};

/** Least height a node needs for its name. */
const NODE_LEAST = 30;
const NODE_GAP = 10;
/** Room shared by what the nodes hold. */
const FLOW = 260;
/** The drawing is stretched to the width it gets, its height is in pixels. */
export const RIVERS_WIDTH = 100;

function stack<Id>(
  items: readonly { id: Id; facts: number }[],
  height: number
): RiverNode<Id>[] {
  const total = items.reduce((sum, item) => sum + item.facts, 0);
  const room =
    height - items.length * NODE_LEAST - (items.length - 1) * NODE_GAP;
  let top = 0;
  return items.map((item) => {
    const own = {
      ...item,
      top,
      height: NODE_LEAST + (total > 0 ? (item.facts / total) * room : 0),
    };
    top += own.height + NODE_GAP;
    return own;
  });
}

export function drawRivers(sources: readonly SourceProgress[]): Rivers {
  const height =
    PROFILE_AREAS.length * NODE_LEAST +
    (PROFILE_AREAS.length - 1) * NODE_GAP +
    FLOW;
  const progress = new Map(sources.map((source) => [source.source, source]));
  const given = (source: ProfileSource, area: ProfileArea) =>
    progress.get(source)?.areas.find((share) => share.area === area)?.facts ??
    0;

  const left = stack(
    PROFILE_SOURCES.map((id) => ({
      id,
      facts: PROFILE_AREAS.reduce((sum, area) => sum + given(id, area), 0),
    })),
    height
  );
  const right = stack(
    PROFILE_AREAS.map((id) => ({
      id,
      facts: PROFILE_SOURCES.reduce((sum, from) => sum + given(from, id), 0),
    })),
    height
  );

  const leaves = new Map(left.map((node) => [node.id, node.top]));
  const enters = new Map(right.map((node) => [node.id, node.top]));
  const ribbons = left.flatMap((from) =>
    right.flatMap((to) => {
      const facts = given(from.id, to.id);
      if (facts === 0) return [];
      const thickLeft = (facts / from.facts) * from.height;
      const thickRight = (facts / to.facts) * to.height;
      const y0 = leaves.get(from.id) ?? 0;
      const y1 = enters.get(to.id) ?? 0;
      leaves.set(from.id, y0 + thickLeft);
      enters.set(to.id, y1 + thickRight);
      const half = RIVERS_WIDTH / 2;
      const d = [
        `M0 ${y0.toFixed(1)}`,
        `C${half} ${y0.toFixed(1)} ${half} ${y1.toFixed(1)} ${RIVERS_WIDTH} ${y1.toFixed(1)}`,
        `V${(y1 + thickRight).toFixed(1)}`,
        `C${half} ${(y1 + thickRight).toFixed(1)} ${half} ${(y0 + thickLeft).toFixed(1)} 0 ${(y0 + thickLeft).toFixed(1)}Z`,
      ].join('');
      return [{ source: from.id, area: to.id, facts, d }];
    })
  );
  return { height, sources: left, areas: right, ribbons };
}
