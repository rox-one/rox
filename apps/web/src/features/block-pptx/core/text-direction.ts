/**
 * PowerPoint's Text Direction choices (Home ▸ Paragraph, the Format pane's
 * Text Box section, and the table Layout tab), as `formatBody` directions.
 */

import { t } from '@app/lib/i18n';
import type { TextDirection, TextDirectionName } from '@core/pptx-engine/types';

/** The menu's choices, in PowerPoint's order and wording. */
export const TEXT_DIRECTIONS: { value: TextDirection; label: string }[] = [
  {
    value: 'horz',
    get label() {
      return t('presentationEditor.textHorizontal');
    },
  },
  {
    value: 'vert',
    get label() {
      return t('presentationEditor.rotateAllText90Degrees');
    },
  },
  {
    value: 'vert270',
    get label() {
      return t('presentationEditor.rotateAllText270Degrees');
    },
  },
  {
    value: 'wordArtVert',
    get label() {
      return t('presentationEditor.stacked');
    },
  },
];

/** Directions only East Asian and WordArt text uses (shown when current). */
const OTHER_DIRECTIONS: { value: TextDirection; label: string }[] = [
  {
    value: 'eaVert',
    get label() {
      return t('presentationEditor.verticalEastAsian');
    },
  },
  {
    value: 'mongolianVert',
    get label() {
      return t('presentationEditor.mongolianVertical');
    },
  },
  {
    value: 'wordArtVertRtl',
    get label() {
      return t('presentationEditor.stackedRightToLeft');
    },
  },
];

/** `name` as `formatBody` takes it, or undefined for one the editor has no choice for. */
export const knownDirection = (
  name: TextDirectionName
): TextDirection | undefined =>
  [...TEXT_DIRECTIONS, ...OTHER_DIRECTIONS].find((d) => d.value === name)
    ?.value;

/** The choices to offer when `current` is the selection's direction. */
export const directionChoices = (current: TextDirectionName) => [
  ...TEXT_DIRECTIONS,
  ...OTHER_DIRECTIONS.filter((d) => d.value === current),
];
