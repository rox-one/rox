import { createContext } from 'solid-js';

/** Given to a scene that shares its card with others. */
export const Turn = createContext<{
  /** Starts at the first step: the visitor has seen the resting one. */
  isFresh: boolean;
  /** The scene has been played to the end; the next one may come. */
  done: () => void;
}>();
