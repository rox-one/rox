import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { QrCode } from '@ui/components/QrCode';
import { Skeleton } from '@ui/components/Skeleton';
import { type JSX, Match, Show, Switch } from 'solid-js';
import type { DeviceLinkState } from '../context/device-sign-in-source';
import { DeviceQuestion } from './device-question';

/** The QR code, then the question about the device that scanned it. */
export function DeviceLinkPanel(props: {
  state: DeviceLinkState;
  /** The page the QR code opens. */
  url: (code: string) => string;
  answering: boolean;
  onApprove: () => void;
  onDecline: () => void;
  onRenew: () => void;
}) {
  const code = () => (props.state.t === 'code' ? props.state.code : undefined);
  const asking = () => (props.state.t === 'asking' ? props.state : undefined);
  return (
    <div class="ph-no-capture flex flex-col items-center gap-4">
      <Switch>
        <Match when={props.state.t === 'preparing'}>
          <Skeleton.Root label={t('deviceSignIn.preparing')}>
            <Skeleton.Box class="size-56 rounded-xl" />
          </Skeleton.Root>
        </Match>
        <Match when={code()}>
          {(value) => (
            <>
              <QrCode
                value={props.url(value())}
                label={t('deviceSignIn.qrLabel')}
              />
              <p class="max-w-xs text-center text-sm leading-5 text-ink-muted">
                {t('deviceSignIn.scanHint')}
              </p>
            </>
          )}
        </Match>
        <Match when={asking()}>
          {(question) => (
            <DeviceQuestion
              device={question().device}
              busy={props.answering}
              failed={question().failed}
              onApprove={props.onApprove}
              onDecline={props.onDecline}
            />
          )}
        </Match>
        <Match when={props.state.t === 'connected'}>
          <p role="status" class="text-center text-base text-ink">
            {t('deviceSignIn.connected')}
          </p>
        </Match>
        <Match when={true}>
          <Box>
            <p role="status">{endedText(props.state)}</p>
            <Show when={props.state.t !== 'unavailable'}>
              <Button type="button" variant="primary" onClick={props.onRenew}>
                {t('deviceSignIn.newCode')}
              </Button>
            </Show>
          </Box>
        </Match>
      </Switch>
    </div>
  );
}

function endedText(state: DeviceLinkState): string {
  if (state.t === 'unavailable') return t('deviceSignIn.unavailable');
  if (state.t === 'declined') return t('deviceSignIn.declinedHere');
  if (state.t === 'failed') return t('deviceSignIn.linkFailed');
  return t('deviceSignIn.codeExpired');
}

/** The QR code's size, so the panel keeps its height between states. */
function Box(props: { children: JSX.Element }) {
  return (
    <div class="flex size-56 flex-col items-center justify-center gap-3 rounded-xl border border-edge-muted p-4 text-center text-sm text-ink-muted">
      {props.children}
    </div>
  );
}
