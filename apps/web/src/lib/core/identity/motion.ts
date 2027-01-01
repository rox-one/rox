import { contour, type Glyph } from './geometry';
import { busy, calm, letterAt, outlines, turnsAt } from './signature';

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

const check = 'M25.1 51 42 68 74.9 34';
export const transferMs = 1100;

/** States drawn with a line on top of their meaning, not with the mark. */
export type Sign = 'upload' | 'download' | 'success' | 'error';
export const isSign = (state: MarkState): state is Sign =>
  state === 'upload' ||
  state === 'download' ||
  state === 'success' ||
  state === 'error';

const signs: Record<Sign, string> = {
  upload: 'M50 75V25M27 48 50 25 73 48',
  download: 'M50 25V75M27 52 50 75 73 52',
  success: check,
  // Keep a clear gap above the dot at tab and menu-bar sizes. An X would be
  // identical to the last letter in a monochrome template.
  error: 'M50 25.1V54M50 74V74.9',
};
export const still = (sign: Sign) => signs[sign];

/** A transfer bobs in its direction. The other signs stand still. */
export function signFrame(sign: Sign, ms: number) {
  if (sign === 'success' || sign === 'error') return signs[sign];
  const down = sign === 'download';
  const offset =
    (Math.round(4000 * Math.sin((ms * 2 * Math.PI) / transferMs)) / 1000) *
    (down ? 1 : -1);
  return down
    ? `M50 ${25 + offset}V${75 + offset}M27 ${52 + offset}l23 23 23-23`
    : `M50 ${75 + offset}V${25 + offset}M27 ${48 + offset}l23-23 23 23`;
}

/** At rest the mark takes its time. While Rox works it turns without a break. */
const tempoOf = (state: MarkState) =>
  state === 'idle' || state === 'intro' ? calm : busy;

/** The stem, the bowl and the leg of the mark. */
export const markFrame = (state: MarkState, ms: number) =>
  outlines(turnsAt(ms, tempoOf(state)));

/** Time until the quarters turn on. */
export const holdMs = (state: MarkState, ms: number) =>
  isSign(state) ? 0 : Math.max(0, letterAt(ms, tempoOf(state)).rest);

// Slot IDs stay independent of the user's choice of resting glyph set.
type Section = readonly [Glyph, Glyph, number, number];
export const sections: Record<string, Section> = {
  home: ['square', 'o', 21, 1],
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
  agents: ['play', 'o', 12, 54],
  skills: ['triangle', 'play', 13, 38],
  companies: ['square', 'plus', 14, 31],
  contacts: ['o', 'oval', 15, 52],
  calls: ['play', 'oval', 16, 39],
  reviews: ['x', 'plus', 17, 47],
  activity: ['o', 'plus', 18, 40],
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
