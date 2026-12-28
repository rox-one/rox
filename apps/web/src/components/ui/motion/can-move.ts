import { prefersReducedMotion } from '@core/util/prefersReducedMotion';

/** Whether the live theme brings the motion of Mercury along. */
const isMercury = (): boolean =>
  document.documentElement.dataset.themeFinish === 'mercury';

/**
 * Whether an effect may play now. Asked as it starts, so that a change of the
 * theme or of the reduced motion setting holds from the next effect on. Without
 * it the end state shows at once.
 */
export const canMove = (): boolean =>
  isMercury() &&
  document.visibilityState === 'visible' &&
  !prefersReducedMotion();
