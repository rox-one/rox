import type { Accessor, JSX } from 'solid-js';
import { isPluginWidget } from './plugin-widget';
import type { ChartWidgetId, HomeWidgetKey, PluginWidgetId } from './types';

/** The charts of the person's databases: how Home shows and makes one. */
export type HomeCharts = {
  /** What a chart is called; read once by what shows it. */
  useName: (id: ChartWidgetId) => Accessor<string>;
  render: (id: ChartWidgetId) => JSX.Element;
  /** Asks what to draw, and gives the id of the chart it has saved. */
  renderForm: (props: {
    onMade: (id: ChartWidgetId) => void;
    onClose: () => void;
  }) => JSX.Element;
};

/** Stands in the gallery for a chart that is still to be made. */
export const NEW_CHART: ChartWidgetId = 'chart-new';

export const isChartWidget = (id: HomeWidgetKey): id is ChartWidgetId =>
  id.startsWith('chart-');

/** A widget no catalog lists: a layout names it only while it is shown. */
export const isAddedWidget = (
  id: HomeWidgetKey
): id is PluginWidgetId | ChartWidgetId =>
  isPluginWidget(id) || isChartWidget(id);
