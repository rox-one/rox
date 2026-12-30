import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal, onCleanup } from 'solid-js';
import type { NewDeviceStatus } from '../context/device-sign-in-source';
import { poll } from './poll';

const CHECK_EVERY_MS = 2000;

export type DeviceApprovalState =
  | { t: 'idle' }
  /** Waiting for an answer on a signed-in device that shows `matchCode`. */
  | { t: 'waiting'; matchCode: string }
  | { t: 'signing-in' }
  | { t: 'declined' }
  | { t: 'expired' };

/** How a new device waits to be let in by one that is signed in. */
export function createDeviceApproval(onSignedIn: () => Promise<void>) {
  const [state, setState] = createSignal<DeviceApprovalState>({ t: 'idle' });
  let stopPolling = () => {};
  let attempt = 0;

  const stop = () => {
    attempt += 1;
    stopPolling();
    setState({ t: 'idle' });
  };
  onCleanup(stop);

  const wait = (
    matchCode: string,
    check: () => Promise<NewDeviceStatus | undefined>
  ) => {
    stop();
    const current = attempt;
    setState({ t: 'waiting', matchCode });
    stopPolling = poll(async () => {
      const status = await check();
      if (attempt !== current) return true;
      // Unreachable for a moment: the request itself still waits.
      if (status === undefined || status === 'waiting') return false;
      if (status !== 'signed-in') {
        setState({ t: status });
        return true;
      }
      setState({ t: 'signing-in' });
      fireAndForget(onSignedIn(), 'device-sign-in');
      return true;
    }, CHECK_EVERY_MS);
  };

  return { state, wait, stop };
}

export type DeviceApproval = ReturnType<typeof createDeviceApproval>;
