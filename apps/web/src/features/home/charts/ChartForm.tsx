import { queryErrorMessage } from '@app/features/database-query/core/query';
import { saveQuestionSql } from '@app/features/database-query/queries/app-query-source';
import { createLiveQuerySource } from '@app/features/database-query/queries/query-source';
import { type TranslationKey, t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { useViewerDatabases } from '@queries/storage/databases';
import type { ColumnDetail } from '@service-storage/generated/schemas/columnDetail';
import type { DatabaseDetail } from '@service-storage/generated/schemas/databaseDetail';
import {
  ActionDialogShell,
  Button,
  Dialog,
  OptionSelect,
  type OptionSelectOption,
  Skeleton,
  TextField,
} from '@ui';
import {
  createMemo,
  createSignal,
  Match,
  Show,
  Suspense,
  Switch,
} from 'solid-js';
import type { ChartWidgetId } from '../bento/types';
import { ChartFigure } from './ChartFigure';
import {
  type ChartPeriod,
  type ChartStep,
  chartSql,
  chartWidgetId,
  columnName,
  groupColumns,
  isDateColumn,
  sumColumns,
} from './chart-question';

const TITLE_LENGTH = 80;

const PERIODS = [
  { value: 'day', name: 'home.chartByDay' },
  { value: 'week', name: 'home.chartByWeek' },
  { value: 'month', name: 'home.chartByMonth' },
] as const satisfies readonly { value: ChartPeriod; name: TranslationKey }[];

const columnOptions = (columns: readonly ColumnDetail[]) =>
  columns.map((column) => ({
    value: column.column.id,
    label: columnName(column),
  }));

/** The chosen one, or the first while the choice is not in the list. */
const chosenIn = <T,>(
  list: readonly T[],
  isChosen: (entry: T) => boolean
): T | undefined => list.find(isChosen) ?? list[0];

function Field<Value extends string>(props: {
  name: string;
  options: readonly OptionSelectOption<Value>[];
  value: Value | undefined;
  onChange: (value: Value) => void;
}) {
  return (
    <div class="flex min-w-0 flex-col gap-2">
      <span aria-hidden="true" class="text-sm font-medium text-ink">
        {props.name}
      </span>
      <OptionSelect
        label={props.name}
        size="row"
        class="w-full"
        options={props.options}
        value={props.value}
        onChange={props.onChange}
      />
    </div>
  );
}

/** What to draw and by what, beside the chart as it will be on Home. */
function ChartChoices(props: {
  databases: readonly DatabaseDetail[];
  onMade: (id: ChartWidgetId) => void;
  onClose: () => void;
}) {
  const [databaseId, setDatabaseId] = createSignal<string>();
  const [tableId, setTableId] = createSignal<string>();
  const [sumId, setSumId] = createSignal('');
  const [byId, setById] = createSignal<string>();
  const [period, setPeriod] = createSignal<ChartPeriod>('week');
  const [typedTitle, setTypedTitle] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string>();

  const database = createMemo(() =>
    chosenIn(props.databases, (entry) => entry.database.id === databaseId())
  );
  const tables = () => database()?.tables ?? [];
  const table = createMemo(() =>
    chosenIn(tables(), (entry) => entry.table.id === tableId())
  );
  const sums = createMemo(() => {
    const chosen = table();
    return chosen ? sumColumns(chosen) : [];
  });
  const sum = () => sums().find((column) => column.column.id === sumId());
  const groups = createMemo(() => {
    const chosen = table();
    return chosen ? groupColumns(chosen) : [];
  });
  const by = createMemo(() =>
    chosenIn(groups(), (column) => column.column.id === byId())
  );
  const byDate = () => {
    const column = by();
    return column !== undefined && isDateColumn(column);
  };
  const step = (): ChartStep => (byDate() ? period() : 'value');
  const ownTitle = () => {
    const column = sum();
    return column ? columnName(column) : (table()?.table.name ?? '');
  };
  const title = () => typedTitle().trim() || ownTitle();

  const sql = (named: string) => {
    const from = table();
    const column = by();
    return from && column
      ? chartSql({ table: from, by: column, sum: sum(), title: named })
      : undefined;
  };
  // Typing the name must not read the table again.
  const previewSql = createMemo(() => sql('value'));
  const preview = createLiveQuerySource({
    statement: () => {
      const text = previewSql();
      return text === undefined
        ? undefined
        : { sql: text, databaseId: database()?.database.id };
    },
    databases: () => [...props.databases],
    loadError: () => undefined,
    subscribe: () => {},
  });

  const save = async () => {
    const text = sql(title());
    if (!text || saving()) return;
    const chosen = step();
    setSaving(true);
    setError();
    const saved = await saveQuestionSql({
      sql: text,
      databaseId: database()?.database.id,
    });
    setSaving(false);
    saved.match(
      (queryId) => props.onMade(chartWidgetId(chosen, queryId)),
      (failure) => setError(queryErrorMessage(failure, false))
    );
  };

  return (
    <form
      class="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        fireAndForget(save(), 'home-chart');
      }}
    >
      <ActionDialogShell.Body>
        <FormHeader />
        <div class="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <Field
            name={t('home.chartDatabase')}
            options={props.databases.map((entry) => ({
              value: entry.database.id,
              label: entry.database.name,
            }))}
            value={database()?.database.id}
            onChange={setDatabaseId}
          />
          <Show when={tables().length > 1}>
            <Field
              name={t('home.chartTable')}
              options={tables().map((entry) => ({
                value: entry.table.id,
                label: entry.table.name,
              }))}
              value={table()?.table.id}
              onChange={setTableId}
            />
          </Show>
          <Field
            name={t('home.chartCount')}
            options={[
              { value: '', label: t('home.chartRecords') },
              ...columnOptions(sums()).map((option) => ({
                ...option,
                label: t('home.chartSum', { column: option.label }),
              })),
            ]}
            value={sum()?.column.id ?? ''}
            onChange={setSumId}
          />
          <Show when={by()}>
            {(column) => (
              <Field
                name={t('home.chartBy')}
                options={columnOptions(groups())}
                value={column().column.id}
                onChange={setById}
              />
            )}
          </Show>
          <Show when={byDate()}>
            <Field
              name={t('home.chartPeriod')}
              options={PERIODS.map(({ value, name }) => ({
                value,
                label: t(name),
              }))}
              value={period()}
              onChange={setPeriod}
            />
          </Show>
          <TextField value={typedTitle()} onChange={setTypedTitle}>
            <TextField.Label>{t('home.chartName')}</TextField.Label>
            <TextField.Input
              maxLength={TITLE_LENGTH}
              placeholder={ownTitle()}
            />
          </TextField>
        </div>
        <Show
          when={by()}
          fallback={
            <p role="status" class="text-sm text-ink-muted">
              {t('home.chartNoColumns')}
            </p>
          }
        >
          <section
            aria-label={t('home.chartPreview')}
            class="min-h-72 rounded-2xl border border-edge-muted p-4"
          >
            <p class="mb-2 text-sm font-medium text-ink wrap-break-word">
              {title()}
            </p>
            <ChartFigure source={preview} step={step()} title={title()} />
          </section>
        </Show>
        <Show when={error()}>
          {(text) => (
            <p role="alert" class="text-sm text-failure-ink">
              {text()}
            </p>
          )}
        </Show>
      </ActionDialogShell.Body>
      <ActionDialogShell.Footer>
        <Button type="button" variant="ghost" onClick={() => props.onClose()}>
          {t('home.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={!by() || saving()}>
          {t('home.chartAdd')}
        </Button>
      </ActionDialogShell.Footer>
    </form>
  );
}

const FormHeader = () => (
  <ActionDialogShell.Header>
    <ActionDialogShell.Title>{t('home.chartTitle')}</ActionDialogShell.Title>
    <ActionDialogShell.Description>
      {t('home.chartHelp')}
    </ActionDialogShell.Description>
  </ActionDialogShell.Header>
);

const FormLoading = () => (
  <ActionDialogShell.Body>
    <FormHeader />
    <Skeleton.Root label={t('home.chartLoading')}>
      <Skeleton.Box radius="md" class="h-72 w-full" />
    </Skeleton.Root>
  </ActionDialogShell.Body>
);

type ChartFormProps = {
  onMade: (id: ChartWidgetId) => void;
  onClose: () => void;
};

function FormContent(props: ChartFormProps) {
  const viewer = useViewerDatabases();
  const withTables = createMemo(() =>
    viewer.databases()?.filter((entry) => entry.tables.length > 0)
  );
  const message = () => {
    if (viewer.error()) return t('home.chartDatabasesFailed');
    return withTables()?.length === 0 ? t('home.chartNoDatabases') : undefined;
  };
  return (
    <Switch fallback={<FormLoading />}>
      <Match when={message()}>
        {(text) => (
          <>
            <ActionDialogShell.Body>
              <FormHeader />
              <p role="status" class="text-sm text-ink">
                {text()}
              </p>
            </ActionDialogShell.Body>
            <ActionDialogShell.Footer>
              <Button variant="secondary" onClick={() => props.onClose()}>
                {t('home.chartClose')}
              </Button>
            </ActionDialogShell.Footer>
          </>
        )}
      </Match>
      <Match when={withTables()}>
        {(databases) => (
          <ChartChoices
            databases={databases()}
            onMade={props.onMade}
            onClose={props.onClose}
          />
        )}
      </Match>
    </Switch>
  );
}

/** Asks which numbers of which database to draw on Home. */
export default function ChartForm(props: ChartFormProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      class="w-160"
    >
      <ActionDialogShell>
        <Suspense fallback={<FormLoading />}>
          <FormContent onMade={props.onMade} onClose={props.onClose} />
        </Suspense>
      </ActionDialogShell>
    </Dialog>
  );
}
