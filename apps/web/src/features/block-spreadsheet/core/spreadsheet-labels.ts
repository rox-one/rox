import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import type {
  TableColumnFilter,
  TableColumnType,
  TableFilterCondition,
  TableTotalsFunction,
} from '@rox-one/spreadsheet/sheet-tables';
import type { GroupSummary } from '@rox-one/spreadsheet/table-groups';
import type { TABLE_COLORS } from '@rox-one/spreadsheet/table-styles';
import type { ChartTypeId } from './chart-builder';
import type {
  SPREADSHEET_FUNCTIONS,
  SPREADSHEET_NUMBER_FORMATS,
} from './toolbar-types';

const COLUMN_TYPES: Record<TableColumnType, TranslationKey> = {
  text: 'spreadsheetEditor.typeText',
  number: 'spreadsheetEditor.typeNumber',
  percent: 'spreadsheetEditor.typePercent',
  currency: 'spreadsheetEditor.typeCurrency',
  date: 'spreadsheetEditor.typeDate',
  datetime: 'spreadsheetEditor.typeDatetime',
  time: 'spreadsheetEditor.typeTime',
  checkbox: 'spreadsheetEditor.typeCheckbox',
  dropdown: 'spreadsheetEditor.typeDropdown',
  person: 'spreadsheetEditor.typePerson',
};
export const columnTypeLabel = (type: TableColumnType) => t(COLUMN_TYPES[type]);

type FilterOperator = TableFilterCondition['operator'];

const FILTER_OPERATORS: Record<FilterOperator, TranslationKey> = {
  empty: 'spreadsheetEditor.conditionEmpty',
  notEmpty: 'spreadsheetEditor.conditionNotEmpty',
  contains: 'spreadsheetEditor.conditionContains',
  notContains: 'spreadsheetEditor.conditionNotContains',
  startsWith: 'spreadsheetEditor.conditionStartsWith',
  endsWith: 'spreadsheetEditor.conditionEndsWith',
  textEquals: 'spreadsheetEditor.conditionTextEquals',
  equal: 'spreadsheetEditor.conditionEqual',
  notEqual: 'spreadsheetEditor.conditionNotEqual',
  greaterThan: 'spreadsheetEditor.conditionGreaterThan',
  greaterThanOrEqual: 'spreadsheetEditor.conditionGreaterThanOrEqual',
  lessThan: 'spreadsheetEditor.conditionLessThan',
  lessThanOrEqual: 'spreadsheetEditor.conditionLessThanOrEqual',
  between: 'spreadsheetEditor.conditionBetween',
  notBetween: 'spreadsheetEditor.conditionNotBetween',
};
export const filterOperatorLabel = (operator: FilterOperator) =>
  t(FILTER_OPERATORS[operator]);

/** Text describing a column's filter, such as `Greater than 5`. */
export function filterLabel(filter: TableColumnFilter): string {
  const parts: string[] = [];
  if (filter.values)
    parts.push(
      t('spreadsheetEditor.valueCount', {
        count: filter.values.length + (filter.blanks ? 1 : 0),
      })
    );
  if (filter.condition) {
    const { operator, value = '', value2 = '' } = filter.condition;
    const condition = filterOperatorLabel(operator);
    if (operator === 'empty' || operator === 'notEmpty') parts.push(condition);
    else if (operator === 'between' || operator === 'notBetween')
      parts.push(
        t('spreadsheetEditor.conditionWithRange', {
          condition,
          from: value,
          to: value2,
        })
      );
    else
      parts.push(
        t('spreadsheetEditor.conditionWithValue', { condition, value })
      );
  }
  return parts.join(', ');
}

const SUMMARIES: Record<GroupSummary | TableTotalsFunction, TranslationKey> = {
  sum: 'spreadsheetEditor.totalSum',
  average: 'spreadsheetEditor.totalAverage',
  min: 'spreadsheetEditor.totalMin',
  max: 'spreadsheetEditor.totalMax',
  count: 'spreadsheetEditor.totalCount',
  countNums: 'spreadsheetEditor.totalCountNums',
  filled: 'spreadsheetEditor.totalFilled',
  empty: 'spreadsheetEditor.totalEmpty',
  unique: 'spreadsheetEditor.totalUnique',
  percentFilled: 'spreadsheetEditor.totalPercentFilled',
  percentEmpty: 'spreadsheetEditor.totalPercentEmpty',
  percentUnique: 'spreadsheetEditor.totalPercentUnique',
  stdDev: 'spreadsheetEditor.totalStdDev',
  var: 'spreadsheetEditor.totalVar',
};
/** What a total row cell or a group's summary computes, such as `Sum`. */
export const summaryLabel = (summary: GroupSummary | TableTotalsFunction) =>
  t(SUMMARIES[summary]);

const TABLE_COLOR_NAMES: Record<
  (typeof TABLE_COLORS)[number]['color'],
  TranslationKey
> = {
  '#5f6368': 'spreadsheetEditor.gray',
  '#4472c4': 'spreadsheetEditor.blue',
  '#5b9bd5': 'spreadsheetEditor.lightBlue',
  '#00897b': 'spreadsheetEditor.teal',
  '#70ad47': 'spreadsheetEditor.green',
  '#ffc000': 'spreadsheetEditor.gold',
  '#ed7d31': 'spreadsheetEditor.orange',
  '#d93025': 'spreadsheetEditor.red',
  '#d01884': 'spreadsheetEditor.pink',
  '#8e24aa': 'spreadsheetEditor.purple',
};
export const tableColorLabel = (color: keyof typeof TABLE_COLOR_NAMES) =>
  t(TABLE_COLOR_NAMES[color]);

const CHART_TYPE_NAMES: Record<ChartTypeId, TranslationKey> = {
  column: 'spreadsheetEditor.chartColumn',
  'column-stacked': 'spreadsheetEditor.chartColumnStacked',
  'column-percent': 'spreadsheetEditor.chartColumnPercent',
  bar: 'spreadsheetEditor.chartBar',
  'bar-stacked': 'spreadsheetEditor.chartBarStacked',
  'bar-percent': 'spreadsheetEditor.chartBarPercent',
  line: 'spreadsheetEditor.chartLine',
  'line-stacked': 'spreadsheetEditor.chartLineStacked',
  'line-percent': 'spreadsheetEditor.chartLinePercent',
  area: 'spreadsheetEditor.chartArea',
  'area-stacked': 'spreadsheetEditor.chartAreaStacked',
  'area-percent': 'spreadsheetEditor.chartAreaPercent',
  pie: 'spreadsheetEditor.chartPie',
  doughnut: 'spreadsheetEditor.chartDoughnut',
  scatter: 'spreadsheetEditor.chartScatter',
  combo: 'spreadsheetEditor.chartCombo',
  radar: 'spreadsheetEditor.chartRadar',
  'radar-filled': 'spreadsheetEditor.chartRadarFilled',
  bubble: 'spreadsheetEditor.chartBubble',
  stock: 'spreadsheetEditor.chartStock',
  contour: 'spreadsheetEditor.chartContour',
  histogram: 'spreadsheetEditor.chartHistogram',
  pareto: 'spreadsheetEditor.chartPareto',
  waterfall: 'spreadsheetEditor.chartWaterfall',
  funnel: 'spreadsheetEditor.chartFunnel',
  'box-whisker': 'spreadsheetEditor.chartBoxWhisker',
  treemap: 'spreadsheetEditor.chartTreemap',
  sunburst: 'spreadsheetEditor.chartSunburst',
  'pie-of-pie': 'spreadsheetEditor.chartPieOfPie',
  'bar-of-pie': 'spreadsheetEditor.chartBarOfPie',
};
export const chartTypeLabel = (type: ChartTypeId) => t(CHART_TYPE_NAMES[type]);

const NUMBER_FORMATS: Record<
  (typeof SPREADSHEET_NUMBER_FORMATS)[number]['value'],
  TranslationKey
> = {
  general: 'spreadsheetEditor.automatic',
  number: 'spreadsheetEditor.number',
  currency: 'spreadsheetEditor.currency',
  accounting: 'spreadsheetEditor.accounting',
  percent: 'spreadsheetEditor.percent',
  date: 'spreadsheetEditor.date',
  time: 'spreadsheetEditor.time',
  scientific: 'spreadsheetEditor.scientific',
  text: 'spreadsheetEditor.plainText',
};
export const numberFormatLabel = (format: keyof typeof NUMBER_FORMATS) =>
  t(NUMBER_FORMATS[format]);

const FUNCTION_HINTS: Record<
  (typeof SPREADSHEET_FUNCTIONS)[number]['command'],
  TranslationKey
> = {
  'insert-sum': 'spreadsheetEditor.addValues',
  'insert-average': 'spreadsheetEditor.meanOfValues',
  'insert-count': 'spreadsheetEditor.countNumbers',
  'insert-min': 'spreadsheetEditor.smallestValue',
  'insert-max': 'spreadsheetEditor.largestValue',
};
export const functionHint = (command: keyof typeof FUNCTION_HINTS) =>
  t(FUNCTION_HINTS[command]);

/** A count or summary as the interface writes numbers. */
export const shownNumber = (value: number) =>
  value.toLocaleString(formatLocale(), { maximumFractionDigits: 2 });
