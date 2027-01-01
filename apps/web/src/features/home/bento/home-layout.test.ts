import { describe, expect, it } from 'vitest';
import {
  addWidgetToList,
  createDefaultHomeLayout,
  fromLayout,
  HOME_BENTO_PREFS_KEY,
  layoutOnlyInThisBrowser,
  moveWidgetInList,
  normalizeHomeLayout,
  reorderWidgetList,
  toPlacements,
} from './home-layout';
import { HOME_WIDGET_CATALOG } from './home-widget-catalog';
import { pluginWidgetId } from './plugin-widget';
import type { HomeWidgetConfig, HomeWidgetKey } from './types';

const CATALOG: HomeWidgetKey[] = HOME_WIDGET_CATALOG.map(({ id }) => id);

const shownIds = (widgets: HomeWidgetConfig[]): HomeWidgetKey[] =>
  widgets.filter((w) => w.enabled).map((w) => w.id);

describe('widget colors', () => {
  it('differ between neighbors on a Home nobody has arranged', () => {
    const shown = shownIds(createDefaultHomeLayout().widgets).map(
      (id) => HOME_WIDGET_CATALOG.find((meta) => meta.id === id)?.color
    );
    for (const [index, color] of shown.entries())
      expect(shown[index + 1]).not.toBe(color);
  });
});

describe('a widget of an extension', () => {
  const id = pluginWidgetId('rox.ext.linear/linear-browser');
  const start = createDefaultHomeLayout().widgets;

  it('has an id the server takes', () => {
    expect(id).toBe('ext-rox-ext-linear-linear-browser');
  });

  it('keeps its place and width through the server', () => {
    const added = addWidgetToList(start, id, 'ask-rox');
    const wide = added.map((w) =>
      w.id === id ? { ...w, span: 'full' as const } : w
    );
    const back = fromLayout({ widgets: toPlacements(wide) });
    expect(back).toEqual(wide);
    expect(shownIds(back).slice(0, 3)).toEqual(['day-hero', id, 'ask-rox']);
  });

  it('leaves no trace in the layout once it is taken off', () => {
    const removed = addWidgetToList(start, id).map((w) =>
      w.id === id ? { ...w, enabled: false } : w
    );
    expect(toPlacements(removed)).toEqual(toPlacements(start));
  });

  it('goes after the start it was added to', () => {
    const layout = fromLayout({
      widgets: [
        { id: 'day-hero', enabled: true, span: 'full' },
        { id, enabled: true, span: '1/3' },
      ],
    });
    expect(shownIds(layout)).toEqual([...shownIds(start), id]);
  });
});

describe('widget order', () => {
  const widgets = createDefaultHomeLayout().widgets;

  it('puts a new widget after the shown ones', () => {
    const added = addWidgetToList(widgets, 'feed');
    expect(shownIds(added)).toEqual([...shownIds(widgets), 'feed']);
    expect(added).toHaveLength(widgets.length);
  });

  it('steps over hidden widgets, one shown place at a time', () => {
    const hidden = widgets.map((w) =>
      w.id === 'first-steps' ? { ...w, enabled: false } : w
    );
    const moved = moveWidgetInList(hidden, 'work-factory', -1);
    expect(shownIds(moved).slice(0, 3)).toEqual([
      'day-hero',
      'work-factory',
      'ask-rox',
    ]);
    expect(moved).toHaveLength(widgets.length);
  });

  it('stays put at either end', () => {
    const shown = shownIds(widgets);
    expect(moveWidgetInList(widgets, shown[0]!, -1)).toEqual(widgets);
    expect(moveWidgetInList(widgets, shown.at(-1)!, 1)).toEqual(widgets);
  });

  it('keeps every widget when one is dropped on another', () => {
    const reordered = reorderWidgetList(widgets, 'my-tasks', 'ask-rox');
    expect(new Set(reordered.map((w) => w.id))).toEqual(
      new Set(widgets.map((w) => w.id))
    );
    expect(reordered.map((w) => w.order)).toEqual(widgets.map((w) => w.order));
  });
});

it('drops a saved widget or side panel that no longer exists', () => {
  const layout = normalizeHomeLayout(
    JSON.parse(
      '{"version":1,"activeDockPanel":"news","widgets":[{"id":"passwords-quick","enabled":true,"order":0,"span":"1/3"}]}'
    )
  );
  expect(layout.widgets.map((w) => w.id)).toEqual(
    createDefaultHomeLayout().widgets.map((w) => w.id)
  );
  expect(layout.activeDockPanel).toBe('none');
});

it('keeps order and widths over a trip to the server', () => {
  const moved = moveWidgetInList(
    createDefaultHomeLayout().widgets,
    'ask-rox',
    1
  );
  expect(fromLayout({ widgets: toPlacements(moved) })).toEqual(moved);
});

it('keeps what an arrangement from before the new start showed', () => {
  const layout = fromLayout({
    widgets: [
      { id: 'mail-assistant', enabled: true, span: '1/2' },
      { id: 'session-review', enabled: true, span: '1/2' },
    ],
  });
  expect(shownIds(layout)).toEqual([
    'mac-status',
    'ask-rox',
    'recent-sessions',
    'my-tasks',
    'team-chats',
    'drive-pinned',
    'agents-mail',
    'shortcuts',
    'video-lessons',
    'mail-assistant',
    'session-review',
  ]);
});

it('puts a widget an agent added to the start last', () => {
  const layout = fromLayout({
    widgets: [
      { id: 'day-hero', enabled: true, span: 'full' },
      { id: 'mail-assistant', enabled: false, span: '1/2' },
      { id: 'session-review', enabled: true, span: '1/3' },
    ],
  });
  expect(shownIds(layout)).toEqual([
    ...shownIds(createDefaultHomeLayout().widgets).filter(
      (id) => id !== 'mail-assistant'
    ),
    'session-review',
  ]);
  expect(layout.find(({ id }) => id === 'session-review')?.span).toBe('1/3');
});

it('takes an untouched copy of the former start for nobody’s choice', () => {
  const former = fromLayout({
    widgets: [{ id: 'feed', enabled: false, span: '1/2' }],
  }).sort((a, b) => CATALOG.indexOf(a.id) - CATALOG.indexOf(b.id));
  const keep = (widgets: HomeWidgetConfig[]) =>
    localStorage.setItem(HOME_BENTO_PREFS_KEY, JSON.stringify({ widgets }));

  keep(former.map((w, order) => ({ ...w, order })));
  expect(layoutOnlyInThisBrowser()).toBeUndefined();
  keep(moveWidgetInList(former, 'ask-rox', 1));
  expect(layoutOnlyInThisBrowser()).toBeDefined();
  localStorage.clear();
});

it('keeps a chart on a Home through the server, and forgets one taken off', () => {
  const chart = 'chart-week-01a2f000-0000-7000-8000-000000000950';
  const added = addWidgetToList(createDefaultHomeLayout().widgets, chart);
  expect(shownIds(fromLayout({ widgets: toPlacements(added) }))).toContain(
    chart
  );
  const off = added.map((w) => (w.id === chart ? { ...w, enabled: false } : w));
  expect(toPlacements(off).map(({ id }) => id)).not.toContain(chart);
});
