import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '@app/features/settings/primitives';
import { t } from '@app/lib/i18n';
import { useUserId } from '@core/context/user';
import { fireAndForget } from '@core/util/fireAndForget';
import { queryReadyGate } from '@queries/gate';
import { Button } from '@ui';
import { createSignal, For } from 'solid-js';
import { DeviceQuestion } from './components/device-question';
import { createDeviceAnswer } from './primitives/device-answer';
import { requestInHand } from './primitives/device-link';
import { signedInDeviceSource } from './queries/requests';
import {
  refreshWaitingDevices,
  useWaitingDevicesQuery,
} from './queries/waiting-devices';
import { ConnectDeviceDialog } from './views/connect-device-dialog';

/** Settings, Sign-in & Devices: connect a phone and answer waiting devices. */
export function ConnectDeviceSettings(props: {
  /** A device was let in, so the list of sessions changed. */
  onConnected: () => void;
}) {
  const [open, setOpen] = createSignal(false);
  const query = useWaitingDevicesQuery(useUserId());
  const devices = () =>
    (queryReadyGate(query) ? query.data : []).filter(
      ({ id }) => id !== requestInHand()
    );
  const answer = createDeviceAnswer(signedInDeviceSource, async (result) => {
    await refreshWaitingDevices();
    if (result === 'approved') props.onConnected();
  });
  return (
    <SettingsSection title={t('deviceSignIn.settingsSection')}>
      <SettingsCard>
        <SettingsRow
          stackOnNarrow
          label={t('deviceSignIn.settingsLabel')}
          description={t('deviceSignIn.settingsBody')}
        >
          <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
            {t('deviceSignIn.settingsAction')}
          </Button>
        </SettingsRow>
        <For each={devices()}>
          {(device) => (
            <div class="border-t border-edge-muted px-4 py-5">
              <DeviceQuestion
                device={device}
                busy={answer.busy()}
                failed={answer.failedId() === device.id}
                onApprove={() => answer.approve(device.id)}
                onDecline={() => answer.decline(device.id)}
              />
            </div>
          )}
        </For>
      </SettingsCard>
      <ConnectDeviceDialog
        open={open()}
        source={signedInDeviceSource}
        onClose={() => {
          setOpen(false);
          fireAndForget(refreshWaitingDevices(), 'device-sign-in');
          props.onConnected();
        }}
      />
    </SettingsSection>
  );
}
