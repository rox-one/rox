import { cn } from '@ui';
import { For, Match, Show, Switch } from 'solid-js';
import type {
  SidebarActiveGlyph,
  SidebarIsometricLook,
} from './use-sidebar-prefs';

type Point2D = readonly [number, number];
type Point3D = readonly [number, number, number];

type FaceTone =
  | 'top'
  | 'topAlt'
  | 'left'
  | 'right'
  | 'detail'
  | 'detailStrong'
  | 'none';

type IsoShape =
  | {
      readonly kind: 'polygon';
      readonly points: string;
      readonly tone: FaceTone;
      readonly stroke?: boolean;
    }
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly tone: FaceTone;
      readonly stroke?: boolean;
      readonly strokeWidth?: number;
      readonly isHighlight?: boolean;
    }
  | {
      readonly kind: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly tone: FaceTone;
      readonly stroke?: boolean;
    }
  | {
      readonly kind: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly tone: FaceTone;
      readonly stroke?: boolean;
    };

type IsoShadow = {
  readonly cx?: number;
  readonly cy?: number;
  readonly rx: number;
  readonly ry: number;
};

export type IsometricGlyphDef = {
  readonly shadow?: IsoShadow;
  readonly shapes: readonly IsoShape[];
};

const CX = 12;
const CY = 12.2;
const UX = 0.866;
const UY = 0.47;

const round = (value: number): number => Math.round(value * 100) / 100;

/** Project a 3D isometric point `(u, v, z)` into the 24×24 SVG viewport. */
function iso(u: number, v: number, z = 0): Point2D {
  return [round(CX + (u - v) * UX), round(CY + (u + v) * UY - z)];
}

function pts(points: readonly Point3D[]): string {
  return points
    .map(([u, v, z]) => {
      const [x, y] = iso(u, v, z);
      return `${x},${y}`;
    })
    .join(' ');
}

function pathOf(points: readonly Point3D[], closed = false): string {
  const [first, ...rest] = points;
  const [fx, fy] = iso(first[0], first[1], first[2]);
  const segments = rest.map(([u, v, z]) => {
    const [x, y] = iso(u, v, z);
    return `L${x} ${y}`;
  });
  return `M${fx} ${fy}${segments.join('')}${closed ? 'Z' : ''}`;
}

function poly(
  points: readonly Point3D[],
  tone: FaceTone,
  stroke = true
): IsoShape {
  return { kind: 'polygon', points: pts(points), tone, stroke };
}

function line(
  points: readonly Point3D[],
  options: {
    tone?: FaceTone;
    stroke?: boolean;
    strokeWidth?: number;
    isHighlight?: boolean;
  } = {}
): IsoShape {
  return {
    kind: 'path',
    d: pathOf(points),
    tone: options.tone ?? 'none',
    stroke: options.stroke ?? true,
    strokeWidth: options.strokeWidth,
    isHighlight: options.isHighlight,
  };
}

function ridge(points: readonly Point3D[]): IsoShape {
  return line(points, { isHighlight: true, stroke: true, strokeWidth: 0.7 });
}

function dot3D(
  u: number,
  v: number,
  z: number,
  r: number,
  tone: FaceTone,
  stroke = false
): IsoShape {
  const [cx, cy] = iso(u, v, z);
  return { kind: 'circle', cx, cy, r, tone, stroke };
}

function ellipse3D(
  u: number,
  v: number,
  z: number,
  rx: number,
  ry: number,
  tone: FaceTone,
  stroke = true
): IsoShape {
  const [cx, cy] = iso(u, v, z);
  return { kind: 'ellipse', cx, cy, rx, ry, tone, stroke };
}

/** Build a painter-ordered 3D isometric box (left, right, top, crisp ridge). */
function box(
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  z0: number,
  z1: number,
  options: {
    topTone?: FaceTone;
    leftTone?: FaceTone;
    rightTone?: FaceTone;
    stroke?: boolean;
    highlight?: boolean;
  } = {}
): IsoShape[] {
  const stroke = options.stroke ?? true;
  const shapes: IsoShape[] = [
    poly(
      [
        [u0, v1, z1],
        [u1, v1, z1],
        [u1, v1, z0],
        [u0, v1, z0],
      ],
      options.leftTone ?? 'left',
      stroke
    ),
    poly(
      [
        [u1, v0, z1],
        [u1, v1, z1],
        [u1, v1, z0],
        [u1, v0, z0],
      ],
      options.rightTone ?? 'right',
      stroke
    ),
    poly(
      [
        [u0, v0, z1],
        [u1, v0, z1],
        [u1, v1, z1],
        [u0, v1, z1],
      ],
      options.topTone ?? 'top',
      stroke
    ),
  ];
  if (options.highlight !== false) {
    shapes.push(
      ridge([
        [u0, v1, z1],
        [u1, v1, z1],
        [u1, v0, z1],
      ])
    );
  }
  return shapes;
}

/** Build an upright isometric cylinder drum centered at `(u, v)`. */
function cylinder(
  u: number,
  v: number,
  z0: number,
  z1: number,
  radius: number,
  options: {
    topTone?: FaceTone;
    bodyTone?: FaceTone;
    highlight?: boolean;
  } = {}
): IsoShape[] {
  const rx = round(radius * 1.2);
  const ry = round(radius * 0.58);
  const [cx, yTop] = iso(u, v, z1);
  const [, yBot] = iso(u, v, z0);
  const dBody = `M${round(cx - rx)} ${yTop}V${yBot}A${rx} ${ry} 0 0 0 ${round(cx + rx)} ${yBot}V${yTop}Z`;
  const dRightShade = `M${cx} ${round(yTop + ry)}V${round(yBot + ry)}A${rx} ${ry} 0 0 0 ${round(cx + rx)} ${yBot}V${yTop}A${rx} ${ry} 0 0 1 ${cx} ${round(yTop + ry)}Z`;
  const dHighlight = `M${round(cx - rx * 0.8)} ${round(yTop + ry * 0.5)}A${rx} ${ry} 0 0 0 ${round(cx + rx * 0.2)} ${round(yTop + ry * 0.96)}`;
  const shapes: IsoShape[] = [
    { kind: 'path', d: dBody, tone: options.bodyTone ?? 'left', stroke: true },
    { kind: 'path', d: dRightShade, tone: 'right', stroke: false },
    {
      kind: 'ellipse',
      cx,
      cy: yTop,
      rx,
      ry,
      tone: options.topTone ?? 'top',
      stroke: true,
    },
  ];
  if (options.highlight !== false) {
    shapes.push({
      kind: 'path',
      d: dHighlight,
      tone: 'none',
      stroke: true,
      strokeWidth: 0.7,
      isHighlight: true,
    });
  }
  return shapes;
}

const DEFAULT_SHADOW: IsoShadow = { cy: 20.6, rx: 6.8, ry: 2.0 };
const WIDE_SHADOW: IsoShadow = { cy: 20.5, rx: 7.8, ry: 2.1 };
const COMPACT_SHADOW: IsoShadow = { cy: 20.4, rx: 5.8, ry: 1.8 };

/**
 * Original 24×24 3D isometric miniature catalog covering every Rox navigation
 * surface and entity icon type.
 */
const CANONICAL_GLYPHS = {
  home: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.6, 3.6, -4.4, 0.8),
      // Pitched gable roof slopes
      poly(
        [
          [-4.9, 0, 4.8],
          [4.9, 0, 4.8],
          [4.9, 4.5, 0.5],
          [-4.9, 4.5, 0.5],
        ],
        'topAlt'
      ),
      poly(
        [
          [-4.9, -4.5, 0.5],
          [4.9, -4.5, 0.5],
          [4.9, 0, 4.8],
          [-4.9, 0, 4.8],
        ],
        'top'
      ),
      poly(
        [
          [4.9, -4.5, 0.5],
          [4.9, 0, 4.8],
          [4.9, 4.5, 0.5],
          [4.2, 3.6, 0.2],
          [4.2, -3.6, 0.2],
        ],
        'right'
      ),
      ridge([
        [-4.9, 0, 4.8],
        [4.9, 0, 4.8],
      ]),
      // Door on right wall and window on left wall
      poly(
        [
          [4.2, -1.2, -4.3],
          [4.2, 1.2, -4.3],
          [4.2, 1.2, -1.3],
          [4.2, -1.2, -1.3],
        ],
        'detailStrong',
        false
      ),
      poly(
        [
          [-1.5, 3.6, -1.6],
          [1.5, 3.6, -1.6],
          [1.5, 3.6, 0.1],
          [-1.5, 3.6, 0.1],
        ],
        'detail',
        false
      ),
    ],
  },

  'for-you': {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-4.0, 4.0, -4.0, 4.0, -4.2, -2.5, { topTone: 'top' }),
      // Floating faceted diamond crystal
      poly(
        [
          [0, 0, 5.4],
          [-3.2, 0, 1.4],
          [0, 3.2, 1.4],
        ],
        'top'
      ),
      poly(
        [
          [0, 0, 5.4],
          [0, 3.2, 1.4],
          [3.2, 0, 1.4],
        ],
        'topAlt'
      ),
      poly(
        [
          [-3.2, 0, 1.4],
          [0, 3.2, 1.4],
          [0, 0, -1.6],
        ],
        'left'
      ),
      poly(
        [
          [0, 3.2, 1.4],
          [3.2, 0, 1.4],
          [0, 0, -1.6],
        ],
        'right'
      ),
      dot3D(3.8, -1.8, 4.4, 0.9, 'detail', true),
    ],
  },

  notifications: {
    shadow: COMPACT_SHADOW,
    shapes: [
      // Bell base rim
      ...cylinder(0, 0, -3.4, -2.0, 4.1, {
        topTone: 'topAlt',
        bodyTone: 'left',
      }),
      // Bell dome
      {
        kind: 'path',
        d: 'M7.5 14.3C7.5 10.2 9.4 7.0 12 6.6C14.6 7.0 16.5 10.2 16.5 14.3Z',
        tone: 'top',
        stroke: true,
      },
      {
        kind: 'path',
        d: 'M12 6.6C14.6 7.0 16.5 10.2 16.5 14.3H12Z',
        tone: 'right',
        stroke: false,
      },
      // Crown handle & clapper
      dot3D(0, 0, 5.8, 1.15, 'topAlt', true),
      dot3D(0, 0, -4.3, 1.25, 'detailStrong', true),
      // Active alert pip
      {
        kind: 'circle',
        cx: 16.9,
        cy: 7.4,
        r: 2.0,
        tone: 'detailStrong',
        stroke: true,
      },
    ],
  },

  feed: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.6, 3.6, -4.2, -2.8, { topTone: 'topAlt' }),
      ...box(-4.2, 4.2, -3.6, 3.6, -1.5, -0.1, { topTone: 'topAlt' }),
      ...box(-4.2, 4.2, -3.6, 3.6, 1.2, 2.7, { topTone: 'top' }),
      line(
        [
          [-2.6, -1.5, 2.75],
          [2.0, -1.5, 2.75],
        ],
        { strokeWidth: 1.05 }
      ),
      line(
        [
          [-2.6, 0.3, 2.75],
          [1.2, 0.3, 2.75],
        ],
        { strokeWidth: 0.9 }
      ),
      line(
        [
          [-2.6, 2.0, 2.75],
          [0.2, 2.0, 2.75],
        ],
        { strokeWidth: 0.9 }
      ),
    ],
  },

  documents: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.5, 2.8, -4.1, 3.2, -3.6, -2.3, { topTone: 'topAlt' }),
      ...box(-2.8, 4.5, -2.8, 4.4, -1.4, 0.2, { topTone: 'top' }),
      poly(
        [
          [2.2, -2.8, 0.25],
          [4.5, -2.8, 0.25],
          [4.5, -0.6, 0.25],
        ],
        'detailStrong'
      ),
      line(
        [
          [-1.3, -0.8, 0.25],
          [1.9, -0.8, 0.25],
        ],
        { strokeWidth: 0.95 }
      ),
      line(
        [
          [-1.3, 1.1, 0.25],
          [2.6, 1.1, 0.25],
        ],
        { strokeWidth: 0.95 }
      ),
      line(
        [
          [-1.3, 2.8, 0.25],
          [1.4, 2.8, 0.25],
        ],
        { strokeWidth: 0.95 }
      ),
    ],
  },

  drive: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-5.0, 5.0, -3.6, 3.6, -3.8, -1.6, { topTone: 'topAlt' }),
      ...box(-5.0, 5.0, -3.6, 3.6, -0.8, 1.4, { topTone: 'top' }),
      poly(
        [
          [-3.0, -2.2, 1.45],
          [3.0, -2.2, 1.45],
          [3.0, 1.6, 1.45],
          [-3.0, 1.6, 1.45],
        ],
        'detail',
        false
      ),
      // Drive bay indicator lights
      dot3D(-2.6, 3.6, -2.7, 0.65, 'detailStrong', false),
      dot3D(-2.6, 3.6, 0.3, 0.65, 'detail', false),
    ],
  },

  folder: {
    shadow: WIDE_SHADOW,
    shapes: [
      // Back tab wall
      ...box(-4.8, 0.2, -3.8, -2.6, -3.2, 4.4, { topTone: 'topAlt' }),
      ...box(-4.8, 4.8, -3.6, -2.1, -3.2, 2.8, { topTone: 'topAlt' }),
      // Peeking document sheet inside pocket
      ...box(-3.5, 3.5, -1.9, -0.5, -2.2, 3.2, {
        topTone: 'detail',
        leftTone: 'detail',
        rightTone: 'topAlt',
      }),
      // Front leaf
      ...box(-4.8, 4.8, -0.3, 3.2, -3.2, 1.8, { topTone: 'top' }),
    ],
  },

  kb: {
    shadow: WIDE_SHADOW,
    shapes: [
      // Base shelf slab
      ...box(-5.2, 5.2, -3.6, 3.6, -4.4, -3.1, { topTone: 'topAlt' }),
      // Three standing isometric volumes
      ...box(-4.3, -1.8, -2.8, 2.6, -3.1, 3.4, { topTone: 'top' }),
      ...box(-1.3, 1.3, -2.8, 2.6, -3.1, 4.6, {
        topTone: 'topAlt',
        leftTone: 'right',
      }),
      ...box(1.8, 4.3, -2.8, 2.6, -3.1, 2.7, { topTone: 'top' }),
      line(
        [
          [-3.1, 2.65, 1.5],
          [-3.1, 2.65, -1.3],
        ],
        { strokeWidth: 0.75, isHighlight: true }
      ),
      line(
        [
          [0.0, 2.65, 2.7],
          [0.0, 2.65, -1.3],
        ],
        { strokeWidth: 0.75, isHighlight: true }
      ),
    ],
  },

  mail: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-5.0, 5.0, -3.4, 3.4, -2.4, 1.8, { topTone: 'top' }),
      // Crisp envelope V-flap crease on top surface
      poly(
        [
          [-5.0, -3.4, 1.85],
          [5.0, -3.4, 1.85],
          [0.0, 1.2, 1.85],
        ],
        'topAlt'
      ),
      line([
        [-5.0, 3.4, 1.85],
        [-1.3, -0.1, 1.85],
      ]),
      line([
        [5.0, 3.4, 1.85],
        [1.3, -0.1, 1.85],
      ]),
      dot3D(0.0, 1.2, 1.95, 1.05, 'detailStrong', true),
    ],
  },

  channels: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.8, 3.4, -1.6, 2.6, { topTone: 'top' }),
      // Chat bubble tail prism
      poly(
        [
          [-2.8, 3.4, -1.6],
          [-0.4, 3.4, -1.6],
          [-3.2, 5.6, -2.8],
        ],
        'left'
      ),
      poly(
        [
          [-0.4, 3.4, -1.6],
          [-0.4, 3.4, 0.2],
          [-3.2, 5.6, -2.8],
        ],
        'right'
      ),
      // Raised message pips
      dot3D(-2.0, -0.2, 2.65, 0.85, 'detailStrong', false),
      dot3D(0.1, -0.2, 2.65, 0.85, 'detailStrong', false),
      dot3D(2.2, -0.2, 2.65, 0.85, 'detailStrong', false),
    ],
  },

  channel_message: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-4.4, 4.4, -3.2, 2.8, -1.6, 2.2, { topTone: 'top' }),
      poly(
        [
          [-2.2, 2.8, -1.6],
          [-0.2, 2.8, -1.6],
          [-2.6, 4.8, -2.6],
        ],
        'left'
      ),
      line(
        [
          [-2.6, -0.9, 2.25],
          [2.4, -0.9, 2.25],
        ],
        { strokeWidth: 1.0 }
      ),
      line(
        [
          [-2.6, 0.9, 2.25],
          [1.0, 0.9, 2.25],
        ],
        { strokeWidth: 1.0 }
      ),
    ],
  },

  channel_thread: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 2.6, -4.0, 1.4, -1.0, 2.6, { topTone: 'topAlt' }),
      line(
        [
          [-3.4, -1.8, 2.65],
          [1.0, -1.8, 2.65],
        ],
        { strokeWidth: 0.9 }
      ),
      ...box(-1.6, 4.8, -0.6, 4.0, -3.2, 0.4, { topTone: 'top' }),
      line(
        [
          [-0.2, 1.4, 0.45],
          [3.2, 1.4, 0.45],
        ],
        { strokeWidth: 0.9 }
      ),
    ],
  },

  tasks: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.4, 4.4, -3.8, 3.8, -2.6, 0.4, { topTone: 'top' }),
      // Top clip bar
      ...box(-2.1, 2.1, -4.4, -2.8, 0.4, 1.6, { topTone: 'topAlt' }),
      // Raised 3D check mark bar
      line(
        [
          [-2.0, 0.2, 2.0],
          [-0.4, 1.8, 0.7],
          [2.8, -1.4, 2.6],
        ],
        { strokeWidth: 1.75 }
      ),
      // Task rows
      line(
        [
          [-2.4, 2.3, 0.48],
          [2.2, 2.3, 0.48],
        ],
        { strokeWidth: 0.85 }
      ),
    ],
  },

  calendar: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.6, 4.6, -4.0, 4.0, -2.8, 1.4, { topTone: 'top' }),
      // Header band
      ...box(-4.6, 4.6, -4.0, -1.6, 1.4, 2.3, { topTone: 'topAlt' }),
      // Binding pegs
      ...cylinder(-2.2, -3.2, 2.3, 3.8, 0.75, { topTone: 'detailStrong' }),
      ...cylinder(2.2, -3.2, 2.3, 3.8, 0.75, { topTone: 'detailStrong' }),
      // Date cells
      ...box(-3.0, -0.7, -0.4, 1.8, 1.4, 2.0, {
        topTone: 'detail',
        highlight: false,
      }),
      ...box(0.7, 3.0, -0.4, 1.8, 1.4, 2.0, {
        topTone: 'detailStrong',
        highlight: false,
      }),
    ],
  },

  passwords: {
    shadow: COMPACT_SHADOW,
    shapes: [
      // Isometric shackle arch
      {
        kind: 'path',
        d: 'M8.5 11.2V7.6C8.5 5.2 10.1 3.7 12 3.7C13.9 3.7 15.5 5.2 15.5 7.6V11.2',
        tone: 'none',
        stroke: true,
        strokeWidth: 2.3,
      },
      {
        kind: 'path',
        d: 'M8.5 10.6V7.6C8.5 5.5 9.9 4.2 11.7 4.0',
        tone: 'none',
        stroke: true,
        strokeWidth: 0.7,
        isHighlight: true,
      },
      ...box(-4.2, 4.2, -2.8, 2.8, -4.4, 1.2, { topTone: 'top' }),
      // Keyhole recess on right face
      dot3D(4.2, 0.0, -1.2, 1.05, 'detailStrong', false),
      line(
        [
          [4.2, 0.0, -1.4],
          [4.2, 0.0, -3.2],
        ],
        { strokeWidth: 1.0 }
      ),
    ],
  },

  extensions: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.6, 0.4, -3.4, 1.6, -2.8, 1.0, { topTone: 'top' }),
      ...cylinder(-2.1, -0.9, 1.0, 2.5, 1.2, { topTone: 'topAlt' }),
      ...box(-0.6, 4.6, -1.6, 3.6, -2.8, 1.0, { topTone: 'topAlt' }),
      ...cylinder(2.0, 1.0, 1.0, 2.5, 1.2, { topTone: 'detail' }),
    ],
  },

  agents: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -4.2, 4.2, -4.5, -3.1, { topTone: 'topAlt' }),
      // Octahedron AI core
      poly(
        [
          [0, 0, 5.5],
          [-3.8, 0, 1.1],
          [0, 3.8, 1.1],
        ],
        'top'
      ),
      poly(
        [
          [0, 0, 5.5],
          [0, 3.8, 1.1],
          [3.8, 0, 1.1],
        ],
        'topAlt'
      ),
      poly(
        [
          [-3.8, 0, 1.1],
          [0, 3.8, 1.1],
          [0, 0, -2.4],
        ],
        'left'
      ),
      poly(
        [
          [0, 3.8, 1.1],
          [3.8, 0, 1.1],
          [0, 0, -2.4],
        ],
        'right'
      ),
      dot3D(-4.6, -1.8, 3.6, 1.05, 'detailStrong', true),
      dot3D(4.6, -0.6, 2.2, 0.85, 'detail', true),
    ],
  },

  agent_session: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.6, 3.6, -3.4, 1.2, { topTone: 'top' }),
      poly(
        [
          [0, -2.4, 2.4],
          [2.4, 0, 2.4],
          [0, 2.4, 2.4],
          [-2.4, 0, 2.4],
        ],
        'detailStrong'
      ),
      dot3D(0, 0, 3.6, 0.95, 'detail', true),
    ],
  },

  ai: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-3.8, 3.8, -3.8, 3.8, -4.2, -2.9, { topTone: 'topAlt' }),
      // 4-point isometric sparkle prism
      {
        kind: 'path',
        d: 'M12 3.2L14.2 9.4L20.4 11.4L14.2 13.4L12 19.6L9.8 13.4L3.6 11.4L9.8 9.4Z',
        tone: 'top',
        stroke: true,
      },
      {
        kind: 'path',
        d: 'M12 3.2L14.2 9.4L20.4 11.4L14.2 13.4L12 19.6Z',
        tone: 'right',
        stroke: false,
      },
      dot3D(3.8, -3.6, 4.8, 0.95, 'detail', true),
    ],
  },

  skills: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.4, 3.4, -3.2, 0.6, { topTone: 'top' }),
      // Blueprint grid lines on top
      line(
        [
          [-3.2, -1.6, 0.68],
          [3.2, -1.6, 0.68],
        ],
        { strokeWidth: 0.75, isHighlight: true }
      ),
      line(
        [
          [-1.6, -2.8, 0.68],
          [-1.6, 2.6, 0.68],
        ],
        { strokeWidth: 0.75, isHighlight: true }
      ),
      // Raised corner tool triangle
      poly(
        [
          [-2.8, 2.2, 0.7],
          [2.8, 2.2, 0.7],
          [-2.8, -1.8, 4.2],
        ],
        'topAlt'
      ),
      poly(
        [
          [-2.8, 2.2, 0.7],
          [-2.8, -1.8, 4.2],
          [-2.8, -1.8, 0.7],
        ],
        'left'
      ),
    ],
  },

  routines: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...cylinder(0, 0, -2.6, 0.6, 4.6, { topTone: 'top' }),
      ellipse3D(0, 0, 0.68, 3.4, 1.65, 'detail', true),
      // Raised loop hands / ticks
      line(
        [
          [0, 0, 0.75],
          [0, -2.4, 0.75],
        ],
        { strokeWidth: 1.25 }
      ),
      line(
        [
          [0, 0, 0.75],
          [2.2, 0.6, 0.75],
        ],
        { strokeWidth: 1.25 }
      ),
      dot3D(3.8, 1.8, 2.8, 1.1, 'detailStrong', true),
    ],
  },

  companies: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 0.2, -3.6, 2.6, -4.4, 4.4, { topTone: 'top' }),
      ...box(0.2, 4.8, -2.2, 3.6, -4.4, 1.2, { topTone: 'topAlt' }),
      // Window ticks
      dot3D(-2.3, 2.65, 2.6, 0.55, 'detail', false),
      dot3D(-2.3, 2.65, 0.6, 0.55, 'detail', false),
      dot3D(-2.3, 2.65, -1.4, 0.55, 'detail', false),
      dot3D(2.5, 3.65, -0.6, 0.55, 'detail', false),
      dot3D(2.5, 3.65, -2.6, 0.55, 'detail', false),
    ],
  },

  crm_pipeline: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-5.2, 5.2, -3.4, 3.4, -4.4, -3.2, { topTone: 'topAlt' }),
      ...box(-4.4, -1.8, -1.8, 1.8, -3.2, -0.4, { topTone: 'top' }),
      ...box(-1.3, 1.3, -1.8, 1.8, -3.2, 2.0, { topTone: 'topAlt' }),
      ...box(1.8, 4.4, -1.8, 1.8, -3.2, 4.4, { topTone: 'top' }),
    ],
  },

  contacts: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      // Base badge slab
      ...box(-4.4, 4.4, -3.2, 3.2, -4.2, -2.4, { topTone: 'topAlt' }),
      // Shoulders dome
      ...box(-3.2, 3.2, -1.8, 1.8, -2.4, 0.6, { topTone: 'top' }),
      // Head node
      ...cylinder(0, 0, 1.2, 3.8, 1.9, { topTone: 'top' }),
    ],
  },

  calls: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.6, 3.6, -4.0, -2.4, { topTone: 'topAlt' }),
      // Angled isometric receiver block
      ...box(-4.0, 4.0, -1.4, 1.4, -0.8, 1.8, { topTone: 'top' }),
      ...box(-4.0, -1.8, -1.4, 1.4, -1.8, 2.4, { topTone: 'topAlt' }),
      ...box(1.8, 4.0, -1.4, 1.4, -1.8, 2.4, { topTone: 'topAlt' }),
      // Signal arc crest
      {
        kind: 'path',
        d: 'M14.4 6.2C15.8 6.4 17.0 7.4 17.4 8.8',
        tone: 'none',
        stroke: true,
        strokeWidth: 1.15,
      },
    ],
  },

  reviews: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.6, 4.6, -3.4, 3.4, -4.2, -2.9, { topTone: 'topAlt' }),
      // Vertical PR stems
      line(
        [
          [-2.6, 0, -2.8],
          [-2.6, 0, 4.0],
        ],
        { strokeWidth: 1.55 }
      ),
      line(
        [
          [2.6, 0, -2.8],
          [2.6, 0, 1.4],
        ],
        { strokeWidth: 1.55 }
      ),
      line(
        [
          [-2.4, 0, 2.8],
          [2.4, 0, 0.8],
        ],
        { strokeWidth: 1.35 }
      ),
      dot3D(-2.6, 0, 4.0, 1.65, 'top', true),
      dot3D(-2.6, 0, -2.0, 1.45, 'topAlt', true),
      dot3D(2.6, 0, 1.6, 1.65, 'detailStrong', true),
    ],
  },

  activity: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-5.0, 5.0, -3.6, 3.6, -2.4, 0.8, { topTone: 'top' }),
      // Raised pulse ridge across top
      line(
        [
          [-4.2, 0.2, 1.1],
          [-2.0, 0.2, 1.1],
          [-0.9, -1.6, 4.6],
          [0.9, 1.8, -0.4],
          [2.0, 0.2, 2.0],
          [4.2, 0.2, 1.1],
        ],
        { strokeWidth: 1.45 }
      ),
    ],
  },

  'booking-links': {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 3.2, -3.8, 3.4, -2.6, 1.2, { topTone: 'top' }),
      ...box(-4.8, 3.2, -3.8, -1.4, 1.2, 2.1, { topTone: 'topAlt' }),
      ...cylinder(3.4, 2.2, -2.4, 0.4, 2.0, { topTone: 'detailStrong' }),
      dot3D(3.4, 2.2, 0.45, 0.7, 'detail', false),
    ],
  },

  external: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.4, 2.4, -3.4, 3.4, -3.2, 1.4, { topTone: 'top' }),
      // Outward arrow prism
      poly(
        [
          [0.2, -0.8, 1.8],
          [5.0, -4.2, 4.2],
          [4.6, 0.2, 2.8],
        ],
        'topAlt'
      ),
      line(
        [
          [-1.4, 1.0, 1.4],
          [4.2, -3.2, 3.8],
        ],
        { strokeWidth: 1.4 }
      ),
    ],
  },

  examples: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-5.2, 5.2, -3.6, 3.6, -4.4, -3.2, { topTone: 'topAlt' }),
      // Cylinder + mini cube + pyramid trio
      ...cylinder(-2.4, -1.6, -3.2, 2.0, 1.65, { topTone: 'topAlt' }),
      ...box(0.6, 3.8, -2.6, 0.6, -3.2, 0.6, { topTone: 'top' }),
      poly(
        [
          [-1.0, 2.6, -3.2],
          [2.4, 2.6, -3.2],
          [0.7, 0.4, 1.8],
        ],
        'left'
      ),
      poly(
        [
          [2.4, 2.6, -3.2],
          [2.4, -0.4, -3.2],
          [0.7, 0.4, 1.8],
        ],
        'right'
      ),
    ],
  },

  settings: {
    shadow: COMPACT_SHADOW,
    shapes: [
      // Gear ring disk
      ...cylinder(0, 0, -2.4, 1.0, 4.2, { topTone: 'top' }),
      // Gear teeth blocks around perimeter
      ...box(-1.2, 1.2, -5.2, -3.8, -2.2, 1.2, {
        topTone: 'topAlt',
        highlight: false,
      }),
      ...box(-1.2, 1.2, 3.8, 5.2, -2.2, 1.2, {
        topTone: 'topAlt',
        highlight: false,
      }),
      ...box(-5.2, -3.8, -1.2, 1.2, -2.2, 1.2, {
        topTone: 'topAlt',
        highlight: false,
      }),
      ...box(3.8, 5.2, -1.2, 1.2, -2.2, 1.2, {
        topTone: 'topAlt',
        highlight: false,
      }),
      ellipse3D(0, 0, 1.08, 2.05, 1.0, 'detailStrong', true),
    ],
  },

  search: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      // Angled handle
      poly(
        [
          [1.6, 2.0, -0.8],
          [2.8, 0.8, -0.8],
          [5.6, 4.4, -2.8],
          [4.4, 5.6, -2.8],
        ],
        'right'
      ),
      // Lens drum + glass top
      ...cylinder(-0.8, -0.8, -1.2, 1.8, 3.8, { topTone: 'topAlt' }),
      ellipse3D(-0.8, -0.8, 1.88, 3.1, 1.5, 'detail', true),
      line(
        [
          [-2.6, -1.6, 1.9],
          [-0.8, -2.6, 1.9],
        ],
        { strokeWidth: 0.9, isHighlight: true }
      ),
    ],
  },

  create: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -4.2, 4.2, -4.0, -1.8, { topTone: 'topAlt' }),
      // Raised 3D plus sign bars
      ...box(-3.1, 3.1, -1.1, 1.1, -1.8, 1.4, { topTone: 'top' }),
      ...box(-1.1, 1.1, -3.1, 3.1, -1.8, 1.4, { topTone: 'top' }),
    ],
  },

  help: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...cylinder(0, 0, -2.6, 1.4, 4.4, { topTone: 'top' }),
      {
        kind: 'path',
        d: 'M10.1 8.6C10.3 7.3 11.2 6.6 12.2 6.6C13.4 6.6 14.3 7.4 14.2 8.4C14.1 9.5 12.2 9.8 12.0 11.0',
        tone: 'none',
        stroke: true,
        strokeWidth: 1.5,
      },
      {
        kind: 'circle',
        cx: 12,
        cy: 13.0,
        r: 0.85,
        tone: 'detailStrong',
        stroke: false,
      },
    ],
  },

  download: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.4, 3.4, -4.2, -2.2, { topTone: 'topAlt' }),
      ...box(-3.2, 3.2, -2.2, 2.2, -2.8, -2.1, {
        topTone: 'detailStrong',
        highlight: false,
      }),
      // Downward arrow shaft + prism head
      ...box(-1.0, 1.0, -1.0, 1.0, 0.2, 4.4, { topTone: 'top' }),
      poly(
        [
          [-3.2, 0.6, 0.6],
          [3.2, 0.6, 0.6],
          [0, 0.6, -2.0],
        ],
        'topAlt'
      ),
    ],
  },

  more: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...cylinder(-3.6, 1.8, -1.4, 0.8, 1.55, { topTone: 'top' }),
      ...cylinder(0.0, 0.0, -0.4, 1.8, 1.65, { topTone: 'topAlt' }),
      ...cylinder(3.6, -1.8, -1.4, 0.8, 1.55, { topTone: 'top' }),
    ],
  },

  md: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.6, 3.6, -2.2, 0.8, { topTone: 'top' }),
      poly(
        [
          [2.0, -3.6, 0.85],
          [4.2, -3.6, 0.85],
          [4.2, -1.4, 0.85],
        ],
        'detailStrong'
      ),
      line(
        [
          [-2.4, 1.4, 0.88],
          [-2.4, -1.2, 0.88],
          [-0.6, 0.4, 0.88],
          [1.2, -1.2, 0.88],
          [1.2, 1.4, 0.88],
        ],
        { strokeWidth: 1.2 }
      ),
    ],
  },

  write: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.4, 4.2, -3.6, 3.6, -2.4, 0.6, { topTone: 'top' }),
      line(
        [
          [-2.6, -0.6, 0.68],
          [1.4, -0.6, 0.68],
        ],
        { strokeWidth: 0.9 }
      ),
      line(
        [
          [-2.6, 1.4, 0.68],
          [2.2, 1.4, 0.68],
        ],
        { strokeWidth: 0.9 }
      ),
      // Angled stylus pen
      poly(
        [
          [-0.8, 0.2, 1.6],
          [4.0, -3.8, 4.8],
          [5.0, -2.8, 3.9],
          [0.2, 1.2, 0.8],
        ],
        'topAlt'
      ),
      dot3D(-1.0, 0.5, 1.0, 0.7, 'detailStrong', false),
    ],
  },

  document: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.0, 4.0, -4.0, 4.0, -2.2, 0.8, { topTone: 'top' }),
      ...box(-2.8, 2.8, -2.8, -1.2, 0.8, 1.4, {
        topTone: 'topAlt',
        highlight: false,
      }),
      line(
        [
          [-2.6, 0.4, 0.88],
          [2.6, 0.4, 0.88],
        ],
        { strokeWidth: 0.9 }
      ),
      line(
        [
          [-2.6, 2.2, 0.88],
          [1.2, 2.2, 0.88],
        ],
        { strokeWidth: 0.9 }
      ),
    ],
  },

  spreadsheet: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.8, 3.8, -2.4, 0.8, { topTone: 'top' }),
      // Header bar
      ...box(-4.8, 4.8, -3.8, -1.6, 0.8, 1.4, {
        topTone: 'topAlt',
        highlight: false,
      }),
      // Grid lines
      line([
        [-1.6, -1.6, 0.88],
        [-1.6, 3.8, 0.88],
      ]),
      line([
        [1.6, -1.6, 0.88],
        [1.6, 3.8, 0.88],
      ]),
      line([
        [-4.8, 1.0, 0.88],
        [4.8, 1.0, 0.88],
      ]),
    ],
  },

  csv: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.6, 4.6, -3.4, 3.4, -2.6, 0.6, { topTone: 'top' }),
      line(
        [
          [-3.2, -1.6, 0.7],
          [-0.6, -1.6, 0.7],
        ],
        { strokeWidth: 1.0 }
      ),
      line(
        [
          [0.6, -1.6, 0.7],
          [3.2, -1.6, 0.7],
        ],
        { strokeWidth: 1.0 }
      ),
      line(
        [
          [-3.2, 0.2, 0.7],
          [3.2, 0.2, 0.7],
        ],
        { strokeWidth: 0.85 }
      ),
      line(
        [
          [-3.2, 2.0, 0.7],
          [2.0, 2.0, 0.7],
        ],
        { strokeWidth: 0.85 }
      ),
    ],
  },

  database: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...cylinder(0, 0, -4.2, -1.8, 4.2, { topTone: 'topAlt' }),
      ...cylinder(0, 0, -1.2, 1.2, 4.2, { topTone: 'topAlt' }),
      ...cylinder(0, 0, 1.8, 4.0, 4.2, { topTone: 'top' }),
    ],
  },

  database_row: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -2.4, 2.4, -3.4, -2.0, { topTone: 'topAlt' }),
      ...box(-5.0, 5.0, -2.8, 2.8, -0.4, 1.8, { topTone: 'top' }),
      dot3D(-2.6, 0, 1.88, 0.9, 'detailStrong', false),
      line(
        [
          [-0.6, 0, 1.88],
          [3.2, 0, 1.88],
        ],
        { strokeWidth: 1.1 }
      ),
    ],
  },

  canvas: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.6, 3.6, -2.4, 0.8, { topTone: 'top' }),
      dot3D(-2.0, -1.0, 1.2, 1.65, 'detailStrong', true),
      ...box(0.6, 3.2, 0.0, 2.6, 0.8, 2.0, { topTone: 'topAlt' }),
    ],
  },

  pptx: {
    shadow: WIDE_SHADOW,
    shapes: [
      // Stand foot
      ...box(-1.6, 1.6, -1.4, 1.4, -4.4, -2.4, { topTone: 'topAlt' }),
      // Presentation screen slab
      ...box(-5.0, 5.0, -3.2, 3.2, -2.2, 1.4, { topTone: 'top' }),
      // Mini bar chart on slide
      ...box(-3.0, -1.4, -0.8, 1.6, 1.4, 2.4, {
        topTone: 'topAlt',
        highlight: false,
      }),
      ...box(-0.6, 1.0, -0.8, 1.6, 1.4, 3.4, {
        topTone: 'detailStrong',
        highlight: false,
      }),
      ...box(1.8, 3.4, -0.8, 1.6, 1.4, 2.8, {
        topTone: 'topAlt',
        highlight: false,
      }),
    ],
  },

  pdf: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.8, 3.8, -2.6, 0.8, { topTone: 'top' }),
      ...box(-4.2, 1.2, -3.8, -1.2, 0.8, 1.7, { topTone: 'detailStrong' }),
      poly(
        [
          [2.0, -3.8, 0.85],
          [4.2, -3.8, 0.85],
          [4.2, -1.6, 0.85],
        ],
        'topAlt'
      ),
      line(
        [
          [-2.4, 1.2, 0.88],
          [2.4, 1.2, 0.88],
        ],
        { strokeWidth: 1.0 }
      ),
    ],
  },

  form: {
    shadow: DEFAULT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -4.0, 4.0, -2.4, 0.8, { topTone: 'top' }),
      ...box(-2.8, 2.8, -2.6, -1.2, 0.8, 1.4, {
        topTone: 'detail',
        highlight: false,
      }),
      ...box(-2.8, 2.8, -0.2, 1.2, 0.8, 1.4, {
        topTone: 'detail',
        highlight: false,
      }),
      ...box(-2.8, 2.8, 2.0, 3.2, 0.8, 1.7, {
        topTone: 'detailStrong',
        highlight: false,
      }),
    ],
  },

  artifact: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.6, 3.6, -2.4, 1.0, { topTone: 'top' }),
      ...box(-4.8, 4.8, -3.6, -2.0, 1.0, 1.9, { topTone: 'topAlt' }),
      ...box(-3.6, -0.6, -1.0, 2.6, 1.0, 1.8, { topTone: 'detail' }),
      ...box(0.4, 3.6, -1.0, 2.6, 1.0, 2.4, { topTone: 'topAlt' }),
    ],
  },

  code: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.4, 3.4, -2.4, 0.8, { topTone: 'top' }),
      // `<` and `>` chevron ridges
      line(
        [
          [-1.6, -1.6, 1.2],
          [-3.4, 0.0, 1.2],
          [-1.6, 1.6, 1.2],
        ],
        { strokeWidth: 1.4 }
      ),
      line(
        [
          [1.6, -1.6, 1.2],
          [3.4, 0.0, 1.2],
          [1.6, 1.6, 1.2],
        ],
        { strokeWidth: 1.4 }
      ),
      line(
        [
          [0.6, -2.0, 1.2],
          [-0.6, 2.0, 1.2],
        ],
        { strokeWidth: 1.15 }
      ),
    ],
  },

  snippet: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-4.4, 4.4, -3.4, 3.4, -2.4, 0.8, { topTone: 'topAlt' }),
      line(
        [
          [-1.4, -2.0, 1.1],
          [-2.8, -1.0, 1.1],
          [-2.8, 1.0, 1.1],
          [-1.4, 2.0, 1.1],
        ],
        { strokeWidth: 1.35 }
      ),
      line(
        [
          [1.4, -2.0, 1.1],
          [2.8, -1.0, 1.1],
          [2.8, 1.0, 1.1],
          [1.4, 2.0, 1.1],
        ],
        { strokeWidth: 1.35 }
      ),
    ],
  },

  project: {
    shadow: COMPACT_SHADOW,
    shapes: [...box(-3.8, 3.8, -3.8, 3.8, -3.8, 3.8, { topTone: 'top' })],
  },

  sharedProject: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.2, 2.4, -3.6, 3.0, -3.8, 2.4, { topTone: 'top' }),
      ...cylinder(3.2, 2.0, -2.6, 0.4, 1.9, { topTone: 'detailStrong' }),
      dot3D(3.2, 2.0, 0.5, 0.7, 'detail', false),
    ],
  },

  initiative: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-4.2, 4.2, -3.8, 3.8, -4.4, -2.6, { topTone: 'topAlt' }),
      line(
        [
          [-1.8, 0, -2.6],
          [-1.8, 0, 5.0],
        ],
        { strokeWidth: 1.6 }
      ),
      poly(
        [
          [-1.8, 0, 5.0],
          [3.6, 0, 3.0],
          [-1.8, 0, 0.8],
        ],
        'top'
      ),
    ],
  },

  image: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.6, 3.6, -2.4, 0.8, { topTone: 'top' }),
      poly(
        [
          [-3.4, 2.2, 0.85],
          [-0.4, -1.6, 3.2],
          [2.0, 2.2, 0.85],
        ],
        'topAlt'
      ),
      poly(
        [
          [0.0, 2.2, 0.85],
          [2.0, -0.4, 2.3],
          [3.6, 2.2, 0.85],
        ],
        'right'
      ),
      dot3D(2.6, -2.0, 2.0, 1.15, 'detail', true),
    ],
  },

  video: {
    shadow: WIDE_SHADOW,
    shapes: [
      ...box(-4.8, 4.8, -3.4, 3.4, -2.4, 1.2, { topTone: 'top' }),
      // Play triangle extruded on top
      poly(
        [
          [-1.4, -1.6, 1.6],
          [-1.4, 1.6, 1.6],
          [2.2, 0.0, 1.6],
        ],
        'detailStrong'
      ),
    ],
  },

  default: {
    shadow: COMPACT_SHADOW,
    shapes: [
      ...box(-3.8, 3.8, -3.8, 3.8, -2.8, 1.8, { topTone: 'top' }),
      poly(
        [
          [1.6, -3.8, 1.85],
          [3.8, -3.8, 1.85],
          [3.8, -1.6, 1.85],
        ],
        'topAlt'
      ),
    ],
  },
} satisfies Record<string, IsometricGlyphDef>;

type CanonicalGlyphKey = keyof typeof CANONICAL_GLYPHS;

const GLYPH_ALIASES: Record<string, CanonicalGlyphKey> = {
  // Nav surface aliases
  home: 'home',
  'for-you': 'for-you',
  notifications: 'notifications',
  feed: 'feed',
  documents: 'documents',
  drive: 'drive',
  databases: 'database',
  kb: 'kb',
  mail: 'mail',
  channels: 'channels',
  tasks: 'tasks',
  calendar: 'calendar',
  passwords: 'passwords',
  extensions: 'extensions',
  agents: 'agents',
  skills: 'skills',
  routines: 'routines',
  companies: 'companies',
  crm: 'crm_pipeline',
  contacts: 'contacts',
  calls: 'calls',
  reviews: 'reviews',
  activity: 'activity',
  'booking-links': 'booking-links',
  external: 'external',
  examples: 'examples',
  'living-profile': 'contacts',
  settings: 'settings',
  search: 'search',
  create: 'create',
  help: 'help',
  download: 'download',
  downloads: 'download',
  more: 'more',

  // EntityIcon targetType aliases
  md: 'md',
  write: 'write',
  document: 'document',
  spreadsheet: 'spreadsheet',
  csv: 'csv',
  database: 'database',
  database_row: 'database_row',
  canvas: 'canvas',
  pptx: 'pptx',
  slides: 'pptx',
  pdf: 'pdf',
  form: 'form',
  artifact: 'artifact',
  code: 'code',
  html: 'code',
  snippet: 'snippet',
  project: 'project',
  sharedProject: 'sharedProject',
  initiative: 'initiative',
  folder: 'folder',
  archive: 'drive',
  files: 'documents',
  image: 'image',
  video: 'video',
  task: 'tasks',
  channel: 'channels',
  public: 'channels',
  private: 'passwords',
  direct_message: 'channel_message',
  team: 'contacts',
  channel_message: 'channel_message',
  channel_thread: 'channel_thread',
  chat: 'channels',
  ai: 'ai',
  agent: 'agents',
  agent_session: 'agent_session',
  skill: 'skills',
  routine: 'routines',
  automation: 'routines',
  email: 'mail',
  emailRead: 'mail',
  emailInvite: 'calendar',
  call: 'calls',
  crm_company: 'companies',
  company: 'companies',
  organization: 'companies',
  crm_contact: 'contacts',
  contact: 'contacts',
  crm_pipeline: 'crm_pipeline',
  pipeline: 'crm_pipeline',
  calendar_event: 'calendar',
  reminder: 'notifications',
  saved_view: 'kb',
  external_chat: 'external',
  pr: 'reviews',
  githubPullRequest: 'reviews',
  githubPullRequestOpen: 'reviews',
  githubPullRequestMerged: 'reviews',
  githubPullRequestClosed: 'reviews',
  githubPullRequestDraft: 'reviews',
  unknown: 'default',
  default: 'default',
};

/**
 * Full map of every supported nav surface and EntityIcon key to its isometric
 * miniature definition.
 */
export const ISOMETRIC_GLYPHS: Readonly<Record<string, IsometricGlyphDef>> =
  Object.fromEntries(
    Object.entries(GLYPH_ALIASES).map(([id, key]) => [
      id,
      CANONICAL_GLYPHS[key],
    ])
  );

/** Resolve a nav item or entity icon id to a supported isometric glyph key. */
export function resolveIsometricGlyphKey(id: string): string | undefined {
  return Object.hasOwn(GLYPH_ALIASES, id) ? id : undefined;
}

/** Look up an isometric glyph definition by nav slot or entity icon id. */
export function getIsometricGlyph(id: string): IsometricGlyphDef | undefined {
  const key = Object.hasOwn(GLYPH_ALIASES, id) ? GLYPH_ALIASES[id] : undefined;
  return key ? CANONICAL_GLYPHS[key] : undefined;
}

type LookPalette = {
  readonly fills: Record<FaceTone, string>;
  readonly opacities: Partial<Record<FaceTone, number>>;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly highlight: string;
  readonly highlightOpacity: number;
  readonly shadow: string;
  readonly shadowOpacity: number;
};

const LOOK_PALETTES: Record<SidebarIsometricLook, LookPalette> = {
  accent: {
    fills: {
      top: 'color-mix(in oklch, var(--color-accent, currentColor) 32%, white)',
      topAlt:
        'color-mix(in oklch, var(--color-accent, currentColor) 48%, white)',
      left: 'color-mix(in oklch, var(--color-accent, currentColor) 72%, white)',
      right:
        'color-mix(in oklch, var(--color-accent, currentColor) 84%, black)',
      detail:
        'color-mix(in oklch, var(--color-accent, currentColor) 20%, white)',
      detailStrong:
        'color-mix(in oklch, var(--color-accent, currentColor) 66%, black)',
      none: 'none',
    },
    opacities: {},
    stroke: 'color-mix(in oklch, var(--color-accent, currentColor) 68%, black)',
    strokeWidth: 0.85,
    highlight:
      'color-mix(in oklch, white 82%, var(--color-accent, currentColor))',
    highlightOpacity: 0.85,
    shadow:
      'color-mix(in oklch, var(--color-accent, currentColor) 32%, transparent)',
    shadowOpacity: 0.55,
  },
  glass: {
    fills: {
      top: 'color-mix(in oklch, var(--color-accent, currentColor) 24%, white)',
      topAlt:
        'color-mix(in oklch, var(--color-accent, currentColor) 42%, white)',
      left: 'color-mix(in oklch, var(--color-accent, currentColor) 46%, currentColor)',
      right:
        'color-mix(in oklch, var(--color-accent, currentColor) 64%, currentColor)',
      detail:
        'color-mix(in oklch, white 72%, var(--color-accent, currentColor))',
      detailStrong: 'var(--color-accent, currentColor)',
      none: 'none',
    },
    opacities: {
      top: 0.55,
      topAlt: 0.62,
      left: 0.28,
      right: 0.4,
      detail: 0.72,
      detailStrong: 0.66,
    },
    stroke: 'currentColor',
    strokeWidth: 1.2,
    highlight: 'rgba(255, 255, 255, 0.88)',
    highlightOpacity: 0.8,
    shadow: 'currentColor',
    shadowOpacity: 0.14,
  },
  mono: {
    fills: {
      top: 'currentColor',
      topAlt: 'currentColor',
      left: 'currentColor',
      right: 'currentColor',
      detail: 'currentColor',
      detailStrong: 'currentColor',
      none: 'none',
    },
    opacities: {
      top: 0.16,
      topAlt: 0.24,
      left: 0.32,
      right: 0.52,
      detail: 0.16,
      detailStrong: 0.52,
    },
    stroke: 'currentColor',
    strokeWidth: 1.25,
    highlight: 'currentColor',
    highlightOpacity: 0.38,
    shadow: 'currentColor',
    shadowOpacity: 0.12,
  },
};

function IsometricShapeNode(props: { shape: IsoShape; palette: LookPalette }) {
  const fill = () => props.palette.fills[props.shape.tone];
  const fillOpacity = () =>
    props.shape.tone === 'none'
      ? undefined
      : props.palette.opacities[props.shape.tone];
  const stroke = (isHighlight?: boolean, hasStroke?: boolean) =>
    hasStroke
      ? isHighlight
        ? props.palette.highlight
        : props.palette.stroke
      : 'none';
  const strokeOpacity = (isHighlight?: boolean) =>
    isHighlight ? props.palette.highlightOpacity : undefined;

  return (
    <Switch>
      <Match when={props.shape.kind === 'polygon' && props.shape}>
        {(shape) => (
          <polygon
            points={shape().points}
            fill={fill()}
            fill-opacity={fillOpacity()}
            stroke={stroke(false, shape().stroke)}
            stroke-width={
              shape().stroke ? props.palette.strokeWidth : undefined
            }
            stroke-linejoin="round"
          />
        )}
      </Match>
      <Match when={props.shape.kind === 'path' && props.shape}>
        {(shape) => (
          <path
            d={shape().d}
            fill={fill()}
            fill-opacity={fillOpacity()}
            stroke={stroke(shape().isHighlight, shape().stroke)}
            stroke-opacity={strokeOpacity(shape().isHighlight)}
            stroke-width={
              shape().stroke
                ? (shape().strokeWidth ?? props.palette.strokeWidth)
                : undefined
            }
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        )}
      </Match>
      <Match when={props.shape.kind === 'circle' && props.shape}>
        {(shape) => (
          <circle
            cx={shape().cx}
            cy={shape().cy}
            r={shape().r}
            fill={fill()}
            fill-opacity={fillOpacity()}
            stroke={stroke(false, shape().stroke)}
            stroke-width={
              shape().stroke ? props.palette.strokeWidth : undefined
            }
          />
        )}
      </Match>
      <Match when={props.shape.kind === 'ellipse' && props.shape}>
        {(shape) => (
          <ellipse
            cx={shape().cx}
            cy={shape().cy}
            rx={shape().rx}
            ry={shape().ry}
            fill={fill()}
            fill-opacity={fillOpacity()}
            stroke={stroke(false, shape().stroke)}
            stroke-width={
              shape().stroke ? props.palette.strokeWidth : undefined
            }
          />
        )}
      </Match>
    </Switch>
  );
}

/**
 * Renders one 24×24 3D isometric miniature SVG with subtle elevation motion
 * gated behind `prefers-reduced-motion: no-preference`.
 */
export function IsometricGlyphSvg(props: {
  id: string;
  look?: SidebarIsometricLook;
  active?: boolean;
  activeStyle?: SidebarActiveGlyph;
  class?: string;
}) {
  const def = () => getIsometricGlyph(props.id) ?? CANONICAL_GLYPHS.default;
  const look = () => props.look ?? 'accent';
  const palette = () => LOOK_PALETTES[look()];
  const elevated = () =>
    Boolean(props.active) && props.activeStyle !== 'outline';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-icon-set="isometric"
      data-isometric-look={look()}
      class={cn(
        'overflow-visible',
        'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]',
        '[button:hover_&]:motion-safe:-translate-y-px [button:hover_&]:motion-safe:scale-[1.05]',
        '[a:hover_&]:motion-safe:-translate-y-px [a:hover_&]:motion-safe:scale-[1.05]',
        '[button:active_&]:motion-safe:translate-y-0 [button:active_&]:motion-safe:scale-[0.98]',
        elevated() &&
          'motion-safe:-translate-y-[0.5px] motion-safe:scale-[1.04]',
        props.class
      )}
    >
      <Show when={def().shadow}>
        {(shadow) => (
          <ellipse
            cx={shadow().cx ?? CX}
            cy={shadow().cy ?? 20.6}
            rx={shadow().rx}
            ry={shadow().ry}
            fill={palette().shadow}
            fill-opacity={
              elevated()
                ? Math.min(1, palette().shadowOpacity + 0.14)
                : palette().shadowOpacity
            }
          />
        )}
      </Show>
      <For each={def().shapes}>
        {(shape) => <IsometricShapeNode shape={shape} palette={palette()} />}
      </For>
    </svg>
  );
}
