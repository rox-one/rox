/** An SVG image runs its own clock, so paused examples use the still asset. */
export function RoxAppIcon(props: { size: number; still?: boolean }) {
  return (
    <img
      class="rx-app-icon"
      src={props.still ? '/rox-still.svg' : '/rox-intro.svg?v=85041767707f'}
      alt=""
      width={props.size}
      height={props.size}
      decoding="async"
    />
  );
}
