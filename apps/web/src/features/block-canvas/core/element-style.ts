import { t } from '@app/lib/i18n';
import { Result } from 'neverthrow';

/**
 * Reading the computed styles an artifact's editing script reports, for the
 * properties panel, and writing them back as CSS.
 */

/** The number in a CSS length such as `64px`, or undefined for `auto`, `normal`. */
export function pixels(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : undefined;
}

const HEX = (channel: number) =>
  Math.max(0, Math.min(255, Math.round(channel)))
    .toString(16)
    .padStart(2, '0');

/**
 * A computed colour (`rgb(…)`, `rgba(…)`) as `#rrggbb` or `#rrggbbaa`, or
 * `transparent` when fully transparent. Anything else is returned as it is.
 */
export function colorToHex(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(
      value.trim()
    );
  if (!match) return value.trim();

  const [, r, g, b, a] = match;
  const alpha =
    a === undefined
      ? 1
      : a.endsWith('%')
        ? Number.parseFloat(a) / 100
        : Number.parseFloat(a);
  if (alpha === 0) return 'transparent';

  const hex = `#${HEX(Number(r))}${HEX(Number(g))}${HEX(Number(b))}`;
  return alpha < 1 ? `${hex}${HEX(alpha * 255)}` : hex;
}

/** The first family a `font-family` list names, without its quotes. */
export function firstFontFamily(value: string | undefined): string | undefined {
  const first = value?.split(',')[0]?.trim();
  return first ? first.replace(/^["']|["']$/g, '') : undefined;
}

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'inherit',
  'initial',
]);

/** How a family is written in a `font-family` declaration. */
export const fontFamilyValue = (family: string) =>
  GENERIC_FAMILIES.has(family) ? family : `"${family.replaceAll('"', '')}"`;

const decodeComponent = Result.fromThrowable(decodeURIComponent);

/** A family as a font URL writes it; a malformed escape is kept as written. */
const decodedFamily = (encoded: string) =>
  decodeComponent(encoded).unwrapOr(encoded);

/**
 * The font families a deck's stylesheet loads or names: Google Fonts imports
 * and every `font-family` it declares, in the order they appear.
 */
export function stylesheetFontFamilies(css: string): string[] {
  const families: string[] = [];
  const add = (family: string | undefined) => {
    const name = family?.trim();
    if (name && !GENERIC_FAMILIES.has(name) && !families.includes(name))
      families.push(name);
  };

  for (const [, list] of css.matchAll(/[?&]family=([^&"')\s]+)/g))
    add(decodedFamily(list!.split(':')[0]!.replaceAll('+', ' ')));
  for (const [, value] of css.matchAll(/font-family\s*:\s*([^;}]+)/g))
    add(firstFontFamily(value));

  return families;
}

/** The colours a source writes out, as `#hex`, for a palette to offer. */
export function sourceColors(source: string, limit = 24): string[] {
  const colors: string[] = [];
  for (const [color] of source.matchAll(
    /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3})\b/gi
  )) {
    const value = color.toLowerCase();
    if (!colors.includes(value)) colors.push(value);
    if (colors.length >= limit) break;
  }

  return colors;
}

/** The named font weights, in the interface language. */
export const fontWeights = () => [
  { value: '100', label: t('canvasEditor.weightThin') },
  { value: '200', label: t('canvasEditor.weightExtraLight') },
  { value: '300', label: t('canvasEditor.weightLight') },
  { value: '400', label: t('canvasEditor.weightRegular') },
  { value: '500', label: t('canvasEditor.weightMedium') },
  { value: '600', label: t('canvasEditor.weightSemibold') },
  { value: '700', label: t('canvasEditor.weightBold') },
  { value: '800', label: t('canvasEditor.weightExtraBold') },
  { value: '900', label: t('canvasEditor.weightBlack') },
];

const heading = (level: number | string) =>
  t('canvasEditor.headingLevel', { level });

/** The text styles a text element can take, by the tag that gives it. */
export const textStyles = () => [
  { value: 'h1', label: heading(1) },
  { value: 'h2', label: heading(2) },
  { value: 'h3', label: heading(3) },
  { value: 'p', label: t('canvasEditor.styleBody') },
  { value: 'li', label: t('canvasEditor.styleListItem') },
  { value: 'blockquote', label: t('canvasEditor.styleQuote') },
  { value: 'small', label: t('canvasEditor.styleCaption') },
  { value: 'code', label: t('canvasEditor.styleCode') },
];

/** A person-facing name for an element, by its tag. */
export function elementLabel(tag: string): string {
  const style = textStyles().find((option) => option.value === tag);
  if (style) return style.label;
  if (tag === 'section') return t('canvasEditor.slide');
  if (tag === 'img') return t('canvasEditor.image');
  if (tag === 'a') return t('canvasEditor.link');
  if (tag === 'x-shape') return t('canvasEditor.shape');
  if (tag === 'x-icon') return t('canvasEditor.icon');
  if (tag === 'x-connector') return t('canvasEditor.connector');
  if (tag === 'table') return t('canvasEditor.table');
  if (tag === 'svg') return t('canvasEditor.drawing');
  if (tag === 'ul' || tag === 'ol') return t('canvasEditor.list');
  if (tag === 'dc-import') return t('canvasEditor.component');
  if (/^h[4-6]$/.test(tag)) return heading(tag[1]!);
  if (tag === 'span' || tag === 'strong' || tag === 'em')
    return t('canvasEditor.text');
  return t('canvasEditor.box');
}

/** How an element's width or height is set, as the properties panel offers it. */
export type SizeMode = 'auto' | 'hug' | 'fill' | 'fixed';

export const sizeModes = (
  dimension: 'width' | 'height'
): { value: SizeMode; label: string }[] => [
  { value: 'auto', label: t('canvasEditor.sizeAuto') },
  { value: 'hug', label: t('canvasEditor.sizeHug') },
  {
    value: 'fill',
    label:
      dimension === 'width'
        ? t('canvasEditor.sizeFill')
        : t('canvasEditor.sizeFillHeight'),
  },
  { value: 'fixed', label: t('canvasEditor.sizeFixed') },
];

/** The mode a width or height written in a style attribute stands for. */
export function sizeMode(written: string | undefined): SizeMode {
  const value = written?.trim().toLowerCase();
  if (!value || value === 'auto') return 'auto';
  if (value === 'fit-content' || value === 'max-content') return 'hug';
  if (
    value === '100%' ||
    value === 'stretch' ||
    value === '-webkit-fill-available'
  )
    return 'fill';
  return 'fixed';
}

/** The CSS a size mode writes; a fixed size keeps the element's current one. */
export function sizeValue(mode: SizeMode, current: number | undefined) {
  if (mode === 'auto') return null;
  if (mode === 'hug') return 'fit-content';
  if (mode === 'fill') return '100%';
  return `${Math.round(current ?? 100)}px`;
}

/** One value for four sides, or undefined when they differ. */
export function uniformSides(
  styles: Readonly<Record<string, string>>,
  property: 'padding' | 'margin'
): number | undefined {
  const sides = ['top', 'right', 'bottom', 'left'].map((side) =>
    pixels(styles[`${property}-${side}`])
  );
  return sides.every((side) => side === sides[0]) ? sides[0] : undefined;
}

/** A computed line height as a multiple of the font size. */
export function lineHeightRatio(styles: Readonly<Record<string, string>>) {
  const height = pixels(styles['line-height']);
  const size = pixels(styles['font-size']);
  if (height === undefined || !size) return undefined;
  return Math.round((height / size) * 100) / 100;
}
