/**
 * What the editor tells screen readers: the stage's name and the live
 * announcement of the selection (or, with nothing selected, the slide).
 */

import { t } from '@app/lib/i18n';
import type { ShapeKind, ShapeOutline } from '@core/pptx-engine/types';
import { match } from 'ts-pattern';

/** How a shape kind is spoken. */
export function kindName(kind: ShapeKind): string {
  return match(kind)
    .with('text', () => t('presentationEditor.kindTextBox'))
    .with('shape', () => t('presentationEditor.kindShape'))
    .with('connector', () => t('presentationEditor.kindConnector'))
    .with('picture', () => t('presentationEditor.kindPicture'))
    .with('table', () => t('presentationEditor.kindTable'))
    .with('chart', () => t('presentationEditor.kindChart'))
    .with('diagram', () => t('presentationEditor.kindSmartArt'))
    .with('group', () => t('presentationEditor.kindGroup'))
    .with('object', 'other', () => t('presentationEditor.kindObject'))
    .exhaustive();
}

/** "Slide 2 of 8: Agenda" (a master view names its layouts). */
export function slideName(
  index: number,
  count: number,
  title?: string,
  page: 'slide' | 'layout' = 'slide'
): string {
  const base = t(
    page === 'slide'
      ? 'presentationEditor.slideNOfM'
      : 'presentationEditor.layoutNOfM',
    { number: index + 1, count }
  );
  return title ? `${base}: ${title}` : base;
}

/**
 * The announcement for a selection: one shape by name and kind (and its
 * alt text when it has one), several by count, none by the slide.
 */
export function selectionAnnouncement(
  selected: readonly ShapeOutline[],
  slide: string
): string {
  if (selected.length === 0) return slide;
  if (selected.length > 1)
    return t('presentationEditor.objectsSelected', { count: selected.length });
  const shape = selected[0];
  const alt = shape.altText ? `, ${shape.altText}` : '';
  return t('presentationEditor.selectedObject', {
    item: `${shape.name}, ${kindName(shape.kind)}${alt}`,
  });
}
