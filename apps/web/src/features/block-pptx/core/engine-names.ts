/**
 * Names the engine gives table styles and SmartArt, in the interface
 * language. The engine names them in PowerPoint's English; names it does not
 * make (a style of the file's own) read as they are.
 */

import { type TranslationKey, t } from '@app/lib/i18n';

const TABLE_STYLES = {
  Themed: 'presentationEditor.tableStyleThemed',
  Light: 'presentationEditor.tableStyleLight',
  Medium: 'presentationEditor.tableStyleMedium',
  Dark: 'presentationEditor.tableStyleDark',
} as const;

/** `name - Accent 1`, or `name - Accent 1/Accent 2`. */
function withAccents(name: string, accent?: string, second?: string): string {
  if (!accent) return name;
  return second
    ? t('presentationEditor.nameWithTwoAccents', { name, accent, second })
    : t('presentationEditor.nameWithAccent', { name, accent });
}

/** A table style's name: `Medium Style 2 - Accent 1`. */
export function tableStyleName(name: string): string;
export function tableStyleName(name: string | undefined): string | undefined;
export function tableStyleName(name: string | undefined) {
  if (name === 'No Style, No Grid')
    return t('presentationEditor.tableStyleNone');
  if (name === 'No Style, Table Grid')
    return t('presentationEditor.tableStyleGrid');
  const m =
    /^(Themed|Light|Medium|Dark) Style (\d)(?: - Accent (\d)(?:\/Accent (\d))?)?$/.exec(
      name ?? ''
    );
  if (!m) return name;
  const kind = m[1] as keyof typeof TABLE_STYLES;
  return withAccents(t(TABLE_STYLES[kind], { number: m[2] }), m[3], m[4]);
}

const SMARTART: Record<string, TranslationKey> = {
  'Basic Block List': 'presentationEditor.artBasicBlockList',
  'Vertical Bullet List': 'presentationEditor.artVerticalBulletList',
  'Horizontal Bullet List': 'presentationEditor.artHorizontalBulletList',
  'Basic Process': 'presentationEditor.artBasicProcess',
  'Basic Chevron Process': 'presentationEditor.artBasicChevronProcess',
  'Basic Cycle': 'presentationEditor.artBasicCycle',
  'Basic Radial': 'presentationEditor.artBasicRadial',
  Hierarchy: 'presentationEditor.artHierarchy',
  'Organization Chart': 'presentationEditor.artOrganizationChart',
  'Table Hierarchy': 'presentationEditor.artTableHierarchy',
  'Basic Venn': 'presentationEditor.artBasicVenn',
  'Basic Pyramid': 'presentationEditor.artBasicPyramid',
  'Stacked List': 'presentationEditor.artStackedList',
  'Vertical Arrow List': 'presentationEditor.artVerticalArrowList',
  'Vertical Chevron List': 'presentationEditor.artVerticalChevronList',
  'Continuous Block Process': 'presentationEditor.artContinuousBlockProcess',
  'Text Cycle': 'presentationEditor.artTextCycle',
  'Upward Arrow': 'presentationEditor.artUpwardArrow',
  'Pyramid List': 'presentationEditor.artPyramidList',
  'Titled Matrix': 'presentationEditor.artTitledMatrix',
  'Dark 1 Outline': 'presentationEditor.artDarkOneOutline',
  'Dark 2 Outline': 'presentationEditor.artDarkTwoOutline',
  'Dark 2 Fill': 'presentationEditor.artDarkTwoFill',
  'Colorful - Accent Colors': 'presentationEditor.artColorfulAccents',
  'Colored Outline': 'presentationEditor.artColoredOutline',
  'Colored Fill': 'presentationEditor.artColoredFill',
  'Gradient Range': 'presentationEditor.artGradientRange',
  'Gradient Loop': 'presentationEditor.artGradientLoop',
  'Transparent Gradient Range':
    'presentationEditor.artTransparentGradientRange',
  'Simple Fill': 'presentationEditor.artSimpleFill',
  'White Outline': 'presentationEditor.artWhiteOutline',
  'Subtle Effect': 'presentationEditor.artSubtleEffect',
  'Moderate Effect': 'presentationEditor.artModerateEffect',
  'Intense Effect': 'presentationEditor.artIntenseEffect',
};

/** The name of a SmartArt layout, style or color variation. */
export function smartArtName(name: string): string;
export function smartArtName(name: string | undefined): string | undefined;
export function smartArtName(name: string | undefined) {
  if (name === undefined) return undefined;
  const range = /^Colorful Range - Accent Colors (\d) to (\d)$/.exec(name);
  if (range)
    return t('presentationEditor.artColorfulRange', {
      from: range[1],
      to: range[2],
    });
  const m = /^(.+?)(?: - Accent (\d))?$/.exec(name);
  const key = m && SMARTART[m[1]];
  return key ? withAccents(t(key), m[2]) : name;
}
