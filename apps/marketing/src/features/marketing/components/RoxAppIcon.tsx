import { scenesMoving } from './scenes/motion';

/** The Rox app icon. Its file plays the shared letter sequence by itself and
    shows one still pose under reduced motion; the page's own switch does the same. */
export function RoxAppIcon(props: { size: number }) {
  return (
    <img
      class="rx-app-icon"
      src={scenesMoving() ? '/rox-intro.svg?v=311d42b2e31e' : '/rox-still.svg'}
      alt=""
      width={props.size}
      height={props.size}
      decoding="async"
    />
  );
}
