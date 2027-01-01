import Color from 'colorjs.io';
import { expect, it } from 'vitest';
import { finishes, night } from './finish';
import { movingMark } from './mark-svg';
import {
  busy,
  calm,
  letterAt,
  letters,
  outlines,
  signatureMs,
  starts,
  steps,
  turnsAt,
} from './signature';

const numbers = (path: string) => (path.match(/-?[\d.]+/g) ?? []).map(Number);
const beat = calm.hold + calm.move;

it('rests on R, O and X and ends the loop where it began', () => {
  for (const [i, letter] of letters.entries()) {
    const rest = outlines(turnsAt(i * beat + calm.hold / 2));
    expect(rest).toEqual(outlines(letter));
  }
  expect(new Set(letters.map((turns) => outlines(turns).join())).size).toBe(3);
  expect(outlines(turnsAt(signatureMs - 0.01))).toEqual(outlines(letters[0]));
  expect(turnsAt(signatureMs)).toEqual(turnsAt(0));
});

it('only turns forward, every quarter in every step', () => {
  expect(steps.flat().every((turn) => turn >= 1 && turn <= 4)).toBe(true);
  let previous = turnsAt(0);
  for (let ms = 10; ms < signatureMs; ms += 10) {
    const turns = turnsAt(ms);
    for (const [q, turn] of turns.entries()) {
      expect(turn).toBeGreaterThanOrEqual(previous[q] - 1e-9);
      // No jump between two frames.
      expect(turn - previous[q]).toBeLessThan(0.2);
    }
    previous = turns;
  }
  for (let i = 1; i < starts.length; i++)
    expect(turnsAt(i * beat)).toEqual(starts[i]);
});

it('never leaves the tile', () => {
  for (let ms = 0; ms < signatureMs; ms += 20) {
    const all = outlines(turnsAt(ms)).flatMap(numbers);
    expect(all.every(Number.isFinite)).toBe(true);
    expect(Math.max(...all)).toBeLessThan(90);
  }
});

it('keeps to the 40 ms step of the exported packs', () => {
  for (const { hold, move } of [calm, busy])
    expect([hold % 40, move % 40]).toEqual([0, 0]);
  expect(letterAt(0).rest).toBe(calm.hold);
});

it('exports the same loop without script', () => {
  const svg = movingMark(['#000', '#fff', '#00f']);
  expect(svg).not.toMatch(/NaN|undefined/);
  const tracks = [...svg.matchAll(/keyTimes="([^"]+)" values="([^"]+)"/g)];
  expect(tracks).toHaveLength(4);
  expect([...svg.matchAll(/fill="([^"]+)"/g)].map(([, fill]) => fill)).toEqual([
    '#000',
    '#fff',
    '#000',
    '#00f',
  ]);
  for (const [q, [, keys, values]] of tracks.entries()) {
    const times = keys.split(';').map(Number);
    const angles = values.split(';').map(Number);
    expect([times[0], times.at(-1)]).toEqual([0, 1]);
    expect(angles).toHaveLength(times.length);
    expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
    for (const [i, time] of times.slice(0, -1).entries())
      expect(angles[i] / 90).toBeCloseTo(turnsAt(time * signatureMs)[q], 3);
    expect((angles.at(-1) ?? 0) % 360).toBe((letters[0][q] * 90) % 360);
  }
});

it('paints three different colors that read on every tile', () => {
  for (const finish of [...Object.values(finishes), night]) {
    expect(new Set(finish.tones).size).toBe(3);
    for (const tone of finish.tones)
      for (const tile of [finish.sky, finish.base])
        expect(new Color(tone).contrast(tile, 'WCAG21')).toBeGreaterThanOrEqual(
          3
        );
  }
});
