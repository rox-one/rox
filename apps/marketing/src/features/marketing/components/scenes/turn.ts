import { type Accessor, createContext } from 'solid-js';
import type { Contract } from './contract';

export type StepClock = { total: number; remaining: number; deadline?: number };

export type SceneSteps = {
  count: number;
  started: Accessor<boolean>;
  clock: Accessor<StepClock | undefined>;
  index: Accessor<number>;
  select: (index: number) => void;
};

/** A scene borrows its card's play button for one pass through its steps. */
export const Turn = createContext<{
  playing: Accessor<boolean>;
  contract: Contract;
  reduced: Accessor<boolean>;
  register: (steps: SceneSteps) => void;
  pause: () => void;
  /** The visitor has edited the example. Preserve these changes until reset. */
  take: () => void;
  done: () => void;
}>();
