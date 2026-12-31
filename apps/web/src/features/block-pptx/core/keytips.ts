/**
 * KeyTips: the letters PowerPoint shows on the ribbon after Alt (or F10),
 * typed to open a tab and run its commands without the mouse. Tabs and the
 * common commands keep PowerPoint's letters; the rest are given letters from
 * their names, never one that starts another (so typing always resolves).
 */

import { type TranslationKey, t } from '@app/lib/i18n';
import type { MachineDef, Transition } from '@rox-one/machine';
import { match } from 'ts-pattern';

/** PowerPoint's tab KeyTips. */
export const TAB_KEYTIPS: Readonly<Record<string, string>> = {
  home: 'H',
  insert: 'N',
  design: 'G',
  transitions: 'K',
  animations: 'A',
  slideshow: 'S',
  review: 'R',
  view: 'W',
  'slide-master': 'M',
  'shape-format': 'JD',
  'picture-format': 'JP',
  'table-design': 'JT',
  'table-layout': 'JL',
  'chart-design': 'JC',
  'smartart-design': 'JS',
  equation: 'JE',
};

/**
 * PowerPoint's KeyTips for common commands, by the name they carry on the
 * ribbon. PowerPoint keeps the same letters in every language.
 */
const COMMAND_KEYTIPS: readonly (readonly [TranslationKey, string])[] = [
  ['presentationEditor.paste', 'V'],
  ['presentationEditor.cut', 'X'],
  ['presentationEditor.copy', 'C'],
  ['presentationEditor.formatPainter', 'FP'],
  ['presentationEditor.newSlide', 'I'],
  ['presentationEditor.layout', 'L'],
  ['presentationEditor.section', 'T'],
  ['presentationEditor.fontTitle', 'FF'],
  ['presentationEditor.fontSize', 'FS'],
  ['presentationEditor.increaseFontSize', 'FG'],
  ['presentationEditor.decreaseFontSize', 'FK'],
  ['presentationEditor.clearFormatting', 'E'],
  ['presentationEditor.bold', '1'],
  ['presentationEditor.italic', '2'],
  ['presentationEditor.underline', '3'],
  ['presentationEditor.strikethrough', '4'],
  ['presentationEditor.characterSpacing', '6'],
  ['presentationEditor.changeCase', '7'],
  ['presentationEditor.fontColor', 'FC'],
  ['presentationEditor.bullets', 'U'],
  ['presentationEditor.numbering', 'N'],
  ['presentationEditor.decreaseListLevel', 'AO'],
  ['presentationEditor.increaseListLevel', 'AI'],
  ['presentationEditor.lineSpacing', 'K'],
  ['presentationEditor.alignLeft', 'AL'],
  ['presentationEditor.center', 'AC'],
  ['presentationEditor.alignRight', 'AR'],
  ['presentationEditor.justify', 'AJ'],
  ['presentationEditor.textDirection', 'AT'],
  ['presentationEditor.alignText', 'AV'],
  ['presentationEditor.shapes', 'SH'],
  ['presentationEditor.arrange', 'G'],
  ['presentationEditor.shapeFill', 'SF'],
  ['presentationEditor.shapeOutline', 'SO'],
  ['presentationEditor.shapeEffects', 'SE'],
  ['presentationEditor.find', 'FD'],
  ['presentationEditor.replace', 'R'],
  ['presentationEditor.table', 'T'],
  ['presentationEditor.pictures', 'P'],
  ['presentationEditor.textBox', 'X'],
  ['presentationEditor.chart', 'C'],
  ['presentationEditor.linkTitle', 'IL'],
  ['presentationEditor.headerAndFooter', 'H'],
  ['presentationEditor.equation', 'E'],
];

/** Commands named alike in every language. */
const PRODUCT_KEYTIPS: Readonly<Record<string, string>> = {
  smartart: 'M',
  wordart: 'W',
};

const plainName = (label: string) =>
  label.trim().replace(/…$/, '').toLowerCase();

/** PowerPoint's KeyTip for a command, if it has one. */
export function preferredKeyTip(label: string): string | undefined {
  const name = plainName(label);
  return (
    PRODUCT_KEYTIPS[name] ??
    COMMAND_KEYTIPS.find(([key]) => plainName(t(key)) === name)?.[1]
  );
}

/** The Latin letter a Cyrillic one is typed for: KeyTips are Latin. */
const LATIN: Readonly<Record<string, string>> = {
  А: 'A',
  Б: 'B',
  В: 'V',
  Г: 'G',
  Д: 'D',
  Е: 'E',
  Ё: 'E',
  Ж: 'Z',
  З: 'Z',
  И: 'I',
  Й: 'Y',
  К: 'K',
  Л: 'L',
  М: 'M',
  Н: 'N',
  О: 'O',
  П: 'P',
  Р: 'R',
  С: 'S',
  Т: 'T',
  У: 'U',
  Ф: 'F',
  Х: 'H',
  Ц: 'C',
  Ч: 'C',
  Ш: 'S',
  Щ: 'S',
  Ы: 'Y',
  Э: 'E',
  Ю: 'U',
  Я: 'Y',
};

/** Letters and digits of a name, as upper case Latin. */
function keysOf(label: string): string[] {
  return [...label.toUpperCase()]
    .map((c) => LATIN[c] ?? c)
    .filter((c) => /[A-Z0-9]/.test(c));
}

/**
 * The key pressed, as a KeyTip names it: on a layout without Latin letters
 * (Russian), the letter printed on the same key.
 */
export function keyTipKey(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
  const latin = /^Key([A-Z])$/.exec(e.code)?.[1];
  return latin && !/^[\x20-\x7e]+$/.test(e.key) ? latin : e.key.toUpperCase();
}

/** The first letter of each word of a name, upper case. */
function initialsOf(label: string): string[] {
  return label
    .split(/[\s&/-]+/)
    .map((word) => keysOf(word)[0])
    .filter((c): c is string => c !== undefined);
}

/**
 * KeyTips for controls named `labels`, in order. `preferred` gives a
 * control's own KeyTip (a tab's, or PowerPoint's for a common command),
 * kept when it does not clash. The rest take their first letter when no
 * other control wants it, else two letters from their name. No KeyTip is
 * the start of another, so each typed sequence picks one control.
 */
export function assignKeyTips(
  labels: readonly string[],
  preferred: (label: string, index: number) => string | undefined = (label) =>
    preferredKeyTip(label)
): string[] {
  const tips: (string | undefined)[] = labels.map(() => undefined);
  const taken: string[] = [];
  const free = (tip: string) =>
    !taken.some((other) => other.startsWith(tip) || tip.startsWith(other));
  const take = (index: number, tip: string) => {
    tips[index] = tip;
    taken.push(tip);
  };

  labels.forEach((label, i) => {
    const tip = preferred(label, i);
    if (tip && free(tip)) take(i, tip);
  });

  const open = () => labels.flatMap((_, i) => (tips[i] ? [] : [i]));
  const first = (i: number) => keysOf(labels[i])[0] ?? 'Z';
  for (const i of open()) {
    const letter = first(i);
    const wanted = open().filter((j) => first(j) === letter).length;
    if (wanted === 1 && free(letter)) take(i, letter);
  }

  for (const i of open()) {
    const letter = first(i);
    const seconds = [
      ...initialsOf(labels[i]).slice(1),
      ...keysOf(labels[i]).slice(1),
      ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789',
    ];
    const lead = [letter, ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((l) =>
      seconds.some((s) => free(l + s))
    );
    const second = lead && seconds.find((s) => free(lead + s));
    if (lead && second) take(i, lead + second);
  }
  return tips.map((tip) => tip ?? '');
}

/** What a typed sequence picks: one KeyTip, a start shared by several, or none. */
export type KeyTipMatch =
  | { kind: 'exact'; index: number }
  | { kind: 'partial' }
  | { kind: 'none' };

export function matchKeyTip(
  tips: readonly string[],
  typed: string
): KeyTipMatch {
  const exact = tips.indexOf(typed);
  if (exact >= 0) return { kind: 'exact', index: exact };
  return tips.some((tip) => tip.startsWith(typed))
    ? { kind: 'partial' }
    : { kind: 'none' };
}

/**
 * Where KeyTips are: off, on the tabs, a tab's commands, or an open menu
 * (`depth` counts submenus, so each opens as a new state and is measured).
 */
export type KeyTipState =
  | { t: 'off' }
  | { t: 'tabs' }
  | { t: 'commands' }
  | { t: 'menu'; depth: number };

export type KeyTipLevel = Exclude<KeyTipState['t'], 'off'>;

export type KeyTipEvent =
  /** Alt tapped, or F10: on from off, off from on. */
  | { t: 'toggle' }
  /** A KeyTip ran and opened the next level. */
  | { t: 'opened'; level: 'commands' | 'menu' }
  /** Escape: up a level (off from the tabs). */
  | { t: 'back' }
  | { t: 'close' };

type Step = Transition<KeyTipState, never> | undefined;
const OFF: Step = { state: { t: 'off' } };

/** Where `opened` leads from a level; a menu inside a menu goes one deeper. */
function open(level: 'commands' | 'menu', depth: number): Step {
  return {
    state: level === 'menu' ? { t: 'menu', depth } : { t: 'commands' },
  };
}

export const keyTipsDef: MachineDef<KeyTipState, KeyTipEvent> = {
  off: {
    on: (_, e) =>
      match(e)
        .with({ t: 'toggle' }, (): Step => ({ state: { t: 'tabs' } }))
        .with({ t: 'opened' }, { t: 'back' }, { t: 'close' }, () => undefined)
        .exhaustive(),
  },
  tabs: {
    on: (_, e) =>
      match(e)
        .with({ t: 'opened' }, ({ level }) => open(level, 0))
        .with({ t: 'toggle' }, { t: 'back' }, { t: 'close' }, () => OFF)
        .exhaustive(),
  },
  commands: {
    on: (_, e) =>
      match(e)
        .with({ t: 'opened' }, ({ level }) => open(level, 0))
        .with({ t: 'back' }, (): Step => ({ state: { t: 'tabs' } }))
        .with({ t: 'toggle' }, { t: 'close' }, () => OFF)
        .exhaustive(),
  },
  menu: {
    on: (s, e) =>
      match(e)
        .with({ t: 'opened' }, ({ level }) => open(level, s.depth + 1))
        .with({ t: 'back' }, (): Step => ({ state: { t: 'commands' } }))
        .with({ t: 'toggle' }, { t: 'close' }, () => OFF)
        .exhaustive(),
  },
};
