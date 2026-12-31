import { emailToRoxId } from '@core/user/roxId';
import { createSignal, onCleanup } from 'solid-js';
import type { SharingSource } from '../context/contracts';

/** Direct people invitations for entities that do not forward through channels. */
export function createDirectAccessInvite(source: SharingSource) {
  const [email, setEmail] = createSignal('');
  const [added, setAdded] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const invite = async () => {
    const userId = emailToRoxId(email().trim().toLowerCase());
    if (!userId || !source.state()?.canReview || source.busy()) return;
    setAdded(false);
    setFailed(false);
    try {
      await source.setGrant(userId, 'view');
      if (!alive) return;
      setEmail('');
      setAdded(true);
    } catch {
      if (alive) setFailed(true);
    }
  };
  return { email, setEmail, added, failed, invite };
}
