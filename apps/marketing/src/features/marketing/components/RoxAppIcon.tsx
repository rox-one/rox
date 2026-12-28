/** The Rox app icon. Its file plays the shared letter sequence by itself and
    shows one still pose under reduced motion. */
export function RoxAppIcon(props: { size: number }) {
  return (
    <img
      class="rx-app-icon"
      src="/rox-intro.svg?v=311d42b2e31e"
      alt=""
      width={props.size}
      height={props.size}
      decoding="async"
    />
  );
}
