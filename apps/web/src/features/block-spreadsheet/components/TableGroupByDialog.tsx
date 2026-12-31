import { t } from '@app/lib/i18n';
import type { TableCellText } from '@rox-one/spreadsheet/table-filters';
import {
  GROUP_SUMMARIES,
  type GroupSummary,
  percentSummary,
  summarize,
} from '@rox-one/spreadsheet/table-groups';
import { Button } from '@ui/components/Button';
import { OptionSelect } from '@ui/components/OptionSelect';
import { For, Show } from 'solid-js';
import { shownNumber, summaryLabel } from '../core/spreadsheet-labels';
import type { TableGroupView } from '../core/table-types';
import { SpreadsheetDialog } from './SpreadsheetDialog';

// Written as the sheet writes its own values.
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 1,
});

function Picker<Value extends number | GroupSummary>(props: {
  label: string;
  choices: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <label class="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-ink-muted">
      {props.label}
      <OptionSelect
        label={props.label}
        size="row"
        options={props.choices.map(({ value, label }) => ({
          value: String(value),
          label,
        }))}
        value={String(props.value)}
        onChange={(key) => {
          const choice = props.choices.find(
            ({ value }) => String(value) === key
          );
          if (choice) props.onChange(choice.value);
        }}
      />
    </label>
  );
}

/**
 * A table's rows grouped by one column's values, as Google Sheets' group by
 * view shows them, with another column summarized for each group. Choosing a
 * group filters the table to it.
 */
export function TableGroupByDialog(props: {
  view: TableGroupView | undefined;
  /** The table's column names, from its first column. */
  columns: string[];
  /** The sheet column of the table's first column. */
  left: number;
  groups: { value: string; rows: number[]; cells: TableCellText[] }[];
  readonly: boolean;
  /** A sum, average, min or max in the summarized column's format. */
  format: (value: number) => string;
  onChange: (view: Partial<Omit<TableGroupView, 'table'>>) => void;
  onShowGroup: (value: string | undefined) => void;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const columnChoices = () =>
    props.columns.map((label, index) => ({ value: props.left + index, label }));
  const shown = (value: number | undefined, summary: GroupSummary) =>
    value === undefined
      ? '—'
      : percentSummary(summary)
        ? percent.format(value)
        : ['sum', 'average', 'min', 'max'].includes(summary)
          ? props.format(value)
          : shownNumber(value);
  return (
    <SpreadsheetDialog
      open={!!props.view}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      onRestoreFocus={props.onRestoreFocus}
      position="center"
      class="w-[34rem] max-w-[calc(100vw-2rem)]"
    >
      <Show when={props.view}>
        {(view) => {
          const summaryHeading = () =>
            t('spreadsheetEditor.summaryOf', {
              summary: summaryLabel(view().summary),
              column: props.columns[view().summaryColumn - props.left] ?? '',
            });
          const all = () => props.groups.flatMap((group) => group.cells);
          return (
            <div class="flex flex-col gap-3 p-5 text-sm">
              <SpreadsheetDialog.Title class="font-semibold">
                {t('spreadsheetEditor.groupByTitle', { table: view().table })}
              </SpreadsheetDialog.Title>
              <SpreadsheetDialog.Description class="text-ink-muted">
                {t('spreadsheetEditor.groupByHint')}
                {props.readonly
                  ? ''
                  : ` ${t('spreadsheetEditor.groupByChoose')}`}
              </SpreadsheetDialog.Description>
              <div class="flex flex-wrap gap-2">
                <Picker
                  label={t('spreadsheetEditor.groupBy')}
                  choices={columnChoices()}
                  value={view().column}
                  onChange={(column) => props.onChange({ column })}
                />
                <Picker
                  label={t('spreadsheetEditor.summarize')}
                  choices={columnChoices()}
                  value={view().summaryColumn}
                  onChange={(summaryColumn) =>
                    props.onChange({ summaryColumn })
                  }
                />
                <Picker
                  label={t('spreadsheetEditor.summaryAs')}
                  choices={GROUP_SUMMARIES.map((value) => ({
                    value,
                    label: summaryLabel(value),
                  }))}
                  value={view().summary}
                  onChange={(summary) => props.onChange({ summary })}
                />
              </div>
              <div class="max-h-[50dvh] overflow-auto rounded-md border border-edge-muted">
                <table class="w-full border-collapse text-left text-sm">
                  <thead class="sticky top-0 bg-panel text-xs text-ink-muted">
                    <tr>
                      <th class="px-3 py-2 font-medium">
                        {props.columns[view().column - props.left]}
                      </th>
                      <th class="px-3 py-2 text-right font-medium">
                        {t('spreadsheetEditor.rows')}
                      </th>
                      <th class="px-3 py-2 text-right font-medium">
                        {summaryHeading()}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={props.groups}>
                      {(group) => (
                        <tr class="border-t border-edge-divider">
                          <td class="max-w-56 truncate px-3 py-1.5">
                            <Show
                              when={!props.readonly}
                              fallback={
                                group.value || t('spreadsheetEditor.blank')
                              }
                            >
                              <button
                                type="button"
                                title={
                                  group.value
                                    ? t('spreadsheetEditor.showOnlyRows', {
                                        value: group.value,
                                      })
                                    : t('spreadsheetEditor.showOnlyBlanks')
                                }
                                class="max-w-full truncate text-left text-accent hover:underline"
                                onClick={() => props.onShowGroup(group.value)}
                              >
                                {group.value || t('spreadsheetEditor.blank')}
                              </button>
                            </Show>
                          </td>
                          <td class="px-3 py-1.5 text-right tabular-nums">
                            {shownNumber(group.rows.length)}
                          </td>
                          <td class="px-3 py-1.5 text-right tabular-nums">
                            {shown(
                              summarize(group.cells, view().summary),
                              view().summary
                            )}
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                  <tfoot class="border-t border-edge-muted font-semibold">
                    <tr>
                      <td class="px-3 py-1.5">
                        {t('spreadsheetEditor.total')}
                      </td>
                      <td class="px-3 py-1.5 text-right tabular-nums">
                        {shownNumber(all().length)}
                      </td>
                      <td class="px-3 py-1.5 text-right tabular-nums">
                        {shown(
                          summarize(all(), view().summary),
                          view().summary
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div class="flex justify-end gap-2">
                <Show when={!props.readonly}>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => props.onShowGroup(undefined)}
                  >
                    {t('spreadsheetEditor.showAllRows')}
                  </Button>
                </Show>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={props.onClose}
                >
                  {t('spreadsheetEditor.close')}
                </Button>
              </div>
            </div>
          );
        }}
      </Show>
    </SpreadsheetDialog>
  );
}
