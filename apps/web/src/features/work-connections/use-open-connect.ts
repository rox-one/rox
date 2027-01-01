import { useSettingsState } from '@core/constant/SettingsState';
import { openConnection } from './context/opened-connection';
import type { WorkConnectionId } from './core/work';

/** Opens the screen that makes or manages the connection `id`. */
export function useOpenConnect(): (id: WorkConnectionId) => void {
  const { openSettings } = useSettingsState();
  return (id) => {
    openConnection(id);
    openSettings('Work Connections');
  };
}
