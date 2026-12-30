import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  useContext,
} from 'solid-js';
import { isHinted } from './hint';
import { Turn } from './turn';

/** Leave the result on screen before moving to the next example. */
const SHOWN_MS = 2600;

/**
 * Every scene opens on the same finished step as its prerendered picture.
 * Only a deck can request a run. Pause keeps the step, and a manual choice
 * leaves the visitor in control until they explicitly play again.
 */
export function createScene(options: {
  steps: number;
  rest: number;
  interval: number;
  /** Frame numbers to expose when an animation has many ticks per action. */
  checkpoints?: readonly number[];
}): {
  ref: (element: HTMLElement) => void;
  step: Accessor<number>;
  go: (step: number) => void;
  take: () => void;
} {
  const turn = useContext(Turn);
  const [step, setStep] = createSignal(options.rest);
  let element!: HTMLElement;
  let started = false;

  const { checkpoints } = options;
  const count = checkpoints?.length ?? options.steps;
  const index = () => {
    if (!checkpoints) return step();
    const next = checkpoints.findIndex((frame) => frame >= step());
    return next < 0 ? checkpoints.length - 1 : next;
  };
  turn?.register({
    count,
    index,
    select: (next) => {
      started = true;
      setStep(checkpoints?.[next] ?? next);
    },
  });

  createEffect(() => {
    if (turn?.reduced()) {
      // Finish a partially typed phrase if the preference changes mid-run.
      const selected = index();
      if (checkpoints) setStep(checkpoints[selected] ?? options.rest);
      if (selected === count - 1) started = false;
      return;
    }
    if (!turn?.playing()) return;
    if (!started) {
      started = true;
      setStep(0);
    }
    const current = step();
    const last = current === options.steps - 1;
    const timer = window.setTimeout(
      () => {
        if (isHinted(element)) {
          turn.pause();
        } else if (last) {
          started = false;
          turn.done();
        } else {
          setStep(current + 1);
        }
      },
      last ? SHOWN_MS : options.interval
    );
    onCleanup(() => window.clearTimeout(timer));
  });

  return {
    ref: (node) => {
      element = node;
    },
    step,
    go: (next) => {
      turn?.take();
      setStep(next);
    },
    take: () => turn?.take(),
  };
}
