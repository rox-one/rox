import type { HomeWidgetPlacement } from '@service-auth/generated/schemas';
import { createMemo, For } from 'solid-js';
import {
  WidgetCatalog,
  WidgetControls,
  widgetTitle,
} from './HomeWidgetControls';
import {
  createDefaultHomeLayout,
  fromLayout,
  moveWidgetInList,
  toPlacements,
} from './home-layout';
import { isPluginWidget } from './plugin-widget';
import type { HomeWidgetConfig, HomeWidgetId } from './types';

/**
 * Arranges a Home layout away from Home itself, without the widgets' contents:
 * for a default that somebody else's Home will show. The caller holds the
 * value and saves it; `undefined` stands for the built-in arrangement.
 */
export function HomeLayoutEditor(props: {
  value: readonly HomeWidgetPlacement[] | undefined;
  onChange: (widgets: HomeWidgetPlacement[]) => void;
}) {
  const widgets = createMemo(() =>
    props.value
      ? fromLayout({ widgets: [...props.value] })
      : createDefaultHomeLayout().widgets
  );
  const shown = createMemo(() => widgets().filter((w) => w.enabled));
  // A plugin is each person's own, so a default names only the app's widgets.
  const ids = createMemo(() =>
    shown().flatMap((w) => (isPluginWidget(w.id) ? [] : [w.id]))
  );

  const change = (next: HomeWidgetConfig[]) =>
    props.onChange(toPlacements(next));
  const patch = (id: HomeWidgetId, part: Partial<HomeWidgetConfig>) =>
    change(widgets().map((w) => (w.id === id ? { ...w, ...part } : w)));

  return (
    <div class="flex flex-col gap-3">
      <WidgetCatalog
        shown={ids()}
        onToggle={(id, enabled) => patch(id, { enabled })}
      />
      <ol class="flex flex-col">
        <For each={ids()}>
          {(id, index) => (
            <li>
              <WidgetControls
                alwaysWidths
                title={widgetTitle(id)}
                span={shown().find((w) => w.id === id)?.span ?? 'full'}
                first={index() === 0}
                last={index() === ids().length - 1}
                onMove={(step) => change(moveWidgetInList(widgets(), id, step))}
                onSpan={(span) => patch(id, { span })}
                onHide={() => patch(id, { enabled: false })}
              />
            </li>
          )}
        </For>
      </ol>
    </div>
  );
}
