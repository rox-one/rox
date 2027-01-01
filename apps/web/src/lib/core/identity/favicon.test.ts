import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachFavicon } from './favicon';
import { finishes, isMaterial, materials } from './finish';
import {
  durationOf,
  flowFrame,
  glyphs,
  presets,
  readFlow,
  transitionFrame,
} from './flow';
import { contour, effectCount, glyph } from './geometry';
import { markFrame, sections, signFrame, still } from './motion';
import { animateMark, type MarkParts } from './player';
import { productSvg, products } from './products';
import { letters, outlines, signatureMs } from './signature';

const [letterR, letterO, letterX] = letters.map((turns) => outlines(turns));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the unread marker on a PNG-only tab without reviving a cleared badge', () => {
  vi.stubGlobal('Path2D', undefined);
  const base = 'https://example.org/rox.png';
  const link = document.createElement('link');
  link.href = base;
  link.type = 'image/png';
  let image!: StaticImage;
  class StaticImage {
    onload: (() => void) | null = null;
    constructor() {
      image = this;
    }
  }
  vi.stubGlobal('Image', StaticImage);
  const drawImage = vi.fn();
  const ctx = {
    canvas: { toDataURL: () => 'data:image/png;base64,AAAA' },
    drawImage,
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
  };
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { getContext: () => ctx });
  vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas);
  const tab = attachFavicon(link);
  expect(tab).toBeDefined();
  tab?.setBadge('#00ff00');
  tab?.setBadge(undefined);
  image.onload?.();
  expect(drawImage).not.toHaveBeenCalled();
  expect(link.href).toBe(base);
  tab?.setBadge('#00ff00');
  expect(link.href).toBe('data:image/png;base64,AAAA');
  tab?.setState('download');
  expect(drawImage).toHaveBeenCalledOnce();
  tab?.dispose();
  expect(image.onload).toBeNull();
  expect(link.href).toBe(base);
});

const first = contour('r', 'r', 0, 21);

describe('shared mark clock', () => {
  const pending = new Map<number, FrameRequestCallback>();
  const motion = Object.assign(new EventTarget(), { matches: false });
  const stop: Array<() => void> = [];
  let hidden = false;

  beforeEach(() => {
    vi.useFakeTimers();
    hidden = motion.matches = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    vi.stubGlobal('matchMedia', () => motion);
    vi.stubGlobal('IntersectionObserver', undefined);
    let id = 0;
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
      pending.set(++id, draw);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (key: number) => pending.delete(key));
  });

  afterEach(() => {
    for (const dispose of stop.splice(0)) dispose();
    pending.clear();
    vi.useRealTimers();
  });

  function play(state: 'idle' | 'intro' | 'download' | 'loading') {
    const part = () =>
      document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const parts: MarkParts = {
      stem: part(),
      bowl: part(),
      leg: part(),
      line: part(),
    };
    const dispose = animateMark(parts, state);
    if (dispose) stop.push(dispose);
    return parts;
  }
  const drawn = ({ stem, bowl, leg }: MarkParts) =>
    [stem, bowl, leg].map((path) => path.getAttribute('d'));

  function paint(now: number) {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(now);
  }

  it.each([60, 120])('keeps simultaneous transfers in phase at %i Hz', (hz) => {
    const a = play('download').line;
    const b = play('download').line;
    let changes = 0;
    for (let n = 1; n <= hz; n++) {
      const before = a.getAttribute('d');
      paint((1000 * n) / hz);
      if (a.getAttribute('d') !== before) changes++;
      expect(a.getAttribute('d')).toBe(b.getAttribute('d'));
      expect(pending.size).toBe(1);
    }
    expect(changes).toBeGreaterThanOrEqual(58);
    expect(changes).toBeLessThanOrEqual(60);
  });

  it('sleeps on holds, wakes for a new transfer and stops when hidden or unmounted', () => {
    play('loading');
    paint(0);
    expect(pending.size).toBe(0);
    expect(vi.getTimerCount()).toBe(1);
    play('download');
    expect(pending.size).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending.size).toBe(0);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending.size).toBe(1);
    for (const dispose of stop.splice(0)) dispose();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the login and idle marks together through the second loop', () => {
    const mark = play('intro');
    const small = play('idle');
    for (const t of [0, 930, 1420, 2300, 3000, 3700, 5300, 6900, 8040, 9600]) {
      vi.advanceTimersByTime(t - performance.now());
      paint(t);
      expect(drawn(mark)).toEqual(markFrame('idle', t));
      expect(drawn(small)).toEqual(drawn(mark));
    }
    expect(markFrame('idle', signatureMs)).toEqual(letterR);
    expect(markFrame('intro', signatureMs + 2900)).toEqual(letterO);
    expect(markFrame('idle', signatureMs + 5600)).toEqual(letterX);
    motion.matches = true;
    motion.dispatchEvent(new Event('change'));
    const mounted = play('intro');
    const upload = play('download');
    // Reduced motion changes nothing: the mark turns for everyone.
    for (const t of [11700, 12500, 13900, 15400, 16700, 17900]) {
      vi.advanceTimersByTime(t - performance.now());
      paint(t);
      for (const parts of [mark, small, mounted]) {
        expect(drawn(parts)).toEqual(markFrame('idle', t));
        expect(parts.line.getAttribute('d')).toBe('');
      }
      expect(upload.line.getAttribute('d')).toBe(signFrame('download', t));
      expect(drawn(upload)).toEqual(['', '', '']);
    }
    motion.matches = false;
    motion.dispatchEvent(new Event('change'));
    expect(pending.size).toBe(1);
    paint(18600);
    expect(drawn(mounted)).toEqual(drawn(mark));
    expect(drawn(mark)).not.toEqual(letterR);
  });

  it('distinguishes a failed transfer from the letter X and preserves the unread dot', () => {
    class Path {
      constructor(readonly d: string) {}
    }
    vi.stubGlobal('Path2D', Path);
    const link = document.createElement('link');
    const canvas = document.createElement('canvas');
    let shape: string[] = [];
    let inks: string[] = [];
    let overlay = '';
    let fill = '';
    const ctx = {
      canvas,
      strokeStyle: '',
      fillStyle: '',
      setTransform() {},
      beginPath() {},
      roundRect() {},
      arc() {},
      clearRect() {
        shape = [];
        inks = [];
        overlay = fill = '';
      },
      stroke(path?: Path) {
        if (path) overlay = path.d;
      },
      fill(path?: Path) {
        if (path) {
          shape.push(path.d);
          inks.push(this.fillStyle);
        } else fill = this.fillStyle;
      },
    };
    Object.assign(canvas, {
      getContext: () => ctx,
      toDataURL: () => 'data:image/png;base64,AAAA',
    });
    vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas);
    const tab = attachFavicon(link);
    if (!tab) throw new Error('Missing favicon controller');
    stop.push(tab.dispose);
    tab.setBadge('#abcdef');
    vi.advanceTimersByTime(5600);
    expect(shape).toEqual(letterX);
    expect(inks).toEqual(finishes.clear.tones);
    tab.setFinish(finishes.prism);
    expect(shape).toEqual(letterX);
    expect(inks).toEqual(finishes.prism.tones);
    expect(fill).toBe('#abcdef');
    motion.matches = true;
    motion.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(1400);
    expect([letterX, letterR]).not.toContainEqual(shape);
    vi.advanceTimersByTime(signatureMs - 1400);
    expect(shape).toEqual(letterX);
    expect(vi.getTimerCount()).toBe(1);
    motion.matches = false;
    tab.setState('error');
    expect(shape).toEqual(letterX);
    expect(overlay).toBe(still('error'));
    expect(inks).toEqual(['#A33957', '#A33957', '#A33957']);
    expect(fill).toBe('#abcdef');
    tab.setState('idle');
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(signatureMs - 2600);
    expect(shape).toEqual(letterO);
    expect(overlay).toBe('');
    expect(fill).toBe('#abcdef');
    tab.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('exports a static fallback and a finite contour for every section', () => {
  expect(new Set(products)).toEqual(new Set(Object.keys(sections)));
  for (const material of materials) {
    const vectors = new Set<string>();
    for (const product of products) {
      const svg = productSvg(material, product, true);
      expect(svg).not.toMatch(/NaN|Infinity|undefined|<script/);
      expect(svg).not.toContain('prefers-reduced-motion');
      expect(svg).toContain('<animate');
      const still = productSvg(material, product);
      expect(still).not.toContain('<animate');
      vectors.add(still);
    }
    expect(vectors.size).toBe(products.length);
  }
});
it('treats unsupported material names as unknown', () => {
  expect(isMaterial('toString')).toBe(false);
  expect(isMaterial('prism')).toBe(true);
});

it('keeps only bounded motion instructions and loops at the exact seam', () => {
  const step = { symbol: 2, fx: 20, hold: 0.68, move: 1.12, svg: 'ignore me' };
  const value = {
    format: 'rox-one',
    version: 4,
    material: 'prism',
    reflections: false,
    steps: [step, { ...step, symbol: 8, fx: 21 }],
  };
  const flow = readFlow(JSON.stringify(value));
  if (!flow) throw Error('missing flow');
  expect(flow).not.toHaveProperty('reflections');
  const old = JSON.stringify({ ...value, material: 'titanium' });
  expect(readFlow(old)?.material).toBe('clear');
  expect(flow.steps[0]).not.toHaveProperty('svg');
  expect(flowFrame(flow.steps, 0).path).toBe(first);
  expect(flowFrame(flow.steps, 1100).path).not.toBe(first);
  expect(flowFrame(flow.steps, durationOf(flow.steps)).path).toBe(first);
  for (const steps of [
    [],
    Array(41).fill(step),
    [{ ...step, symbol: glyphs.length }],
    [{ ...step, fx: effectCount }],
    [{ ...step, move: 0 }],
    [{ ...step, hold: '2' }],
  ]) {
    expect(readFlow(JSON.stringify({ ...value, steps }))).toBeUndefined();
  }
});

it('holds a readable compass pose at each turn and closes the loading loop', () => {
  expect(materials).toEqual(['clear', 'frost', 'prism']);
  const track = presets.Play;
  const poses = track.map((step) => glyphs[step.symbol]);
  expect(poses).toEqual([
    'r',
    'o',
    'squircle',
    'square',
    'x',
    'arrow',
    'up',
    'right',
    'play',
    'triangle',
  ]);
  let ms = 0;
  for (const step of track) {
    const pose = glyphs[step.symbol];
    const path = contour(pose, pose, 0, 1);
    expect(flowFrame(track, ms + step.hold * 500).path).toBe(path);
    ms += (step.hold + step.move) * 1000;
  }
  expect(flowFrame(track, ms).path).toBe(first);
  expect(durationOf(presets.Sprint)).toBeLessThan(durationOf(track));
});

it('keeps the legacy indices and imports every new preset without a broken seam', () => {
  expect(glyph.arrow).toBe(7);
  expect(glyph.o).toBe(8);
  const distinct = new Set(glyphs.map((g) => contour(g, g, 0, 1)));
  expect(distinct.size).toBe(glyphs.length);
  for (const steps of Object.values(presets)) {
    const flow = readFlow(
      JSON.stringify({ format: 'rox-one', version: 4, steps })
    );
    expect(flow?.steps).toEqual(steps);
    expect(flowFrame(steps, durationOf(steps))).toEqual(flowFrame(steps, 0));
  }
  for (const a of glyphs) {
    for (const b of glyphs) {
      for (let effect = 57; effect <= effectCount; effect++) {
        const path = contour(a, b, 0.5, effect);
        if (/NaN|Infinity|undefined/.test(path))
          throw Error(`${a}/${b}/${effect}`);
      }
    }
  }
});

it('exports explicit hold coordinates and the same motion for everyone', () => {
  for (const steps of Object.values(presets)) {
    const svg = productSvg('clear', undefined, true, steps);
    expect(svg).not.toContain('prefers-reduced-motion');
    expect(svg).toContain(`dur="${durationOf(steps)}ms"`);
    const times = svg
      .match(/keyTimes="([^"]+)"/)?.[1]
      .split(';')
      .map(Number);
    expect(times?.[0]).toBe(0);
    expect(times?.at(-1)).toBe(1);
    expect(times?.every((time, i) => !i || time > times[i - 1])).toBe(true);
    expect(svg.match(/values="([^"]+)"/)?.[1].split(';')).toHaveLength(
      times?.length ?? 0
    );
  }
});

it('turns through a horizontal pose instead of flattening two opposing arrows', () => {
  const left = contour('left', 'left', 0, 1);
  for (const effect of [1, 18, 19, 24, 25]) {
    expect(contour('up', 'down', 0.5, effect)).toBe(left);
  }
});

it('scrubs the last transition into the first pose without including its hold', () => {
  const steps = [
    { symbol: glyph.play, fx: 60, hold: 2, move: 0.5 },
    { symbol: glyph.right, fx: 64, hold: 1, move: 0.25 },
  ];
  expect(transitionFrame(steps, 1, 0.5)).toBe(flowFrame(steps, 3625).path);
  expect(transitionFrame(steps, 1, 1)).toBe(flowFrame(steps, 0).path);
  const one = steps.slice(1);
  expect(transitionFrame(one, 0, 0.5)).toBe(flowFrame(one, 1125).path);
  expect(transitionFrame(one, 0, 1)).toBe(transitionFrame(one, 0, 0));
});
