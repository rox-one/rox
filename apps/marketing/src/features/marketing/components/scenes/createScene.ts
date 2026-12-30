import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  untrack,
  useContext,
} from 'solid-js';
import { isHinted } from './hint';
import { type StepClock, Turn } from './turn';

/** Leave the result on screen before moving to the next example. */
const SHOWN_MS = 2600;

/**
 * Every scene opens on the same finished step as its prerendered picture.
 * A paused scene keeps its time, even when its card shows another example.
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
  const [started, setStarted] = createSignal(false);
  const [clock, setClock] = createSignal<StepClock>();
  let element!: HTMLElement;

  const { checkpoints } = options;
  const count = checkpoints?.length ?? options.steps;
  const index = () => {
    if (!checkpoints) return step();
    const next = checkpoints.findIndex((frame) => frame >= step());
    return next < 0 ? checkpoints.length - 1 : next;
  };
  const choose = (frame: number) => {
    setClock(undefined);
    setStarted(true);
    setStep(frame);
  };
  turn?.register({
    count,
    index,
    started,
    clock,
    select: (next) => choose(checkpoints?.[next] ?? next),
  });

  createEffect(() => {
    if (turn?.reduced()) {
      // Finish a partially typed phrase if the preference changes mid-run.
      const end = checkpoints?.[index()];
      if (end !== undefined && end !== step()) choose(end);
      return;
    }
    if (!turn?.playing()) return;
    if (!untrack(started)) choose(0);
    const current = step();
    const last = current === options.steps - 1;
    const total = last ? SHOWN_MS : options.interval;
    const remaining = untrack(clock)?.remaining ?? total;
    const deadline = performance.now() + remaining;
    setClock({ total, remaining, deadline });
    const timer = window.setTimeout(() => {
      setClock(undefined);
      if (isHinted(element)) {
        turn.pause();
      } else if (last) {
        setStarted(false);
        turn.done();
      } else {
        setStep(current + 1);
      }
    }, remaining);
    onCleanup(() => {
      window.clearTimeout(timer);
      // A manual selection or an elapsed timer already cleared the deadline.
      if (untrack(clock)?.deadline === deadline)
        setClock({
          total,
          remaining: Math.max(0, deadline - performance.now()),
        });
    });
  });

  return {
    ref: (node) => {
      element = node;
    },
    step,
    go: (next) => {
      turn?.take();
      choose(next);
    },
    take: () => turn?.take(),
  };
}
