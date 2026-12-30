import { t } from '@app/lib/i18n';
import { match } from 'ts-pattern';

/**
 * What the database knows about the forms over a table or asking a column:
 * still reading, unreadable, or their names.
 */
export type FormsUsage =
  | { kind: 'checking' }
  | { kind: 'unknown' }
  | {
      kind: 'known';
      /** Forms asking it as a question (tables: forms writing to it). */
      names: readonly string[];
      /** Forms whose gate or section-condition rules test it. */
      gated: readonly string[];
    };

const quoted = (names: readonly string[]) =>
  names.map((name) => t('databaseEditor.quotedName', { name })).join(', ');

/** The delete-table confirmation's line about forms; never "none" while unsure. */
export function tableDeleteConsequence(usage: FormsUsage): string | undefined {
  return match(usage)
    .with({ kind: 'checking' }, () => t('databaseEditor.checkingFormsWriting'))
    .with({ kind: 'unknown' }, () => t('databaseEditor.formsWritingUnknown'))
    .with({ kind: 'known' }, ({ names }) => {
      if (names.length === 0) return undefined;
      return t('databaseEditor.formsWriting', {
        count: names.length,
        names: quoted(names),
      });
    })
    .exhaustive();
}

/** The delete-column confirmation's line about forms; never "none" while unsure. */
export function columnDeleteNote(usage: FormsUsage): string | undefined {
  return match(usage)
    .with({ kind: 'checking' }, () => t('databaseEditor.checkingFormsAsking'))
    .with({ kind: 'unknown' }, () => t('databaseEditor.formsAskingUnknown'))
    .with({ kind: 'known' }, ({ names, gated }) => {
      const lines = [
        names.length > 0
          ? t('databaseEditor.formsAsking', { names: quoted(names) })
          : undefined,
        gated.length > 0
          ? t('databaseEditor.formsGated', {
              count: gated.length,
              names: quoted(gated),
            })
          : undefined,
      ].filter((line) => line !== undefined);
      return lines.length > 0 ? lines.join(' ') : undefined;
    })
    .exhaustive();
}
