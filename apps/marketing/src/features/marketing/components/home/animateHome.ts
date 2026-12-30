import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';
import { withAnime, withSprings } from '../../primitives/motion';

/** CSS positions the selection even before Motion arrives. Retarget the same
    spring on rapid changes. Only the background moves, never a hit target. */
export function followSelection(mark: HTMLElement, selected: Accessor<number>) {
  const [move, setMove] = createSignal<(index: number) => void>();
  onCleanup(
    withSprings(({ springValue }) => {
      const position = springValue<number>(untrack(selected), {
        stiffness: 500,
        damping: 39,
        mass: 0.85,
      });
      const paint = (index: number) => {
        mark.style.transform = `translateX(${100 * index}%)`;
      };
      paint(position.get());
      const stop = position.on('change', paint);
      setMove(() => (index: number) => position.set(index));
      return () => {
        stop();
        position.destroy();
        mark.style.removeProperty('transform');
      };
    })
  );
  createEffect(() => move()?.(selected()));
}

/** The path has a normalized length of one. Drawing it never gates a step. */
export function drawConnection(path: SVGPathElement) {
  return withAnime(({ animate }) => {
    const drawing = animate(path, {
      strokeDashoffset: [1, 0],
      duration: 380,
      ease: 'outQuad',
    });
    return () => drawing.revert();
  });
}
