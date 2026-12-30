import { type Accessor, createContext } from 'solid-js';

/** A scene borrows its card's play button for one pass through its steps. */
export const Turn = createContext<{
  playing: Accessor<boolean>;
  pause: () => void;
  /** The visitor has edited the example. The next run needs a fresh copy. */
  take: () => void;
  done: () => void;
}>();
