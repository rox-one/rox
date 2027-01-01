import {
  hidePromotion,
  isPromotionHiddenLocally,
} from '@app/features/sidebar-promotion/primitives/promotion';
import { useUserId } from '@core/context/user';
import { queryReadyGate } from '@queries/gate';
import { usePromptDismissalsQuery } from '@queries/prompt-dismissals';
import type { FirstStepsDismissal } from '../bento/use-home-layout';

/** The server keeps this id, so the steps stay away on every device. */
const PROMPT = 'home-first-steps';

export function createFirstStepsDismissal(): FirstStepsDismissal {
  const userId = useUserId();
  const dismissals = usePromptDismissalsQuery();
  return {
    dismissed: () =>
      isPromotionHiddenLocally(userId(), PROMPT) ||
      (queryReadyGate(dismissals) &&
        dismissals.data.dismissed.includes(PROMPT)),
    dismiss: () => hidePromotion(userId(), PROMPT),
  };
}
