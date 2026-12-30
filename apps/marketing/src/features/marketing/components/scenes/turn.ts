import { type Accessor, createContext } from 'solid-js';

export type SceneSteps = {
  count: number;
  index: Accessor<number>;
  select: (index: number) => void;
};

/** A scene borrows its card's play button for one pass through its steps. */
export const Turn = createContext<{
  playing: Accessor<boolean>;
  reduced: Accessor<boolean>;
  register: (steps: SceneSteps) => void;
  pause: () => void;
  /** The visitor has edited the example. The next run needs a fresh copy. */
  take: () => void;
  done: () => void;
}>();
