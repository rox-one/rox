import { t } from '@app/lib/i18n';
import ChartIcon from '@icon/system/regular/chart-bar.svg';
import { useDatabaseQueryDefinition } from '@queries/storage/database-queries';
import { createMemo, lazy, Suspense } from 'solid-js';
import type { HomeCharts } from '../bento/chart-widget';
import { type HomeWidgetAction, WidgetCard } from '../bento/HomeWidgetFrame';
import type { ChartWidgetId } from '../bento/types';
import { useHomeNavigation } from '../home-navigation';
import { chartSqlTitle, readChartWidgetId } from './chart-question';

// The SQL engine and the plot come with the first chart, not with Home.
const SavedChart = lazy(() => import('./SavedChart'));
const ChartForm = lazy(() => import('./ChartForm'));

/** The saved question of a chart, as far as it is known. */
function useChart(id: ChartWidgetId) {
  const known = readChartWidgetId(id);
  const saved = useDatabaseQueryDefinition(() => known?.queryId ?? '');
  const question = createMemo(() => (saved.isSuccess ? saved.data : undefined));
  return {
    known,
    databaseId: () => question()?.databaseId ?? undefined,
    name: createMemo(
      () =>
        chartSqlTitle(question()?.definition.query ?? '') ??
        t('home.chartTitle')
    ),
  };
}

function ChartWidget(props: { id: ChartWidgetId }) {
  const navigation = useHomeNavigation();
  const chart = useChart(props.id);
  const actions = (): HomeWidgetAction[] => {
    const id = chart.databaseId();
    return id
      ? [
          {
            label: t('home.chartOpen'),
            onClick: () => navigation.openContent({ type: 'database', id }),
          },
        ]
      : [];
  };
  return (
    <WidgetCard
      id={props.id}
      title={chart.name()}
      hint={t('home.chartHint')}
      icon={ChartIcon}
      plane="work"
      color="blue"
      tone="doc"
      actions={actions()}
    >
      <div class="min-w-0 px-2 pt-1 pb-2">
        <Suspense>
          <SavedChart
            queryId={chart.known?.queryId ?? ''}
            databaseId={chart.databaseId()}
            step={chart.known?.step ?? 'value'}
            title={chart.name()}
          />
        </Suspense>
      </div>
    </WidgetCard>
  );
}

/** Charts of the person's databases, as Home's widgets. */
export const HOME_CHARTS: HomeCharts = {
  useName: (id) => useChart(id).name,
  render: (id) => <ChartWidget id={id} />,
  renderForm: (props) => (
    <Suspense>
      <ChartForm onMade={props.onMade} onClose={props.onClose} />
    </Suspense>
  ),
};
