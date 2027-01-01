import type {
  HomeLayout,
  HomeWidgetPlacement,
} from '@service-auth/generated/schemas';
import {
  HOME_WIDGET_CATALOG,
  HOME_WIDGET_META_MAP,
} from './home-widget-catalog';
import { isPluginWidget } from './plugin-widget';
import type {
  HomeDockPanel,
  HomeLayoutPrefs,
  HomeWidgetConfig,
  HomeWidgetId,
  HomeWidgetKey,
  HomeWidgetSpan,
} from './types';

export const HOME_BENTO_PREFS_KEY = 'macro:home:bento:v1';

/** Names an arrangement that starts from `START`; see `fromLayout`. */
const START_MARK: HomeWidgetId = 'day-hero';

/** What a Home nobody has arranged shows, first to last. */
const START: readonly [HomeWidgetId, HomeWidgetSpan][] = [
  [START_MARK, 'full'],
  ['ask-rox', 'full'],
  ['first-steps', 'full'],
  ['work-factory', 'full'],
  ['day-timeline', 'full'],
  ['my-tasks', '1/2'],
  ['mail-assistant', '1/2'],
  ['team-chats', '1/2'],
  ['drive-pinned', '1/2'],
];

/**
 * What Home showed before `START`. A saved arrangement takes from here the
 * widgets it doesn't name, so a Home someone arranged never changes by itself.
 */
function catalogWidgets(): HomeWidgetConfig[] {
  return HOME_WIDGET_CATALOG.map((meta, index) => ({
    id: meta.id,
    enabled: meta.defaultEnabled,
    order: index,
    span: meta.defaultSpan,
  }));
}

function startWidgets(): HomeWidgetConfig[] {
  const shown = new Map(START);
  return [
    ...START.map(([id, span]) => ({ id, enabled: true, span })),
    ...HOME_WIDGET_CATALOG.filter(({ id }) => !shown.has(id)).map((meta) => ({
      id: meta.id,
      enabled: false,
      span: meta.defaultSpan,
    })),
  ].map((widget, order) => ({ ...widget, order }));
}

/** How wide a widget is that no catalog has a width for. */
const NEW_SPAN: HomeWidgetSpan = '1/2';

/** The built-in arrangement, for a Home nobody has arranged. */
export function createDefaultHomeLayout(): HomeLayoutPrefs {
  return {
    version: 1,
    widgets: startWidgets(),
    activeDockPanel: 'none',
    showActivityToggle: true,
    synced: false,
  };
}

const VALID_SPANS = new Set<HomeWidgetSpan>(['1/3', '1/2', '2/3', 'full']);
const VALID_DOCK_PANELS = new Set<HomeDockPanel>(['none', 'activity']);

/** Saved prefs with every widget present once; without any, the built-in ones. */
export function normalizeHomeLayout(
  raw?: Partial<HomeLayoutPrefs> | null
): HomeLayoutPrefs {
  if (!raw || typeof raw !== 'object') return createDefaultHomeLayout();

  const savedById = new Map<HomeWidgetKey, Partial<HomeWidgetConfig>>();
  if (Array.isArray(raw.widgets)) {
    for (const item of raw.widgets) {
      if (
        item &&
        typeof item.id === 'string' &&
        (item.id in HOME_WIDGET_META_MAP || isPluginWidget(item.id))
      ) {
        savedById.set(item.id, item);
      }
    }
  }

  const known = savedById.size > 0 ? catalogWidgets() : startWidgets();
  const plugins = [...savedById.keys()].filter(isPluginWidget);
  const base = [
    ...known,
    ...plugins.map((id, index) => ({
      id,
      enabled: false,
      order: known.length + index,
      span: NEW_SPAN,
    })),
  ];
  const widgets: HomeWidgetConfig[] = base.map((def, idx) => {
    const saved = savedById.get(def.id);
    if (!saved) return def;
    const span =
      saved.span && VALID_SPANS.has(saved.span) ? saved.span : def.span;
    return {
      id: def.id,
      enabled: typeof saved.enabled === 'boolean' ? saved.enabled : def.enabled,
      order:
        typeof saved.order === 'number' && Number.isFinite(saved.order)
          ? saved.order
          : idx,
      span,
    };
  });

  widgets.sort((a, b) => a.order - b.order);
  const reindexed = widgets.map((w, order) => ({ ...w, order }));

  const activeDockPanel =
    raw.activeDockPanel && VALID_DOCK_PANELS.has(raw.activeDockPanel)
      ? raw.activeDockPanel
      : 'none';

  return {
    version: 1,
    widgets: reindexed,
    activeDockPanel,
    showActivityToggle:
      typeof raw.showActivityToggle === 'boolean'
        ? raw.showActivityToggle
        : true,
    synced: raw.synced === true,
  };
}

export function reorderWidgetList(
  widgets: HomeWidgetConfig[],
  sourceId: HomeWidgetKey,
  targetId: HomeWidgetKey
): HomeWidgetConfig[] {
  if (sourceId === targetId) return widgets;
  const sorted = [...widgets].sort((a, b) => a.order - b.order);
  const sourceIndex = sorted.findIndex((w) => w.id === sourceId);
  const targetIndex = sorted.findIndex((w) => w.id === targetId);
  if (sourceIndex === -1 || targetIndex === -1) return widgets;

  const [moved] = sorted.splice(sourceIndex, 1);
  if (!moved) return widgets;
  sorted.splice(targetIndex, 0, moved);
  return sorted.map((w, order) => ({ ...w, order }));
}

/** Moves a shown widget by `step` places among the shown ones. */
export function moveWidgetInList(
  widgets: HomeWidgetConfig[],
  id: HomeWidgetKey,
  step: -1 | 1
): HomeWidgetConfig[] {
  const shown = widgets
    .filter((w) => w.enabled)
    .sort((a, b) => a.order - b.order);
  const target = shown[shown.findIndex((w) => w.id === id) + step];
  if (!shown.some((w) => w.id === id) || !target) return widgets;
  return reorderWidgetList(widgets, id, target.id);
}

/** Shows a widget before `before`, or after every other shown one. */
export function addWidgetToList(
  widgets: HomeWidgetConfig[],
  id: HomeWidgetKey,
  before?: HomeWidgetKey
): HomeWidgetConfig[] {
  const sorted = [...widgets].sort((a, b) => a.order - b.order);
  const known = sorted.find((w) => w.id === id);
  const others = sorted.filter((w) => w.id !== id);
  const target = others.findIndex((w) => w.id === before);
  const place =
    target === -1 ? others.findLastIndex((w) => w.enabled) + 1 : target;
  others.splice(place, 0, {
    id,
    order: place,
    span: known?.span ?? NEW_SPAN,
    enabled: true,
  });
  return others.map((w, order) => ({ ...w, order }));
}

/**
 * Widgets as the server keeps them: their place in the list is their order. A
 * plugin's widget that is off is not listed: nothing shows it by default.
 */
export function toPlacements(
  widgets: readonly HomeWidgetConfig[]
): HomeWidgetPlacement[] {
  return widgets
    .filter((w) => w.enabled || !isPluginWidget(w.id))
    .sort((a, b) => a.order - b.order)
    .map(({ id, enabled, span }) => ({ id, enabled, span }));
}

/** The start with the widgets `layout` names as it has them, new ones last. */
function addToStart(layout: HomeLayout): HomeWidgetConfig[] {
  const named = new Map(layout.widgets.map((widget) => [widget.id, widget]));
  const start = startWidgets();
  const isAdded = ({ id, enabled }: Pick<HomeWidgetConfig, 'id' | 'enabled'>) =>
    !enabled && named.get(id)?.enabled === true;
  const plugins = layout.widgets.flatMap(({ id, enabled, span }) => {
    const key = id as HomeWidgetKey;
    return enabled && isPluginWidget(key) ? [{ id: key, enabled, span }] : [];
  });
  return [
    ...start.filter((widget) => widget.enabled),
    ...start.filter(isAdded),
    ...plugins,
    ...start.filter((widget) => !widget.enabled && !isAdded(widget)),
  ].map((widget, order) => {
    const saved = named.get(widget.id);
    return {
      ...widget,
      enabled: saved?.enabled ?? widget.enabled,
      span: saved?.span ?? widget.span,
      order,
    };
  });
}

/** A server layout with every widget this app knows, unknown ones left out. */
export function fromLayout(layout: HomeLayout): HomeWidgetConfig[] {
  const named = new Set<string>(layout.widgets.map(({ id }) => id));
  // An agent that adds a widget to a Home nobody arranged saves only that
  // widget: it goes after the others. It names the start's first widget too
  // when that Home is the one of `START`.
  const whole = HOME_WIDGET_CATALOG.some(
    ({ id, defaultEnabled }) => defaultEnabled && named.has(id)
  );
  if (!whole && named.has(START_MARK)) return addToStart(layout);
  const first = whole ? 0 : HOME_WIDGET_CATALOG.length;
  return normalizeHomeLayout({
    widgets: layout.widgets.map((widget, index) => ({
      ...widget,
      id: widget.id as HomeWidgetKey,
      order: first + index,
    })),
  }).widgets;
}

export function sameWidgets(
  a: readonly HomeWidgetConfig[],
  b: readonly HomeWidgetConfig[]
): boolean {
  return JSON.stringify(toPlacements(a)) === JSON.stringify(toPlacements(b));
}

/**
 * The arrangement this browser kept before the server did. An untouched one,
 * of now or of before, is nobody's choice, and a synced one is a copy of what
 * the server has.
 */
export function layoutOnlyInThisBrowser(): HomeWidgetPlacement[] | undefined {
  const raw = localStorage.getItem(HOME_BENTO_PREFS_KEY);
  if (!raw) return undefined;
  try {
    const { synced, widgets } = normalizeHomeLayout(JSON.parse(raw));
    const untouched = [catalogWidgets(), startWidgets()].some((standard) =>
      sameWidgets(widgets, standard)
    );
    if (synced || untouched) return undefined;
    return toPlacements(widgets);
  } catch {
    return undefined;
  }
}
