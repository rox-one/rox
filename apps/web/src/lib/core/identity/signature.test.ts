import { expect, it } from 'vitest';
import { finishes, night } from './finish';
import { contour, pen } from './geometry';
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

it('rests on whole symbols in the order R, play, up, square, oval, O, plus, X', () => {
  expect(signaturePath(0)).toBe(initial);
  expect(signaturePath(signatureMs)).toBe(initial);
  const order = [
    'r',
    'play',
    'up',
    'square',
    'oval',
    'o',
    'plus',
    'x',
  ] as const;
  const poses = signature.map((beat) => beat.path(0));
  expect(new Set(poses).size).toBe(order.length);
  for (const [i, symbol] of order.entries()) {
    const ms = beatStarts[i] + signature[i].hold / 2;
    expect(signaturePath(ms)).toBe(poses[i]);
    // The outline may start at another point, but it fills the same square.
    const box = (path: string) => {
      const all = numbers(path);
      return [Math.min(...all), Math.max(...all)].map(Math.round);
    };
    expect(box(poses[i])).toEqual(box(contour(symbol, symbol, 0, 1)));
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

it('gives every step its own speed and changes color at each', () => {
  expect(new Set(signature.map((beat) => beat.move)).size).toBe(
    signature.length
  );
  for (const [i, beat] of signature.entries()) {
    const next = signature[(i + 1) % signature.length];
    expect(beat.tone).not.toBe(next.tone);
    // Exported tracks sample every 40 ms.
    expect([beat.hold % 40, beat.move % 40]).toEqual([0, 0]);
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
    expect(tones).toHaveLength(4);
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
    'color-mix(in oklch, var(--a), var(--b) 25%)'
  );
  expect(toneHex(['#2586dd', '#0c945c'], { from: 0, to: 1, mix: 1 })).toBe(
    '#0c945c'
  );
});
