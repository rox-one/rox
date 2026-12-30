import { getWebOrigin } from '@core/util/webOrigin';
import { createEffect } from 'solid-js';
import { DeviceLinkPanel } from '../components/device-link-panel';
import type { SignedInDeviceSource } from '../context/device-sign-in-source';
import { deviceLinkUrl } from '../core/device-link';
import { createDeviceLink } from '../primitives/device-link';

/** Connects one new device by QR code for as long as it is on screen. */
export function DeviceLinkCode(props: {
  source: SignedInDeviceSource;
  /** This account cannot connect devices this way. */
  onUnavailable?: () => void;
  onConnected?: () => void;
}) {
  const link = createDeviceLink(props.source);
  createEffect(() => {
    const state = link.state();
    if (state.t === 'unavailable') props.onUnavailable?.();
    if (state.t === 'connected') props.onConnected?.();
  });
  return (
    <DeviceLinkPanel
      state={link.state()}
      url={(code) => deviceLinkUrl(getWebOrigin(), code)}
      answering={link.answering()}
      onApprove={link.approve}
      onDecline={link.decline}
      onRenew={link.renew}
    />
  );
}
