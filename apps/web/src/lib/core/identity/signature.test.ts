import Color from 'colorjs.io';
import { expect, it } from 'vitest';
import { finishes, night } from './finish';
import { contour, pen } from './geometry';
import { STROKES } from './letters';
import { initial } from './motion';
import {
  beatStarts,
  signature,
  signatureMs,
  signaturePath,
  signatureTone,
} from './signature';
import { toneCss, toneHex } from './tone';

const numbers = (path: string) => (path.match(/-?[\d.]+/g) ?? []).map(Number);

/** The square an outline fills. */
const box = (path: string) => {
  const all = numbers(path);
  return [Math.min(...all), Math.max(...all)].map(Math.round);
};

it('spells R, O, X with only a square and a plus in between', () => {
  const order = ['r', 'square', 'o', 'plus', 'x'] as const;
  expect(signature.map((beat) => beat.from)).toEqual(order);
  expect(box(signaturePath(0))).toEqual(box(initial));
  expect(signaturePath(signatureMs)).toBe(signaturePath(0));
  const poses = signature.map((beat) => beat.path(0));
  expect(new Set(poses).size).toBe(order.length);
  for (const [i, symbol] of order.entries()) {
    const ms = beatStarts[i] + signature[i].hold / 2;
    expect(signaturePath(ms)).toBe(poses[i]);
    // The outline may start at another point, but it fills the same square.
    expect(box(poses[i])).toEqual(box(contour(symbol, symbol, 0, 1)));
  }
});

it('rests on the letters longer than on the shapes between them', () => {
  const holds = (letter: boolean) =>
    signature
      .filter((beat) => 'rox'.includes(beat.from) === letter)
      .map((beat) => beat.hold);
  expect(Math.min(...holds(true))).toBeGreaterThan(
    4 * Math.max(...holds(false))
  );
});

it('draws every frame with the same commands, or SVG could not animate it', () => {
  for (let ms = 0; ms < signatureMs; ms += 40) {
    const commands = signaturePath(ms).replace(/[^A-Z]/g, '');
    expect(commands).toBe('MC'.repeat(STROKES));
  }
});

it('never jumps between two frames and never leaves the tile', () => {
  // Every step must end in the picture the next one starts from.
  for (const [i, beat] of signature.entries()) {
    const next = signature[(i + 1) % signature.length];
    const ends = [beat.path(1), next.path(0)].map((path) => {
      const all = numbers(path);
      const xs = all.filter((_, k) => k % 2 === 0);
      const ys = all.filter((_, k) => k % 2 === 1);
      return [xs, ys].flatMap((v) => [Math.min(...v), Math.max(...v)]);
    });
    for (const [k, value] of ends[0].entries())
      expect(Math.abs(value - ends[1][k])).toBeLessThan(0.1);
  }
  for (let ms = 0; ms < signatureMs; ms += 10) {
    const all = numbers(signaturePath(ms));
    expect(all.every(Number.isFinite)).toBe(true);
    expect(Math.min(...all)).toBeGreaterThan(pen / 2);
    expect(Math.max(...all)).toBeLessThan(100 - pen / 2);
  }
});

it('gives every step its own speed', () => {
  expect(new Set(signature.map((beat) => beat.move)).size).toBe(
    signature.length
  );
  // Exported tracks sample every 40 ms.
  for (const beat of signature)
    expect([beat.hold % 40, beat.move % 40]).toEqual([0, 0]);
});

it('shows R, O and X in one color and no hue the finish does not name', () => {
  const at = (from: string) =>
    signatureTone(beatStarts[signature.findIndex((b) => b.from === from)]);
  expect([at('r').from, at('o').from, at('x').from]).toEqual([0, 0, 0]);
  expect([at('square').from, at('plus').from]).toEqual([1, 1]);
  const hue = (color: string) => new Color(color).to('oklch').coords;
  for (const finish of [...Object.values(finishes), night]) {
    const own = finish.tones.slice(0, 2).map((tone) => hue(tone)[2]);
    for (let ms = 0; ms < signatureMs; ms += 20) {
      const tone = signatureTone(ms);
      // Two colors never mix with each other, only with the ink.
      if (tone.mix > 0) expect([tone.from, tone.to]).toContain(2);
      const [, c, h] = hue(toneHex(finish.tones, tone));
      if (c < 0.04) continue;
      expect(Math.min(...own.map((o) => Math.abs(o - h)))).toBeLessThan(12);
    }
  }
});

it('mixes colors through hues that stay readable on the tile', () => {
  const light = (hex: string) =>
    [1, 3, 5]
      .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  for (const finish of [...Object.values(finishes), night]) {
    const tones = finish.tones ?? [];
    expect(tones).toHaveLength(3);
    for (let ms = 0; ms < signatureMs; ms += 40) {
      const color = toneHex(tones, signatureTone(ms));
      for (const tile of [finish.sky, finish.base])
        expect(contrast(color, tile)).toBeGreaterThanOrEqual(3);
    }
  }
});

it('mixes a color written with three digits like the full one', () => {
  const tone = { from: 0, to: 1, mix: 0.4 };
  expect(toneHex(['#094', '#8a3506'], tone)).toBe(
    toneHex(['#009944', '#8a3506'], tone)
  );
});

it('leaves the mix to CSS only while the color changes', () => {
  const tones = ['var(--a)', 'var(--b)'];
  expect(toneCss(tones, { from: 0, to: 1, mix: 0 })).toBe('var(--a)');
  expect(toneCss(tones, { from: 0, to: 1, mix: 1 })).toBe('var(--b)');
  expect(toneCss(tones, { from: 0, to: 1, mix: 0.25 })).toBe(
    'color-mix(in oklab, var(--a), var(--b) 25%)'
  );
  expect(toneHex(['#2586dd', '#0c945c'], { from: 0, to: 1, mix: 1 })).toBe(
    '#0c945c'
  );
});
