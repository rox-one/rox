import { t } from '@app/lib/i18n';
import type { DatabaseRowMutation } from './table';
import {
  type DatabaseWriteFailure,
  databaseWriteMessage,
} from './write-failure';

/** A saved record outside the currently loaded rows. */
export type HiddenSavedRecord = {
  rowId: string;
  created: boolean;
  /** The record was created, but the view has no column to type its first value in. */
  noEditableColumns?: boolean;
  /** More pages remain, so absence does not prove a filter exclusion. */
  unloaded?: boolean;
};

/** The notice for a change that did not save; `uncertain` when a new row may be saved already. */
export function saveFailureNotice(
  failure: DatabaseWriteFailure,
  label: string
): { uncertain: boolean; title: string; message: string; actionLabel: string } {
  if (failure.kind === 'outcome-unknown')
    return {
      uncertain: true,
      title: t('databaseEditor.rowMaybeSaved'),
      message: t('databaseEditor.rowMaybeSavedHint'),
      actionLabel: t('databaseView.refresh'),
    };
  return {
    uncertain: false,
    title: t('databaseEditor.saveFailed', { label }),
    message: databaseWriteMessage(failure),
    actionLabel: t('common.retry'),
  };
}

/** The notice for a new record whose first values did not save. */
export function draftFailureNotice(
  uncertain: boolean,
  error: string | undefined
): { message: string; actionLabel: string } {
  return uncertain
    ? {
        message: t('databaseEditor.rowMaybeSavedDraft'),
        actionLabel: t('databaseView.refresh'),
      }
    : { message: error ?? '', actionLabel: t('common.retry') };
}

/**
 * The notice for a saved record the view no longer shows. Without a
 * `message`, the record is outside the view's filters, and the notice names it.
 */
export function hiddenRecordNotice(saved: HiddenSavedRecord | undefined): {
  title: string;
  message?: string;
} {
  const title = hiddenRecordTitle(saved);
  if (saved?.noEditableColumns)
    return {
      title,
      message: t('databaseEditor.noEditableColumns'),
    };
  if (saved?.unloaded)
    return { title, message: t('databaseEditor.openToEdit') };
  return { title };
}

function hiddenRecordTitle(saved: HiddenSavedRecord | undefined) {
  if (saved?.created)
    return saved.noEditableColumns || saved.unloaded
      ? t('databaseEditor.recordCreated')
      : t('databaseEditor.recordCreatedOutside');
  return saved?.unloaded
    ? t('databaseEditor.recordSaved')
    : t('databaseEditor.recordSavedOutside');
}

/** A failed change to this record, not to another row the record panel does not show. */
export function recordSaveError(
  failed: { mutation: DatabaseRowMutation; label: string } | undefined,
  rowId: string
): string | undefined {
  return failed?.mutation.kind === 'cell' && failed.mutation.rowId === rowId
    ? t('databaseEditor.recordChangeNotSaved', { label: failed.label })
    : undefined;
}

/** Why the record panel shows a record the filtered view does not. */
export function outsideViewReason(canEdit: boolean): string {
  return canEdit
    ? t('databaseEditor.outsideViewEditing')
    : t('databaseEditor.outsideViewReading');
}
