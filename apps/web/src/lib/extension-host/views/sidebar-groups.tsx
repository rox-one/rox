import { fireAndForget } from '@core/util/fireAndForget';
import type { ObjectRef, SidebarTarget } from '@rox-one/extension-sdk';
import { Button } from '@ui';
import { createResource, For, type JSX, Show } from 'solid-js';
import { useOptionalExtensionHost } from '../context/extension-host-context';

/**
 * The groups enabled packages project onto one sidebar list, each with its
 * rows and the bulk actions packages offer. Renders nothing without a host,
 * with the surfaces flag off, or while no group holds a known row.
 */
export function ExtensionSidebarGroups<Row>(props: {
  target: SidebarTarget;
  /** The list's items as the host shows them to packages; `undefined` skips the query. */
  refs: () => readonly ObjectRef[] | undefined;
  rowOf: (id: string) => Row | undefined;
  renderRows: (rows: Row[]) => JSX.Element;
}) {
  const host = useOptionalExtensionHost();
  const [projected] = createResource(
    () => (host ? props.refs() : undefined),
    (refs) =>
      host
        ? host.sidebarGroupsFor(props.target, refs)
        : Promise.resolve({ groups: [], bulkActions: [] })
  );
  // Every list update asks again. A suspending read, `projected()`, would swap
  // the whole sidebar for the nearest fallback each time, so the last groups
  // stay until the new ones arrive, and a first load or an error shows none.
  const shown = () =>
    projected.state === 'ready' || projected.state === 'refreshing'
      ? projected.latest
      : undefined;
  return (
    <Show when={(shown()?.groups.length ?? 0) > 0}>
      <div
        class="flex flex-col gap-1.5 pb-1.5"
        data-extension-sidebar-groups={props.target}
      >
        <For each={shown()?.groups ?? []}>
          {(group) => {
            const groupRows = () =>
              group.itemIds.flatMap((id) => {
                const found = props.rowOf(id);
                return found === undefined ? [] : [found];
              });
            return (
              <Show when={groupRows().length > 0}>
                <div
                  class="flex flex-col gap-0.5"
                  data-sidebar-group={group.id}
                >
                  <div class="flex items-center justify-between px-2 py-1 text-xs font-medium text-ink-muted">
                    <span class="truncate">{group.label}</span>
                    <div class="flex items-center gap-1">
                      <Show when={group.badgeCount !== undefined}>
                        <span class="tabular-nums text-ink-extra-muted">
                          {group.badgeCount}
                        </span>
                      </Show>
                      <For each={shown()?.bulkActions ?? []}>
                        {(action) => (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            // Old groups can hold rows the list no longer shows.
                            disabled={projected.loading}
                            onClick={() =>
                              fireAndForget(
                                Promise.resolve(action.run(group.itemIds)),
                                'extension-sidebar-group'
                              )
                            }
                          >
                            {action.label}
                          </Button>
                        )}
                      </For>
                    </div>
                  </div>
                  {props.renderRows(groupRows())}
                </div>
              </Show>
            );
          }}
        </For>
      </div>
    </Show>
  );
}
