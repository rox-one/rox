/** How long the motion of the Mercury theme takes, in milliseconds. */
export const MOTION_MS = {
  /** The answer to a press. */
  press: 120,
  /** A menu, a mark, a change of state. */
  state: 180,
  /** The backing of a selection on its way to another option. */
  travel: 200,
  /** A panel or a dialog. */
  panel: 240,
  /** One reflection that runs over a surface or a stroke that is drawn. */
  glint: 320,
} as const;

/** What appears starts fast and settles. */
export const APPEAR_EASE = [0.23, 1, 0.32, 1] as const;
/** What is on screen already leaves gently and arrives gently. */
export const MOVE_EASE = [0.77, 0, 0.175, 1] as const;
