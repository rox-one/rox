import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal } from 'solid-js';
import type { SignedInDeviceSource } from '../context/device-sign-in-source';

/** Answers a waiting device, and says which one could not be answered. */
export function createDeviceAnswer(
  source: Pick<SignedInDeviceSource, 'answer'>,
  onAnswered: (
    result: 'approved' | 'declined' | 'gone'
  ) => Promise<unknown> | void
) {
  const [busy, setBusy] = createSignal(false);
  const [failedId, setFailedId] = createSignal<string>();
  const answer = async (id: string, decision: 'approve' | 'decline') => {
    if (busy()) return;
    setBusy(true);
    setFailedId();
    try {
      const result = await source.answer(id, decision);
      if (result === 'failed') {
        setFailedId(id);
        return;
      }
      const approved = decision === 'approve' ? 'approved' : 'declined';
      await onAnswered(result === 'gone' ? 'gone' : approved);
    } finally {
      setBusy(false);
    }
  };
  return {
    busy,
    failedId,
    approve: (id: string) =>
      fireAndForget(answer(id, 'approve'), 'device-sign-in'),
    decline: (id: string) =>
      fireAndForget(answer(id, 'decline'), 'device-sign-in'),
  };
}
