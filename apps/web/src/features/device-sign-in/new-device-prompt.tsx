import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { useUserId } from '@core/context/user';
import { queryReadyGate } from '@queries/gate';
import { signedInDeviceSource } from './queries/requests';
import {
  refreshWaitingDevices,
  useWaitingDevicesQuery,
  useWaitingDevicesSync,
} from './queries/waiting-devices';
import { NewDeviceDialog } from './views/new-device-dialog';

/** Mounted once by the app: asks about each new device that wants in. */
export function NewDevicePrompt() {
  const query = useWaitingDevicesQuery(useUserId());
  useWaitingDevicesSync();
  return (
    <NewDeviceDialog
      devices={queryReadyGate(query) ? query.data : []}
      source={signedInDeviceSource}
      onAnswered={(result) => {
        if (result === 'approved') toast.success(t('deviceSignIn.connected'));
        if (result === 'gone') toast.failure(t('deviceSignIn.gone'));
        return refreshWaitingDevices();
      }}
    />
  );
}
