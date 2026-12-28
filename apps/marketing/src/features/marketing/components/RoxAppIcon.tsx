/** The Rox app icon. Its file plays the shared letter sequence by itself, for
    every visitor. */
export function RoxAppIcon(props: { size: number }) {
  return (
    <img
      class="rx-app-icon"
      src="/rox-intro.svg?v=2ec0d1f74fd3"
      alt=""
      width={props.size}
      height={props.size}
      decoding="async"
    />
  );
}
