import { t } from '@app/lib/i18n';
import type { FormCollaboration } from '@service-storage/generated/schemas/formCollaboration';
import { match } from 'ts-pattern';

/** Turn publication problems into builder copy without exposing storage IDs. */
export function publicationMessage(
  result: FormCollaboration
): string | undefined {
  const problem = result.publicationError;
  if (!problem) return undefined;
  const questions = result.detail.sections.flatMap((section) =>
    section.kind === 'questions' ? section.questions : []
  );
  const columnName = (column: string) => {
    const title = questions.find(
      (question) => question.column === column
    )?.title;
    return title
      ? t('formEditor.namedQuestion', { title })
      : t('formEditor.thatQuestion');
  };
  return match(problem)
    .with({ kind: 'invalidDraft' }, () => t('formEditor.draftUnreadable'))
    .with({ kind: 'pending' }, () => t('formEditor.publishPending'))
    .with({ kind: 'fileUploadNeedsSignIn' }, () =>
      t('formEditor.filesNeedSignIn')
    )
    .with({ kind: 'widgetMismatch' }, ({ question }) => {
      const title = questions.find((item) => item.id === question)?.title;
      return title
        ? t('formEditor.widgetMismatch', { question: title })
        : t('formEditor.widgetMismatchUnnamed');
    })
    .with({ kind: 'layout' }, ({ problem }) =>
      match(problem)
        .with({ kind: 'bookingMustBeLast' }, () => t('formEditor.bookingLast'))
        .with({ kind: 'unknownColumn' }, ({ column }) =>
          t('formEditor.problemDeleted', { question: columnName(column) })
        )
        .with({ kind: 'managedColumn' }, ({ column }) =>
          t('formEditor.problemManaged', { question: columnName(column) })
        )
        .with({ kind: 'repeatedColumn' }, ({ column }) =>
          t('formEditor.problemRepeated', { question: columnName(column) })
        )
        .with({ kind: 'repeatedId' }, () => t('formEditor.repeatedId'))
        .with({ kind: 'gateNamesLaterColumn' }, ({ column }) =>
          t('formEditor.problemBeforeGate', { question: columnName(column) })
        )
        .with({ kind: 'gateRule' }, () => t('formEditor.reviewGateRules'))
        .with({ kind: 'conditionNamesLaterColumn' }, ({ column }) =>
          t('formEditor.problemBeforeCondition', {
            question: columnName(column),
          })
        )
        .with({ kind: 'conditionRule' }, () => t('formEditor.reviewConditions'))
        .with({ kind: 'textTooLong' }, ({ max }) =>
          t('formEditor.textTooLong', { count: max })
        )
        .exhaustive(() => t('formEditor.notPublishedYet'))
    )
    .exhaustive(() => t('formEditor.notPublishedYet'));
}
