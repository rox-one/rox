import { t } from '@app/lib/i18n';
import { match } from 'ts-pattern';
import type { LayoutRefusal } from './form-layout';
import type { FormLayout, FormSection } from './form-model';

/** Names the builder shows for sections and columns. */
export type LayoutNames = {
  section: (sectionId: string) => string;
  column: (columnId: string) => string;
};

/**
 * A section's number as its card shows it: question sections and gates
 * count separately, from 1. 0 when the layout has no such section.
 */
export function sectionPosition(layout: FormLayout, sectionId: string): number {
  const section = layout.sections.find((item) => item.id === sectionId);
  if (!section) return 0;
  return (
    layout.sections
      .filter((item) => item.kind === section.kind)
      .findIndex((item) => item.id === sectionId) + 1
  );
}

/** A section's name as the outline shows it: its title, or its place. */
export function sectionName(layout: FormLayout, sectionId: string): string {
  const section = layout.sections.find((item) => item.id === sectionId);
  if (!section) return t('formEditor.thisSection');
  if (section.title.trim()) return section.title.trim();
  const position = sectionPosition(layout, sectionId);
  return match(section.kind)
    .with('questions', () =>
      t('formEditor.sectionNumber', { number: position })
    )
    .with('gate', () => t('formEditor.gateNumber', { number: position }))
    .with('booking', () => t('formEditor.booking'))
    .exhaustive();
}

/** Where a questions section leads: the gates checked, then the next section or submit. */
export function routingLine(layout: FormLayout, sectionId: string): string {
  const index = layout.sections.findIndex((item) => item.id === sectionId);
  const later = layout.sections.slice(index + 1);
  const nextAt = later.findIndex((item) => item.kind === 'questions');
  const gates = (nextAt < 0 ? later : later.slice(0, nextAt)).filter(
    (item) => item.kind === 'gate'
  ).length;
  if (nextAt < 0) {
    const booking = later.some((item) => item.kind === 'booking');
    if (gates > 0)
      return booking
        ? t('formEditor.routeGatesSubmitBook', { count: gates })
        : t('formEditor.routeGatesSubmit', { count: gates });
    return booking
      ? t('formEditor.routeSubmitBook')
      : t('formEditor.routeSubmit');
  }
  const next = later[nextAt];
  const section = sectionPosition(layout, next.id);
  const route =
    gates > 0
      ? t('formEditor.routeGatesSection', { count: gates, section })
      : t('formEditor.routeSection', { section });
  return next.showWhen
    ? withSkip(route, layout, later.slice(nextAt + 1))
    : route;
}

/** `route` with where a respondent goes past a skipped section, when one step says it; else "skip ahead". */
function withSkip(
  route: string,
  layout: FormLayout,
  later: readonly FormSection[]
): string {
  const nextAt = later.findIndex((item) => item.kind === 'questions');
  const between = nextAt < 0 ? later : later.slice(0, nextAt);
  if (between.some((item) => item.kind === 'gate'))
    return t('formEditor.routeOrAhead', { route });
  if (nextAt < 0)
    return between.some((item) => item.kind === 'booking')
      ? t('formEditor.routeOrSubmitBook', { route })
      : t('formEditor.routeOrSubmit', { route });
  const next = later[nextAt];
  return next.showWhen
    ? t('formEditor.routeOrAhead', { route })
    : t('formEditor.routeOrSection', {
        route,
        section: sectionPosition(layout, next.id),
      });
}

/** Why a layout edit was refused, in the builder's words. */
export function layoutRefusalMessage(
  refusal: LayoutRefusal,
  names: LayoutNames
): string {
  return match(refusal)
    .with({ kind: 'gate-before-question' }, ({ gateSectionId, columnId }) =>
      t('formEditor.refusalGateFirst', {
        section: names.section(gateSectionId),
        question: names.column(columnId),
      })
    )
    .with({ kind: 'condition-before-question' }, ({ sectionId, columnId }) =>
      t('formEditor.refusalConditionFirst', {
        section: names.section(sectionId),
        question: names.column(columnId),
      })
    )
    .with({ kind: 'gate-section' }, () => t('formEditor.refusalGate'))
    .with({ kind: 'booking-section' }, () => t('formEditor.refusalBooking'))
    .with({ kind: 'booking-must-be-last' }, ({ sectionId }) =>
      t('formEditor.refusalBookingLast', { section: names.section(sectionId) })
    )
    .with({ kind: 'column-on-form' }, ({ columnId }) =>
      t('formEditor.refusalOnForm', { question: names.column(columnId) })
    )
    .with({ kind: 'unknown-question' }, () => t('formEditor.questionGone'))
    .with({ kind: 'unknown-section' }, () => t('formEditor.sectionGone'))
    .exhaustive();
}

/** Where a question lands, read aloud: "Section 2 (Details), position 1 of 3". */
export function placementDescription(
  layout: FormLayout,
  questionId: string,
  placement: { sectionId: string; index: number }
): string {
  const section = layout.sections.find(
    (item) => item.id === placement.sectionId && item.kind === 'questions'
  );
  if (!section) return '';
  const others = section.questions.filter(
    (question) => question.id !== questionId
  ).length;
  const title = section.title.trim();
  const place = {
    number: sectionPosition(layout, section.id),
    position: placement.index + 1,
    total: others + 1,
  };
  return title
    ? t('formEditor.placementTitled', { ...place, title })
    : t('formEditor.placement', place);
}
