import {
  type SettingsTab,
  useSettingsState,
} from '@core/constant/SettingsState';
import type { WorkConnectionId } from './core/work';

/** Where each connection is made. GitLab has no screen yet. */
const CONNECT_TAB: Record<WorkConnectionId, SettingsTab | undefined> = {
  'claude-code': 'Harness',
  codex: 'Harness',
  cursor: 'Harness',
  'other-agents': 'Harness',
  github: 'GitHub',
  gitlab: undefined,
};

/** Opens the screen that connects `id`; false when there is none to open. */
export function useOpenConnect(): (id: WorkConnectionId) => boolean {
  const { openSettings } = useSettingsState();
  return (id) => {
    const tab = CONNECT_TAB[id];
    if (!tab) return false;
    openSettings(tab);
    return true;
  };
}
