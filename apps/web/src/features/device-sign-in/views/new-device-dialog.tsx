import { t } from '@app/lib/i18n';
import { ActionDialogShell, Dialog } from '@ui';
import { createSignal, Show } from 'solid-js';
import { DeviceQuestion } from '../components/device-question';
import type {
  SignedInDeviceSource,
  WaitingDevice,
} from '../context/device-sign-in-source';
import { createDeviceAnswer } from '../primitives/device-answer';
import { requestInHand } from '../primitives/device-link';

/**
 * Asks about a new device wherever the person is in the app. Closing it
 * without an answer leaves the device waiting in the settings.
 */
export function NewDeviceDialog(props: {
  devices: readonly WaitingDevice[];
  source: Pick<SignedInDeviceSource, 'answer'>;
  onAnswered: (
    result: 'approved' | 'declined' | 'gone'
  ) => Promise<unknown> | void;
}) {
  const [closed, setClosed] = createSignal<readonly string[]>([]);
  let content: HTMLDivElement | undefined;
  const answer = createDeviceAnswer(props.source, (result) =>
    props.onAnswered(result)
  );
  const device = () =>
    props.devices.find(
      ({ id }) => id !== requestInHand() && !closed().includes(id)
    );
  return (
    <Show when={device()}>
      {(asking) => (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setClosed((ids) => [...ids, asking().id]);
          }}
          position="center"
          contentRef={(element) => {
            content = element;
          }}
          // The question interrupts typing: an Enter or a space already on its
          // way must not press "Yes".
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (!content) return;
            content.tabIndex = -1;
            content.focus();
          }}
          class="ph-no-capture w-110"
        >
          <ActionDialogShell>
            <ActionDialogShell.Body>
              <ActionDialogShell.Header>
                <ActionDialogShell.Title>
                  {t('deviceSignIn.questionTitle')}
                </ActionDialogShell.Title>
                <ActionDialogShell.Description>
                  {t('deviceSignIn.questionBody')}
                </ActionDialogShell.Description>
              </ActionDialogShell.Header>
              <DeviceQuestion
                device={asking()}
                busy={answer.busy()}
                failed={answer.failedId() === asking().id}
                onApprove={() => answer.approve(asking().id)}
                onDecline={() => answer.decline(asking().id)}
              />
            </ActionDialogShell.Body>
          </ActionDialogShell>
        </Dialog>
      )}
    </Show>
  );
}
