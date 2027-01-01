/** What the app and the frame with a computer's screen tell each other. */

/** The app to the frame, once. */
export type ShowScreen = {
  /** The computer's `wss` address, without the password. */
  address: string;
  password: string;
  /** Whether the mouse and keyboard reach the computer. */
  control: boolean;
};

/** The frame to the app: it waits for [`ShowScreen`], shows the screen, or lost
 *  the connection or never got one. */
export type ScreenFrameState =
  | 'rox-computer-ready'
  | 'rox-computer-shown'
  | 'rox-computer-lost';
