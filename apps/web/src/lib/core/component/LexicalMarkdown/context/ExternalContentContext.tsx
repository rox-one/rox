import { ReactiveMap } from '@solid-primitives/map';
import { createContext, type ParentProps, useContext } from 'solid-js';

/**
 * How rendered text treats addresses outside Rox.
 *
 * - `automatic`: link previews, images and videos load as the text renders.
 * - `on-press`: nothing outside Rox is requested until the reader presses it.
 */
export type ExternalContentPolicy = 'automatic' | 'on-press';

type ExternalContentScope = {
  policy: () => ExternalContentPolicy;
  /** Addresses the reader pressed, kept while streamed text re-renders. */
  pressed: ReactiveMap<string, true>;
};

/** Whether the text is a preview whose controls can't be pressed. */
export const InertTextContext = createContext(false);

const ExternalContentContext = createContext<ExternalContentScope>();

/**
 * Sets the policy for the text inside. `on-press` holds for everything below
 * it: a surface nested in an agent's reply can't turn `automatic` back on.
 */
export function ExternalContent(
  props: ParentProps<{
    policy: ExternalContentPolicy;
    /** Remembers presses for longer than this element lives. */
    pressed?: ReactiveMap<string, true>;
  }>
) {
  const outer = useContext(ExternalContentContext);
  const own = new ReactiveMap<string, true>();
  const scope: ExternalContentScope = {
    policy: () => (outer?.policy() === 'on-press' ? 'on-press' : props.policy),
    get pressed() {
      return props.pressed ?? outer?.pressed ?? own;
    },
  };
  return (
    <ExternalContentContext.Provider value={scope}>
      {props.children}
    </ExternalContentContext.Provider>
  );
}

/**
 * Whether external content loads as this renders, and what the reader pressed.
 * `automatic` is reactive: an author's kind may be known only later. A surface that sets no policy waits for a press, so a new one never loads by
 * omission.
 */
export function useExternalContent(): {
  readonly automatic: boolean;
  pressed: ReactiveMap<string, true>;
} {
  const scope = useContext(ExternalContentContext);
  return {
    get automatic() {
      return scope?.policy() === 'automatic';
    },
    pressed: scope?.pressed ?? new ReactiveMap(),
  };
}
