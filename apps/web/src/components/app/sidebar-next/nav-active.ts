import { isAgentsWorkspaceRoute } from '@app/features/agents-view/core/route';
import { globalSplitManager } from '@app/signal/splitLayout';
import { sidebarContent } from '@components/app/app-sidebar/sidebar';
import type { SidebarNextMenuItem } from './nav-items';

/**
 * Whether the item's section is the one on screen. Split content mirrors the
 * router's current entry, including the owning workspace for nested details.
 * Never infer selection from the multi-pane URL.
 */
export function isNavItemActive(item: SidebarNextMenuItem): boolean {
  const active = globalSplitManager()?.activeSplit()?.content();
  if (!active) return false;
  if (
    item.id === 'agents' &&
    active.type === 'component' &&
    isAgentsWorkspaceRoute(active.id)
  )
    return true;
  const expected = sidebarContent(item.id, item.params);
  return active.type === expected.type && active.id === expected.id;
}
