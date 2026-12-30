import { t } from '@app/lib/i18n';
import type {
  DatabaseOpsError,
  DatabaseSchemaErrorCode,
} from '@service-storage/databases';
import type { GraphqlEntityMutationErrorCode } from '@service-storage/graphql/generated/graphql';
import { match } from 'ts-pattern';
import type { DatabaseSqlFailure } from '../../../lib/core/database-sql/driver';
import type { ResultError } from '../../../lib/core/util/result';

/** A grid value the column it is written to cannot take. */
export type DatabaseCellFailure =
  | { kind: 'read-only-column' }
  | { kind: 'not-a-number' }
  /** Not `start/end` or one date, or a range that ends before it starts. */
  | { kind: 'not-a-date-range' }
  /** A relation's cells are rows, edited as a relation. */
  | { kind: 'relation-as-entity' }
  /** A multi-valued cell that is not the grid's JSON array of values. */
  | { kind: 'malformed-list' }
  /** An entity column that names no kind of entity, so a bare id cannot be written to it. */
  | { kind: 'untyped-entity' }
  /** The cell holds an option its column's catalog lacks. */
  | { kind: 'unavailable-option' };

/** Why a grid write did not land, or may not have. */
export type DatabaseWriteFailure =
  | DatabaseCellFailure
  /** A new column's first value needs a fresh read of the table. */
  | { kind: 'needs-refresh' }
  /** A mention was picked for a column of another type. */
  | { kind: 'type-mismatch' }
  /** Settling a new column's type from its first value was refused. */
  | { kind: 'type-refused'; errors: ResultError<DatabaseSchemaErrorCode>[] }
  /** The service refused the write, or never answered it. */
  | { kind: 'ops'; error: DatabaseOpsError }
  /** A new row may have been saved before its answer was lost. */
  | { kind: 'outcome-unknown' }
  /** The table is no longer in its database. */
  | { kind: 'table-unavailable' }
  /** The table's schema could not be read again. */
  | { kind: 'schema-unreachable' }
  /** The service answered the write with something other than rows. */
  | { kind: 'unexpected-result' };

/** Why an option or view op did not land. */
export type DatabaseOpFailure =
  | { kind: 'ops'; error: DatabaseOpsError }
  | { kind: 'unexpected-result' }
  /** A number option relabelled with something that is not a number. */
  | { kind: 'not-a-number' }
  /** A colour the palette has no swatch for. */
  | { kind: 'unknown-color' };

/** What an option, view, group or card change was about. */
export type DatabaseOpSubject = 'view' | 'views' | 'group' | 'option' | 'card';

/** The subject as each message names it: "this option". */
function subjectName(of: DatabaseOpSubject): string {
  return match(of)
    .with('view', () => t('databaseEditor.subjectView'))
    .with('views', () => t('databaseEditor.subjectViews'))
    .with('group', () => t('databaseEditor.subjectGroup'))
    .with('option', () => t('databaseEditor.subjectOption'))
    .with('card', () => t('databaseEditor.subjectCard'))
    .exhaustive();
}

/** What an option, view or card change that did not land says. */
export function databaseOpMessage(
  failure: DatabaseOpFailure,
  about: DatabaseOpSubject
): string {
  const subject = subjectName(about);
  return match(failure)
    .returnType<string>()
    .with({ kind: 'ops' }, ({ error }) =>
      match(error.code)
        .with('INVALID_OP', () => error.refusal?.message ?? error.message)
        .with('FORBIDDEN', () => t('databaseEditor.opForbidden', { subject }))
        .with('CONTENDED', () =>
          t('databaseEditor.opBusy', { subject: capitalized(subject) })
        )
        .with('NOT_FOUND', 'GONE', () =>
          t('databaseEditor.opGone', { subject: capitalized(subject) })
        )
        .with('NETWORK_ERROR', () => t('databaseEditor.changeNotSent'))
        .otherwise(() => t('databaseEditor.opFailed', { subject }))
    )
    .with({ kind: 'unexpected-result' }, () =>
      t('databaseEditor.wrongAnswerToChange')
    )
    .with({ kind: 'not-a-number' }, () =>
      t('databaseEditor.opNeedsNumber', { subject: capitalized(subject) })
    )
    .with({ kind: 'unknown-color' }, () =>
      t('databaseEditor.opUnknownColor', { subject: capitalized(subject) })
    )
    .exhaustive();
}

function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/**
 * Reports view-op failures through one toast slot, replacing an open view
 * failure toast in place so consecutive failures (such as a busy sort followed
 * by a busy delete) never show duplicate notices.
 */
export function createViewFailureNotifier(
  show: (message: string, options?: { replace?: number }) => number | undefined
) {
  let activeToastId: number | undefined;
  return (failure: DatabaseOpFailure, subject: DatabaseOpSubject = 'view') => {
    activeToastId = show(databaseOpMessage(failure, subject), {
      replace: activeToastId,
    });
  };
}

/** Why the table's rows could not be read again. */
export type DatabaseReadFailure =
  | DatabaseSqlFailure
  | { kind: 'table-unavailable' };

/** What the grid says about a write that did not land. */
export function databaseWriteMessage(failure: DatabaseWriteFailure): string {
  return match(failure)
    .returnType<string>()
    .with({ kind: 'read-only-column' }, () =>
      t('databaseEditor.propertyReadOnly')
    )
    .with({ kind: 'not-a-number' }, () => t('databaseEditor.expectsNumber'))
    .with({ kind: 'not-a-date-range' }, () => t('databaseEditor.expectsRange'))
    .with({ kind: 'relation-as-entity' }, () =>
      t('databaseEditor.editAsRelation')
    )
    .with({ kind: 'malformed-list' }, () => t('databaseEditor.valueUnreadable'))
    .with({ kind: 'untyped-entity' }, () => t('databaseEditor.untypedLink'))
    .with({ kind: 'unavailable-option' }, () =>
      t('databaseEditor.optionUnavailable')
    )
    .with({ kind: 'needs-refresh' }, () => t('databaseEditor.refreshFirst'))
    .with({ kind: 'type-mismatch' }, () => t('databaseEditor.typeMismatch'))
    .with({ kind: 'type-refused' }, ({ errors }) =>
      match(errors[0])
        .with({ code: 'INVALID_SCHEMA' }, ({ message }) => message)
        .otherwise(() => t('databaseEditor.typeNotSet'))
    )
    .with({ kind: 'ops' }, ({ error }) =>
      match(error.code)
        .with('INVALID_OP', () => error.message)
        .with('FORBIDDEN', () => t('databaseEditor.cannotEditTable'))
        .with('CONTENDED', () => t('databaseEditor.tableBusy'))
        .with('CONFLICT', () => t('databaseEditor.tableChanged'))
        .with('NOT_FOUND', 'GONE', () => t('databaseEditor.tableUnavailable'))
        .with('NETWORK_ERROR', () => t('databaseEditor.changeNotSent'))
        .otherwise(() => t('databaseEditor.changeNotApplied'))
    )
    .with({ kind: 'outcome-unknown' }, () =>
      t('databaseEditor.draftMaybeSaved')
    )
    .with({ kind: 'table-unavailable' }, () =>
      t('databaseEditor.tableUnavailable')
    )
    .with({ kind: 'schema-unreachable' }, () =>
      t('databaseEditor.tableRereadFailed')
    )
    .with({ kind: 'unexpected-result' }, () =>
      t('databaseEditor.wrongAnswerToEdit')
    )
    .exhaustive();
}

/** What the grid says about rows it could not read. */
export function databaseReadMessage(failure: DatabaseReadFailure): string {
  return match(failure)
    .returnType<string>()
    .with({ kind: 'engine' }, { kind: 'crash' }, ({ message }) => message)
    .with({ kind: 'fetch' }, () => t('databaseEditor.rowsLoadFailed'))
    .with({ kind: 'rejected' }, ({ message }) => message)
    .with({ kind: 'scope-changed' }, () => t('databaseEditor.accessChanged'))
    .with({ kind: 'read-only' }, { kind: 'cancelled' }, () =>
      t('databaseEditor.tryRefreshing')
    )
    .with({ kind: 'table-unavailable' }, () =>
      t('databaseEditor.tableUnavailable')
    )
    .exhaustive();
}

/** Why renaming or deleting a database did not land. */
export type DatabaseEntityFailure =
  | { kind: 'empty-name' }
  /** The service refused, in its own words. */
  | {
      kind: 'refused';
      errorCode: GraphqlEntityMutationErrorCode;
      message: string;
    }
  | { kind: 'unreachable' };

export function databaseEntityMessage(
  failure: DatabaseEntityFailure,
  action: 'rename' | 'delete'
): string {
  return match(failure)
    .returnType<string>()
    .with({ kind: 'empty-name' }, () => t('databaseEditor.nameRequired'))
    .with({ kind: 'refused', errorCode: 'FORBIDDEN' }, () =>
      match(action)
        .with('rename', () => t('databaseEditor.cannotRenameDatabase'))
        .with('delete', () => t('databaseEditor.cannotDeleteDatabase'))
        .exhaustive()
    )
    .with({ kind: 'refused', errorCode: 'NOT_FOUND' }, () =>
      t('databaseEditor.databaseGone')
    )
    .with({ kind: 'refused' }, ({ message }) => message)
    .with({ kind: 'unreachable' }, () =>
      match(action)
        .with('rename', () => t('databaseEditor.databaseRenameFailed'))
        .with('delete', () => t('databaseEditor.databaseDeleteFailed'))
        .exhaustive()
    )
    .exhaustive();
}
