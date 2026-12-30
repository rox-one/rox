import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal, onCleanup } from 'solid-js';
import type {
  DeviceLink,
  DeviceLinkState,
  SignedInDeviceSource,
} from '../context/device-sign-in-source';
import { poll } from './poll';

const LOOK_EVERY_MS = 2000;
/** New codes drawn unasked before the person has to press for one. */
const UNATTENDED_RENEWALS = 5;

/** The request a QR code on this page is about, which asks for itself. */
const [requestInHand, setRequestInHand] = createSignal<string>();

export { requestInHand };

/**
 * Connects a new device from a signed-in one: shows a one-time code, waits for
 * a device to scan it, and lets that device in after the person confirms.
 */
export function createDeviceLink(source: SignedInDeviceSource) {
  const [state, setState] = createSignal<DeviceLinkState>({ t: 'preparing' });
  const [answering, setAnswering] = createSignal(false);
  let renewals = 0;
  let attempt = 0;
  let stopLooking = () => {};

  const stop = () => {
    attempt += 1;
    stopLooking();
    setRequestInHand();
  };
  onCleanup(stop);

  const look = async (link: DeviceLink, current: number) => {
    const devices = await source.waitingDevices();
    if (attempt !== current) return true;
    // Unreachable: whatever is on screen still holds.
    if (!devices) return false;
    const device = devices.find(({ id }) => id === link.requestId);
    const shown = state();
    if (device) {
      if (shown.t !== 'asking')
        setState({ t: 'asking', device, failed: false });
      return false;
    }
    if (answering()) return false;
    if (shown.t === 'asking') {
      setState({ t: 'expired' });
      return true;
    }
    if (Date.now() < link.expiresAt) return false;
    if (renewals >= UNATTENDED_RENEWALS) {
      setState({ t: 'expired' });
    } else {
      renewals += 1;
      fireAndForget(draw(), 'device-sign-in');
    }
    return true;
  };

  const draw = async () => {
    stop();
    const current = attempt;
    setState({ t: 'preparing' });
    const result = await source.createLink();
    if (attempt !== current) return;
    if (result.t !== 'created') {
      setState({ t: result.t });
      return;
    }
    const { link } = result;
    setRequestInHand(link.requestId);
    setState({ t: 'code', code: link.code });
    stopLooking = poll(() => look(link, current), LOOK_EVERY_MS);
  };

  const answer = async (decision: 'approve' | 'decline') => {
    const asking = state();
    if (asking.t !== 'asking' || answering()) return;
    const current = attempt;
    setAnswering(true);
    const result = await source.answer(asking.device.id, decision);
    setAnswering(false);
    if (attempt !== current) return;
    if (result === 'failed') {
      setState({ ...asking, failed: true });
      return;
    }
    stop();
    if (result === 'gone') setState({ t: 'expired' });
    else setState({ t: decision === 'approve' ? 'connected' : 'declined' });
  };

  fireAndForget(draw(), 'device-sign-in');

  return {
    state,
    answering,
    renew: () => {
      renewals = 0;
      fireAndForget(draw(), 'device-sign-in');
    },
    approve: () => fireAndForget(answer('approve'), 'device-sign-in'),
    decline: () => fireAndForget(answer('decline'), 'device-sign-in'),
  };
}

export type DeviceLinkController = ReturnType<typeof createDeviceLink>;
