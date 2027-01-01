import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { createElementSize } from '@solid-primitives/resize-observer';
import {
  type Accessor,
  createContext,
  createSignal,
  type ParentProps,
  useContext,
} from 'solid-js';

/** A narrower chat keeps everything in its own column. */
const BESIDE_MIN_PX = 900;

const BesideChatContext = createContext<{
  row: Accessor<HTMLElement | undefined>;
  mount: Accessor<HTMLElement | undefined>;
}>();

/**
 * Room to the right of a chat for what belongs to its conversation, such as the
 * screen of a bot's browser. It takes space only while something is in it, and
 * what is there at once shares its height.
 */
export function BesideChat(props: ParentProps) {
  const [row, setRow] = createSignal<HTMLElement>();
  const [mount, setMount] = createSignal<HTMLElement>();

  return (
    <BesideChatContext.Provider value={{ row, mount }}>
      <div ref={setRow} class="flex size-full min-h-0 min-w-0">
        <div class="relative h-full min-w-0 flex-1">{props.children}</div>
        <div
          ref={setMount}
          class="flex h-full w-[45%] max-w-3xl shrink-0 flex-col gap-px bg-edge-muted empty:hidden"
        />
      </div>
    </BesideChatContext.Provider>
  );
}

/** The element to mount into, while there is room beside this chat. */
export function useBesideChat(): Accessor<HTMLElement | undefined> {
  const beside = useContext(BesideChatContext);
  // A call's chat has no room of its own.
  if (!beside) return () => undefined;
  const size = createElementSize(beside.row);
  return () =>
    !isTouchDevice() && (size.width ?? 0) >= BESIDE_MIN_PX
      ? beside.mount()
      : undefined;
}
