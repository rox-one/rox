import { flowFrame, presets } from './flow';
import { contour, type Glyph } from './geometry';
import {
  beatStarts,
  signature,
  signatureAt,
  signatureMs,
  signaturePath,
  signatureTone,
  type Tone,
} from './signature';
export type MarkState =
  | 'idle'
  | 'intro'
  | 'loading'
  | 'sync'
  | 'thinking'
  | 'upload'
  | 'download'
  | 'success'
  | 'error';
export const ink = '#4F91BC';
export const errorInk = '#A33957';
export const tile = '#FFFFFF';
export { pen } from './geometry';
export const initial = contour('r', 'r', 0, 21);
const check = 'M25.1 51 42 68 74.9 34';
type Beat = readonly [
  from: Glyph,
  to: Glyph,
  effect: number,
  hold: number,
  move: number,
];
// The widgets on iOS swap still letters on this shorter clock.
export const letterHoldMs = 620;
export const letterMoveMs = 580;
const thinking: Beat[] = [
  ['play', 'triangle', 21, 200, 740],
  ['triangle', 'r', 21, 160, 640],
  ['r', 'oval', 21, 250, 780],
  ['oval', 'play', 21, 160, 800],
];
export const transferMs = 1100;
const duration = (track: Beat[]) =>
  track.reduce((sum, step) => sum + step[3] + step[4], 0);

export { signatureMs };
export const introMs = signatureMs;
export const thinkingMs = duration(thinking);

export function still(state: MarkState) {
  switch (state) {
    case 'upload':
      return 'M50 75V25M27 48 50 25 73 48';
    case 'download':
      return 'M50 25V75M27 52 50 75 73 52';
    case 'success':
      return check;
    case 'error':
      // Keep a clear gap above the dot at tab and menu-bar sizes. An X
      // would be identical to the launch pose in a monochrome template.
      return 'M50 25.1V54M50 74V74.9';
    case 'sync':
      return contour('o', 'o', 0, 27);
    case 'thinking':
      return contour('play', 'play', 0, 30);
    default:
      return initial;
  }
}
function beatAt(track: Beat[], elapsed: number) {
  let t = elapsed % duration(track);
  for (const beat of track) {
    const [, , , hold, move] = beat;
    if (t < hold + move) return { beat, t };
    t -= hold + move;
  }
}
/** Wall time until the first moving contour, including the hold across the loop seam. */
export function holdMs(state: MarkState, ms: number): number {
  if (state === 'loading' || state === 'sync') {
    const loop = state === 'loading' ? presets.Play : presets.Bubble;
    return Math.max(0, flowFrame(loop, ms).delay);
  }
  if (state === 'idle' || state === 'intro')
    return Math.max(0, signatureAt(ms).rest);
  if (state !== 'thinking') return 0;
  const slot = beatAt(thinking, ms);
  return slot ? Math.max(0, slot.beat[3] - slot.t) : 0;
}
function play(track: Beat[], elapsed: number) {
  const slot = beatAt(track, elapsed);
  if (!slot) return initial;
  const [from, to, effect, hold, move] = slot.beat;
  return contour(from, to, (slot.t - hold) / move, effect);
}
export function frame(state: MarkState, ms: number) {
  if (state === 'intro' || state === 'idle') return signaturePath(ms);
  if (state === 'loading') return flowFrame(presets.Play, ms).path;
  if (state === 'sync') return flowFrame(presets.Bubble, ms).path;
  if (state === 'thinking') return play(thinking, ms);
  if (state === 'download' || state === 'upload') {
    const offset =
      (Math.round(4000 * Math.sin((ms * 2 * Math.PI) / transferMs)) / 1000) *
      (state === 'download' ? 1 : -1);
    return state === 'download'
      ? `M50 ${25 + offset}V${75 + offset}M27 ${52 + offset}l23 23 23-23`
      : `M50 ${75 + offset}V${25 + offset}M27 ${48 + offset}l23-23 23 23`;
  }
  return still(state);
}
/** Which colors the letter shows. Only the resting mark has several: a loader
 * or a status keeps the one color that carries its meaning. */
export function toneAt(state: MarkState, ms: number): Tone | undefined {
  if (state === 'idle' || state === 'intro') return signatureTone(ms);
}
/** The mark under the system's reduced-motion setting. Nothing moves or bends:
 * a symbol fades out in place and the next one fades in, on the same clock and
 * in its own color. `delay` is the time until the opacity changes. */
export function calmFrame(state: MarkState, ms: number) {
  if (
    state === 'upload' ||
    state === 'download' ||
    state === 'success' ||
    state === 'error'
  )
    return { path: still(state), opacity: 1, delay: Infinity };
  if (state === 'idle' || state === 'intro') {
    const { beat, next, rest, phase } = signatureAt(ms);
    const shown = phase < 0.5 ? beat : next;
    return {
      path: shown.path(0),
      tone: { from: shown.tone, to: shown.tone, mix: 0 },
      opacity: Math.abs(1 - 2 * phase),
      delay: Math.max(0, rest),
    };
  }
  const slot = beatAt(thinking, ms);
  if (!slot) return { path: initial, opacity: 1, delay: 0 };
  const [from, to, , hold, move] = slot.beat;
  const phase = Math.max(0, slot.t - hold) / move;
  const symbol = phase < 0.5 ? from : to;
  return {
    path: contour(symbol, symbol, 0, 1),
    opacity: Math.abs(1 - 2 * phase),
    delay: Math.max(0, hold - slot.t),
  };
}

/** `calmFrame('idle')` as SVG paths for files that play without the app. */
export function calmLetters(tones: readonly string[]) {
  return signature
    .map((beat, i) => {
      const start = beatStarts[i];
      const leave = start + beat.hold;
      const before = signature[(i || signature.length) - 1].move / 2;
      const gone = leave + beat.move / 2;
      // The first letter fades in again at the end of the loop.
      const times = i
        ? [0, start - before, start, leave, gone, signatureMs]
        : [0, leave, gone, signatureMs - before, signatureMs];
      const values = i ? [0, 0, 1, 1, 0, 0] : [1, 1, 0, 0, 1];
      const keys = times.map(
        (ms) => Math.round((ms / signatureMs) * 1e5) / 1e5
      );
      return `<path stroke="${tones[beat.tone]}" d="${beat.path(0)}" opacity="${values[0]}"><animate attributeName="opacity" dur="${signatureMs}ms" keyTimes="${keys.join(';')}" values="${values.join(';')}" repeatCount="indefinite"/></path>`;
    })
    .join('');
}
// Slot IDs stay independent of the user's choice of resting glyph set.
type Section = readonly [Glyph, Glyph, number, number];
export const sections: Record<string, Section> = {
  home: ['r', 'o', 21, 1],
  'for-you': ['o', 'plus', 2, 51],
  notifications: ['o', 'triangle', 3, 45],
  documents: ['square', 'oval', 4, 44],
  kb: ['square', 'o', 5, 49],
  mail: ['square', 'triangle', 6, 46],
  channels: ['plus', 'square', 7, 48],
  tasks: ['plus', 'x', 8, 55],
  calendar: ['square', 'plus', 9, 50],
  passwords: ['o', 'square', 10, 56],
  extensions: ['square', 'plus', 11, 53],
  agents: ['play', 'r', 12, 54],
  skills: ['triangle', 'play', 13, 38],
  companies: ['square', 'r', 14, 31],
  contacts: ['o', 'oval', 15, 52],
  calls: ['play', 'oval', 16, 39],
  reviews: ['x', 'plus', 17, 47],
  activity: ['o', 'r', 18, 40],
  'booking-links': ['square', 'o', 19, 43],
  external: ['arrow', 'square', 20, 41],
  search: ['o', 'arrow', 33, 42],
  settings: ['plus', 'o', 34, 37],
  create: ['plus', 'square', 35, 36],
};
export function sectionFrame(section: Section, phase: number) {
  const [a, b, enter, leave] = section;
  return phase < 0.5
    ? contour(a, b, 2 * phase, enter)
    : contour(b, a, 2 * phase - 1, leave);
}
