import { t } from '@app/lib/i18n';
import { ActionDialogShell, Button, Dialog } from '@ui';
import type { SignedInDeviceSource } from '../context/device-sign-in-source';
import { DeviceLinkCode } from './device-link-code';

/** "Connect a phone" from the settings of a signed-in device. */
export function ConnectDeviceDialog(props: {
  open: boolean;
  source: SignedInDeviceSource;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      position="center"
      class="ph-no-capture w-110"
    >
      <ActionDialogShell>
        <ActionDialogShell.Body>
          <ActionDialogShell.Header>
            <ActionDialogShell.Title>
              {t('deviceSignIn.connectTitle')}
            </ActionDialogShell.Title>
            <ActionDialogShell.Description>
              {t('deviceSignIn.connectBody')}
            </ActionDialogShell.Description>
          </ActionDialogShell.Header>
          <DeviceLinkCode source={props.source} />
        </ActionDialogShell.Body>
        <ActionDialogShell.Footer>
          <Button type="button" variant="ghost" onClick={props.onClose}>
            {t('deviceSignIn.close')}
          </Button>
        </ActionDialogShell.Footer>
      </ActionDialogShell>
    </Dialog>
  );
}
