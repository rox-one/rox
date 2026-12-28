import { describeUserAgent } from '@app/features/settings/rox-account/session-display';
import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Show } from 'solid-js';
import type { WaitingDevice } from '../context/device-sign-in-source';
import { MatchCode } from './match-code';

export function deviceName(device: WaitingDevice): string {
  return (
    (device.userAgent && describeUserAgent(device.userAgent)) ||
    t('deviceSignIn.unknownDevice')
  );
}

/** Asks the person whether a new device is theirs. */
export function DeviceQuestion(props: {
  device: WaitingDevice;
  busy: boolean;
  failed: boolean;
  onApprove: () => void;
  onDecline: () => void;
}) {
  return (
    <div class="flex flex-col gap-4" data-device-question>
      <p class="text-center text-base font-medium text-ink">
        {deviceName(props.device)}
      </p>
      <MatchCode value={props.device.matchCode} />
      <p class="text-center text-sm leading-5 text-ink-muted">
        {t('deviceSignIn.questionHint')}
      </p>
      <Show when={props.failed}>
        <p role="alert" class="text-center text-sm text-failure-ink">
          {t('deviceSignIn.answerFailed')}
        </p>
      </Show>
      <div class="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          variant="primary"
          disabled={props.busy}
          onClick={props.onApprove}
        >
          {t('deviceSignIn.approve')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={props.busy}
          onClick={props.onDecline}
        >
          {t('deviceSignIn.decline')}
        </Button>
      </div>
    </div>
  );
}
