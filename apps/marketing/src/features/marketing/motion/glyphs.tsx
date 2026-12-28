import type { Timeline } from 'animejs';
import type { JSX } from 'solid-js';
import type { SiteIconName } from '../core/site-links';
import type { AnimeEngine } from './engines';

/** What a drawing gets to describe its movement with. */
export type Stage = {
  time: Timeline;
  anime: AnimeEngine;
  /** The parts of the drawing with this class. */
  parts: (name: string) => SVGElement[];
  /** Lines with this class draw themselves, one after another. */
  draw: (name: string, at?: number, gap?: number) => void;
  /** Parts with this class appear with a small spring. */
  pop: (name: string, at?: number, gap?: number) => void;
};

/**
 * One drawing per icon, on a 240 by 112 sheet. The markup is the finished
 * picture: it is what the prerendered page shows. `play` starts from an empty
 * sheet and must end on that same picture.
 *
 * Classes: `n` neutral line, `t` line in the page's tone, `p` white panel,
 * `w` pale tone, `s` solid tone, `m` muted fill. Other classes name a part.
 */
type Glyph = { art: () => JSX.Element; play: (stage: Stage) => void };

const Panel = (props: {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  class?: string;
}) => (
  <rect
    class={`p ${props.class ?? ''}`}
    x={props.x}
    y={props.y}
    width={props.w}
    height={props.h}
    rx={props.r ?? 10}
  />
);
const Bar = (props: {
  x: number;
  y: number;
  w: number;
  h?: number;
  class: string;
}) => (
  <rect
    class={props.class}
    x={props.x}
    y={props.y}
    width={props.w}
    height={props.h ?? 6}
    rx={(props.h ?? 6) / 2}
  />
);
const TICK = 'l3.2 3.4 6-7';

const AGENT: Glyph = {
  art: () => (
    <>
      <Panel x={64} y={16} w={136} h={80} />
      <path
        class="s spark"
        d="M36 40l4.6 11.4L52 56l-11.4 4.6L36 72l-4.6-11.4L20 56l11.4-4.6z"
      />
      <path class="t line" d="M80 36h88" />
      <path class="t line" d="M80 52h104" />
      <path class="t line" d="M80 68h62" />
      <Bar class="w chip" x={80} y={78} w={44} h={10} />
    </>
  ),
  play: ({ time, parts, draw, pop }) => {
    time.add(
      parts('spark'),
      { rotate: [-90, 0], scale: [0.4, 1.15, 1], duration: 800 },
      0
    );
    draw('line', 250, 260);
    pop('chip', 1100);
  },
};
const TEAM: Glyph = {
  art: () => (
    <>
      <path class="n wire" d="M52 56h136" />
      <circle class="p who" cx={64} cy={56} r={21} />
      <circle class="w who" cx={101} cy={56} r={21} />
      <circle class="p who" cx={138} cy={56} r={21} />
      <circle class="s last" cx={176} cy={56} r={21} />
      <path
        class="face"
        d="M56 66c1-8 15-8 16 0M93 66c1-8 15-8 16 0M130 66c1-8 15-8 16 0"
      />
      <path
        class="face"
        d="M60 51a4 4 0 1 0 8 0 4 4 0 1 0-8 0M97 51a4 4 0 1 0 8 0 4 4 0 1 0-8 0M134 51a4 4 0 1 0 8 0 4 4 0 1 0-8 0"
      />
      <path class="on-tone plus" d="M176 49v14M169 56h14" />
    </>
  ),
  play: ({ time, anime, parts, draw, pop }) => {
    draw('wire', 0);
    pop('who', 120, 110);
    time.add(parts('face'), { opacity: [0, 1], duration: 300 }, 520);
    time.add(
      parts('last'),
      { scale: [0, 1], duration: 620, ease: 'outBack' },
      640
    );
    time.add(
      parts('plus'),
      {
        rotate: [-180, 0],
        scale: [0, 1],
        duration: 620,
        delay: anime.stagger(60),
      },
      760
    );
  },
};
const LOCK: Glyph = {
  art: () => (
    <>
      <circle class="n ring" cx={120} cy={60} r={47} />
      <path class="t shackle" d="M106 54V42a14 14 0 0 1 28 0v12" />
      <Panel x={96} y={52} w={48} h={38} class="body" />
      <circle class="s key" cx={120} cy={68} r={4.5} />
      <path class="t key" d="M120 71v8" />
      <Bar class="m side" x={22} y={50} w={34} />
      <Bar class="m side" x={34} y={64} w={22} />
      <Bar class="m side" x={184} y={50} w={34} />
      <Bar class="m side" x={184} y={64} w={22} />
    </>
  ),
  play: ({ time, parts, draw, pop }) => {
    pop('body', 0);
    time.add(
      parts('shackle'),
      { translateY: [-13, -13, 0], duration: 900, ease: 'inOutQuad' },
      100
    );
    pop('key', 900, 60);
    draw('ring', 900);
    time.add(
      parts('side'),
      { opacity: [0.1, 1], scaleX: [0.3, 1], duration: 500 },
      1000
    );
  },
};
const CHAT: Glyph = {
  art: () => (
    <>
      <path
        class="p first"
        d="M40 14h92a12 12 0 0 1 12 12v14a12 12 0 0 1-12 12H48l-14 9V26a12 12 0 0 1 6-12z"
      />
      <Bar class="m in" x={50} y={24} w={72} />
      <Bar class="m in" x={50} y={36} w={46} />
      <path
        class="s second"
        d="M200 56h-82a12 12 0 0 0-12 12v14a12 12 0 0 0 12 12h76l12 9V68a12 12 0 0 0-6-12z"
      />
      <circle class="dot" cx={142} cy={75} r={3.4} />
      <circle class="dot" cx={155} cy={75} r={3.4} />
      <circle class="dot" cx={168} cy={75} r={3.4} />
    </>
  ),
  play: ({ time, anime, parts, pop }) => {
    pop('first', 0);
    time.add(
      parts('in'),
      {
        scaleX: [0, 1],
        opacity: [0, 1],
        duration: 380,
        delay: anime.stagger(110),
      },
      220
    );
    pop('second', 560);
    time.add(
      parts('dot'),
      {
        opacity: [0, 1],
        translateY: [0, -6, 0, -4, 0],
        duration: 1100,
        delay: anime.stagger(120),
      },
      820
    );
  },
};
const LINK: Glyph = {
  art: () => (
    <>
      <path class="n wire" d="M60 34C110 34 90 78 132 78" />
      <path class="t wire" d="M60 34C120 34 130 26 180 32" />
      <path class="n wire" d="M132 78C164 78 160 34 180 32" />
      <Panel class="node" x={32} y={20} w={42} h={28} r={9} />
      <Panel class="node" x={112} y={64} w={42} h={28} r={9} />
      <rect class="s node" x={168} y={18} width={42} height={28} rx={9} />
      <Bar class="m in" x={41} y={31} w={24} />
      <Bar class="m in" x={121} y={75} w={24} />
      <path class="on-tone in" d="M181 32h16" />
    </>
  ),
  play: ({ time, parts, draw, pop }) => {
    pop('node', 0, 130);
    time.add(parts('in'), { opacity: [0, 1], duration: 300 }, 420);
    draw('wire', 480, 180);
  },
};
const ROUTINE: Glyph = {
  art: () => (
    <>
      <circle class="p face-of-clock" cx={62} cy={56} r={34} />
      <path class="n tickmark" d="M62 28v5M62 79v5M34 56h5M85 56h5" />
      <path
        class="t hand"
        d="M62 56V37"
        style={{ 'transform-box': 'view-box', 'transform-origin': '62px 56px' }}
      />
      <path class="t short" d="M62 56l13 7" />
      <circle class="s" cx={62} cy={56} r={3} />
      <path class="n wire" d="M100 56h26" />
      <path
        class="n wire"
        d="M126 56C140 56 136 32 152 32M126 56C140 56 136 80 152 80"
      />
      <Panel class="out" x={152} y={20} w={62} h={24} r={8} />
      <Panel class="out" x={152} y={68} w={62} h={24} r={8} />
      <path class="t done" d={`M162 32${TICK}`} />
      <path class="t done" d={`M162 80${TICK}`} />
      <Bar class="m in" x={180} y={29} w={26} />
      <Bar class="m in" x={180} y={77} w={20} />
    </>
  ),
  play: ({ time, parts, draw, pop }) => {
    pop('face-of-clock', 0);
    time.add(
      parts('hand'),
      { rotate: [-360, 0], duration: 1100, ease: 'inOutCubic' },
      60
    );
    draw('wire', 900, 60);
    pop('out', 1160, 130);
    time.add(parts('in'), { scaleX: [0, 1], duration: 380 }, 1340);
    draw('done', 1440, 130);
  },
};
const REVIEW: Glyph = {
  art: () => (
    <>
      <path class="n wire" d="M24 78h192" />
      <path class="t wire" d="M56 78C80 78 76 34 100 34h44c24 0 20 44 44 44" />
      <circle class="p dot" cx={40} cy={78} r={7} />
      <circle class="p dot" cx={100} cy={34} r={7} />
      <circle class="p dot" cx={144} cy={34} r={7} />
      <circle class="s dot" cx={190} cy={78} r={10} />
      <path class="on-tone done" d={`M185 78${TICK}`} />
    </>
  ),
  play: ({ draw, pop }) => {
    draw('wire', 0, 260);
    pop('dot', 160, 260);
    draw('done', 1180);
  },
};
const CALENDAR: Glyph = {
  art: () => (
    <>
      <Panel x={38} y={12} w={164} h={88} />
      <path class="n grid" d="M38 32h164M79 32v68M120 32v68M161 32v68" />
      <Bar class="m" x={48} y={19} w={22} />
      <Bar class="m" x={89} y={19} w={22} />
      <Bar class="t-fill" x={130} y={19} w={22} />
      <Bar class="m" x={171} y={19} w={22} />
      <rect class="w other" x={43} y={40} width={31} height={20} rx={5} />
      <rect class="w other" x={84} y={66} width={31} height={26} rx={5} />
      <rect class="s event" x={125} y={40} width={31} height={44} rx={5} />
      <rect class="w other" x={166} y={52} width={31} height={16} rx={5} />
    </>
  ),
  play: ({ time, parts, draw, pop }) => {
    draw('grid', 0);
    pop('other', 260, 110);
    time.add(
      parts('event'),
      { opacity: [0, 1], translateY: [-14, 0], duration: 420 },
      560
    );
    time.add(parts('event'), { height: [18, 18, 52, 44], duration: 900 }, 720);
  },
};
const TASK: Glyph = {
  art: () => (
    <>
      <Panel x={44} y={10} w={152} h={92} />
      <rect class="s box" x={58} y={23} width={14} height={14} rx={4.5} />
      <rect class="s box" x={58} y={49} width={14} height={14} rx={4.5} />
      <rect class="n empty" x={58} y={75} width={14} height={14} rx={4.5} />
      <path class="on-tone done" d={`M61 30l2.8 3 5-6`} />
      <path class="on-tone done" d={`M61 56l2.8 3 5-6`} />
      <Bar class="m row" x={82} y={27} w={74} />
      <Bar class="m row" x={82} y={53} w={52} />
      <Bar class="t-fill row" x={82} y={79} w={64} />
      <circle class="w who" cx={180} cy={82} r={8} />
    </>
  ),
  play: ({ time, anime, parts, draw, pop }) => {
    time.add(
      parts('row'),
      { scaleX: [0, 1], duration: 460, delay: anime.stagger(110) },
      0
    );
    pop('box', 380, 260);
    draw('done', 520, 260);
    pop('who', 1060);
  },
};
const NOTE: Glyph = {
  art: () => (
    <>
      <path class="n wire" d="M48 32v56M72 58v30" />
      <circle class="s dot" cx={48} cy={24} r={4} />
      <circle class="w dot" cx={72} cy={50} r={4} />
      <circle class="w dot" cx={96} cy={72} r={4} />
      <circle class="w dot" cx={96} cy={90} r={4} />
      <Bar class="t-fill row" x={62} y={21} w={104} />
      <Bar class="m row" x={86} y={47} w={96} />
      <Bar class="m row" x={110} y={69} w={64} />
      <Bar class="m row" x={110} y={87} w={82} />
    </>
  ),
  play: ({ time, anime, parts, draw, pop }) => {
    pop('dot', 0, 170);
    time.add(
      parts('row'),
      {
        opacity: [0, 1],
        translateX: [-18, 0],
        duration: 460,
        delay: anime.stagger(170),
      },
      80
    );
    draw('wire', 260, 240);
  },
};
const MAIL: Glyph = {
  art: () => (
    <>
      <Panel class="letter" x={86} y={10} w={68} h={66} r={6} />
      <Bar class="t-fill text" x={96} y={20} w={36} h={5} />
      <Bar class="m text" x={96} y={31} w={48} h={5} />
      <Bar class="m text" x={96} y={42} w={42} h={5} />
      <path
        class="p"
        d="M76 46l44 28 44-28v46a8 8 0 0 1-8 8H84a8 8 0 0 1-8-8z"
      />
      <path class="t flap" d="M78 98l28-32M162 98l-28-32" />
      <Bar class="m side" x={22} y={56} w={36} />
      <Bar class="m side" x={34} y={70} w={24} />
      <Bar class="m side" x={42} y={84} w={16} />
    </>
  ),
  play: ({ time, anime, parts, draw }) => {
    time.add(
      parts('side'),
      {
        translateX: [-26, 0],
        opacity: [0, 1],
        duration: 520,
        delay: anime.stagger(70),
      },
      0
    );
    draw('flap', 200, 80);
    time.add(
      parts('letter'),
      { translateY: [44, 0], duration: 820, ease: 'outBack(1.4)' },
      420
    );
    time.add(
      parts('text'),
      {
        translateY: [44, 0],
        opacity: [0, 1],
        duration: 700,
        delay: anime.stagger(60),
      },
      520
    );
  },
};
const START: Glyph = {
  art: () => (
    <>
      <path class="n track" d="M36 76h168" />
      <path class="t fill" d="M36 76h168" />
      <circle class="s dot" cx={36} cy={76} r={8} />
      <circle class="s dot" cx={92} cy={76} r={8} />
      <circle class="s dot" cx={148} cy={76} r={8} />
      <circle class="s dot" cx={204} cy={76} r={8} />
      <path class="t flag" d="M204 68V26" />
      <path class="s cloth" d="M204 26h-32l8 10-8 10h32z" />
    </>
  ),
  play: ({ time, parts, draw, pop }) => {
    draw('track', 0);
    draw('fill', 260);
    pop('dot', 260, 170);
    draw('flag', 860);
    time.add(
      parts('cloth'),
      { scaleX: [0, 1.12, 1], opacity: [0, 1], duration: 620 },
      1060
    );
  },
};
const SEARCH: Glyph = {
  art: () => (
    <>
      <Panel x={40} y={12} w={160} h={88} />
      <Bar class="m" x={56} y={27} w={92} />
      <rect class="w match" x={52} y={43} width={112} height={18} rx={6} />
      <Bar class="t-fill" x={58} y={49} w={84} />
      <Bar class="m" x={56} y={71} w={70} />
      <Bar class="m" x={56} y={84} w={48} />
      <g class="lens">
        <circle class="p" cx={166} cy={56} r={18} />
        <path class="t" d="M179 69l14 14" />
      </g>
    </>
  ),
  play: ({ time, parts }) => {
    time.add(
      parts('lens'),
      {
        translateX: [-104, 0, -84, 0],
        translateY: [-28, -26, 22, 0],
        duration: 1700,
        ease: 'inOutSine',
      },
      0
    );
    time.add(
      parts('match'),
      { opacity: [0, 1], scaleX: [0.2, 1], duration: 460, ease: 'outQuint' },
      1480
    );
  },
};
const DOC: Glyph = {
  art: () => (
    <>
      <Panel x={68} y={8} w={86} h={96} />
      <Bar class="t-fill row" x={80} y={22} w={42} h={7} />
      <Bar class="m row" x={80} y={39} w={62} h={5} />
      <Bar class="m row" x={80} y={51} w={56} h={5} />
      <rect class="w mark" x={78} y={60} width={46} height={12} rx={4} />
      <Bar class="m row" x={80} y={64} w={62} h={5} />
      <Bar class="m row" x={80} y={77} w={36} h={5} />
      <path class="n wire" d="M126 66h38" />
      <path
        class="s note"
        d="M174 48h34a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8h-32l-10 7V56a8 8 0 0 1 8-8z"
      />
      <path class="on-tone in" d="M178 60h26M178 68h16" />
    </>
  ),
  play: ({ time, anime, parts, draw, pop }) => {
    time.add(
      parts('row'),
      { scaleX: [0, 1], duration: 420, delay: anime.stagger(100) },
      0
    );
    time.add(parts('mark'), { scaleX: [0, 1], duration: 460 }, 620);
    draw('wire', 860);
    pop('note', 980);
    draw('in', 1160, 90);
  },
};
const TABLE: Glyph = {
  art: () => (
    <>
      <Panel x={34} y={10} w={172} h={92} />
      <path
        class="n grid"
        d="M34 33h172M34 56h172M34 79h172M91 10v92M148 10v92"
      />
      <Bar class="m cell" x={44} y={19} w={34} />
      <Bar class="m cell" x={101} y={19} w={28} />
      <Bar class="t-fill cell" x={158} y={19} w={36} />
      <Bar class="m cell" x={44} y={42} w={26} />
      <Bar class="m cell" x={101} y={42} w={36} />
      <Bar class="m cell" x={44} y={65} w={36} />
      <Bar class="m cell" x={101} y={65} w={22} />
      <rect class="w sum" x={149} y={34} width={56} height={44} />
      <Bar class="t-fill sumbar" x={158} y={42} w={24} />
      <Bar class="t-fill sumbar" x={158} y={65} w={36} />
      <Bar class="s sumbar" x={158} y={87} w={40} h={8} />
    </>
  ),
  play: ({ time, anime, parts, draw }) => {
    draw('grid', 0);
    time.add(
      parts('cell'),
      {
        opacity: [0, 1],
        scaleX: [0.2, 1],
        duration: 360,
        delay: anime.stagger(70),
      },
      220
    );
    time.add(parts('sum'), { opacity: [0, 1], duration: 360 }, 760);
    time.add(
      parts('sumbar'),
      { scaleX: [0, 1], duration: 560, delay: anime.stagger(140) },
      860
    );
  },
};
const FORM: Glyph = {
  art: () => (
    <>
      <Panel x={30} y={10} w={92} h={92} />
      <rect class="n" x={42} y={22} width={68} height={16} rx={5} />
      <rect class="n" x={42} y={46} width={68} height={16} rx={5} />
      <Bar class="t-fill typed" x={49} y={27} w={44} />
      <Bar class="t-fill typed" x={49} y={51} w={30} />
      <rect class="s send" x={42} y={74} width={40} height={16} rx={8} />
      <path class="n wire" d="M128 56h26" />
      <path class="n wire" d="M148 50l7 6-7 6" />
      <Panel class="row" x={162} y={24} w={54} h={16} r={5} />
      <rect class="w row" x={162} y={48} width={54} height={16} rx={5} />
      <Panel class="row" x={162} y={72} w={54} h={16} r={5} />
    </>
  ),
  play: ({ time, anime, parts, draw, pop }) => {
    time.add(
      parts('typed'),
      {
        scaleX: [0, 1],
        duration: 520,
        delay: anime.stagger(360),
        ease: 'steps(7)',
      },
      0
    );
    time.add(parts('send'), { scale: [1, 0.86, 1.05, 1], duration: 460 }, 900);
    draw('wire', 1140, 90);
    pop('row', 1280, 90);
  },
};
const DRIVE: Glyph = {
  art: () => (
    <>
      <path
        class="w"
        d="M66 34a8 8 0 0 1 8-8h26l10 10h56a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H74a8 8 0 0 1-8-8z"
      />
      <Panel class="file" x={82} y={18} w={32} h={42} r={5} />
      <Panel class="file" x={122} y={14} w={32} h={42} r={5} />
      <Bar class="t-fill file" x={128} y={22} w={16} h={5} />
      <Bar class="m file" x={88} y={26} w={18} h={5} />
      <path class="p" d="M62 52h116l-8 40a8 8 0 0 1-8 6H78a8 8 0 0 1-8-6z" />
      <path class="t line" d="M84 82h48" />
    </>
  ),
  play: ({ time, anime, parts, draw }) => {
    time.add(
      parts('file'),
      {
        translateY: [-46, 0],
        opacity: [0, 1],
        duration: 760,
        delay: anime.stagger(130),
        ease: 'outBounce',
      },
      0
    );
    draw('line', 760);
  },
};
const CANVAS: Glyph = {
  art: () => (
    <>
      <rect class="n shape" x={34} y={24} width={56} height={38} rx={8} />
      <circle class="t shape" cx={178} cy={44} r={22} />
      <path class="n shape" d="M124 96l20-30 20 30z" />
      <path class="t arrow" d="M92 42c20-14 40-14 60-4" />
      <path class="t arrow" d="M145 30l8 8-11 4" />
      <path class="s cursor" d="M196 62l7 21 4-9 9-3z" />
    </>
  ),
  play: ({ time, parts, draw }) => {
    draw('shape', 0, 240);
    draw('arrow', 760, 240);
    time.add(
      parts('cursor'),
      {
        translateX: [-156, -40, 0],
        translateY: [-30, 20, 0],
        duration: 1300,
        ease: 'inOutSine',
      },
      0
    );
  },
};
const CONNECT: Glyph = {
  art: () => (
    <>
      <g class="left">
        <path class="t" d="M20 56h40" />
        <Panel x={60} y={36} w={40} h={40} r={12} />
        <path class="t" d="M100 48h12M100 64h12" />
      </g>
      <g class="right">
        <rect class="s" x={118} y={36} width={40} height={40} rx={12} />
        <path class="t" d="M158 56h62" />
      </g>
      <path class="t spark" d="M115 28v-12M126 30l6-9M104 30l-6-9" />
    </>
  ),
  play: ({ time, parts, draw }) => {
    time.add(
      parts('left'),
      { translateX: [-30, -34, 0], duration: 760, ease: 'inOutBack' },
      0
    );
    time.add(
      parts('right'),
      { translateX: [30, 34, 0], duration: 760, ease: 'inOutBack' },
      0
    );
    draw('spark', 740);
  },
};
const CODE: Glyph = {
  art: () => (
    <>
      <Panel x={36} y={10} w={168} h={92} />
      <circle class="m" cx={48} cy={21} r={2.6} />
      <circle class="m" cx={57} cy={21} r={2.6} />
      <circle class="m" cx={66} cy={21} r={2.6} />
      <Bar class="t-fill row" x={50} y={36} w={26} />
      <Bar class="m row" x={82} y={36} w={58} />
      <Bar class="m row" x={64} y={50} w={40} />
      <Bar class="s row" x={110} y={50} w={48} />
      <Bar class="t-fill row" x={64} y={64} w={30} />
      <Bar class="m row" x={100} y={64} w={74} />
      <Bar class="m row" x={50} y={78} w={16} />
      <Bar class="s caret" x={72} y={76} w={3} h={11} />
    </>
  ),
  play: ({ time, anime, parts }) => {
    time.add(
      parts('row'),
      {
        scaleX: [0, 1],
        duration: 260,
        delay: anime.stagger(170),
        ease: 'steps(5)',
      },
      0
    );
    time.add(
      parts('caret'),
      { opacity: [0, 1, 0, 1, 0, 1], duration: 1300, ease: 'steps(5)' },
      1160
    );
  },
};
const SKILL: Glyph = {
  art: () => (
    <>
      <rect class="w block" x={64} y={62} width={50} height={36} rx={8} />
      <rect class="p block" x={120} y={62} width={56} height={36} rx={8} />
      <rect class="p block" x={64} y={18} width={34} height={38} rx={8} />
      <rect class="s block" x={104} y={18} width={72} height={38} rx={8} />
      <path class="on-tone in" d="M118 32h44M118 42h26" />
    </>
  ),
  play: ({ time, anime, parts, draw }) => {
    time.add(
      parts('block'),
      {
        translateX: (_?: unknown, i = 0) => [[-60, 60, -60, 60][i], 0],
        translateY: (_?: unknown, i = 0) => [[24, 24, -24, -24][i], 0],
        opacity: [0, 1],
        duration: 760,
        delay: anime.stagger(120),
        ease: 'outBack(1.3)',
      },
      0
    );
    draw('in', 900, 120);
  },
};
const DATABASE: Glyph = {
  art: () => (
    <>
      <Panel class="row" x={44} y={14} w={152} h={24} r={8} />
      <rect class="w row" x={44} y={44} width={152} height={24} rx={8} />
      <Panel class="row" x={44} y={74} w={152} h={24} r={8} />
      <circle class="s dot" cx={60} cy={26} r={4} />
      <circle class="s dot" cx={60} cy={56} r={4} />
      <circle class="s dot" cx={60} cy={86} r={4} />
      <Bar class="m in" x={74} y={23} w={50} />
      <Bar class="t-fill in" x={74} y={53} w={64} />
      <Bar class="m in" x={74} y={83} w={42} />
      <Bar class="m in" x={158} y={23} w={26} />
      <Bar class="t-fill in" x={158} y={53} w={26} />
      <Bar class="m in" x={158} y={83} w={26} />
    </>
  ),
  play: ({ time, anime, parts, pop }) => {
    time.add(
      parts('row'),
      {
        translateY: (_?: unknown, i = 0) => [[30, 0, -30][i], 0],
        opacity: [0, 1],
        duration: 760,
        ease: 'outBack(1.3)',
      },
      0
    );
    pop('dot', 480, 90);
    time.add(
      parts('in'),
      { scaleX: [0, 1], duration: 420, delay: anime.stagger(80) },
      520
    );
  },
};
const CRM: Glyph = {
  art: () => (
    <>
      <rect class="m lane" x={26} y={10} width={58} height={92} rx={10} />
      <rect class="m lane" x={91} y={10} width={58} height={92} rx={10} />
      <rect class="m lane" x={156} y={10} width={58} height={92} rx={10} />
      <Panel x={32} y={18} w={46} h={22} r={6} />
      <Panel x={32} y={46} w={46} h={22} r={6} />
      <Panel x={97} y={18} w={46} h={22} r={6} />
      <rect class="s deal" x={162} y={18} width={46} height={22} rx={6} />
      <path class="t won" d={`M178 58${TICK}`} />
    </>
  ),
  play: ({ time, parts, draw }) => {
    time.add(
      parts('deal'),
      {
        translateX: [-65, -65, 0],
        translateY: [28, 20, 0],
        rotate: [0, -7, 0],
        duration: 1300,
        ease: 'inOutCubic',
      },
      0
    );
    draw('won', 1240);
  },
};
const WAVE = [14, 30, 46, 26, 54, 38, 60, 34, 48, 22, 36, 14];
const CALL: Glyph = {
  art: () => (
    <>
      <circle class="p who" cx={40} cy={56} r={18} />
      <circle class="s who" cx={200} cy={56} r={18} />
      {WAVE.map((height, i) => (
        <rect
          class={i % 3 ? 'w bar' : 't-fill bar'}
          x={71 + i * 8.4}
          y={56 - height / 2}
          width={4.6}
          height={height}
          rx={2.3}
        />
      ))}
    </>
  ),
  play: ({ time, anime, parts, pop }) => {
    pop('who', 0, 120);
    time.add(
      parts('bar'),
      {
        scaleY: [0.1, 1.25, 0.4, 1.1, 0.7, 1],
        duration: 1900,
        delay: anime.stagger(45, { from: 'center' }),
        ease: 'inOutSine',
      },
      200
    );
  },
};

/** The section icons without a drawing of their own borrow a close one. */
export const GLYPHS: Record<SiteIconName, Glyph> = {
  agent: AGENT,
  calendar: CALENDAR,
  call: CALL,
  canvas: CANVAS,
  chat: CHAT,
  code: CODE,
  connect: CONNECT,
  crm: CRM,
  database: DATABASE,
  doc: DOC,
  drive: DRIVE,
  form: FORM,
  help: CHAT,
  link: LINK,
  lock: LOCK,
  mail: MAIL,
  note: NOTE,
  plugin: CONNECT,
  review: REVIEW,
  routine: ROUTINE,
  search: SEARCH,
  skill: SKILL,
  start: START,
  stats: TABLE,
  table: TABLE,
  task: TASK,
  team: TEAM,
};
