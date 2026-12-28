/** The Rox app icon. Its file plays the shared letter sequence by itself, for
    every visitor. */
export function RoxAppIcon(props: { size: number }) {
  return (
    <img
      class="rx-app-icon"
      src="/rox-intro.svg?v=42c5d201c4cb"
      alt=""
      width={props.size}
      height={props.size}
      decoding="async"
    />
  );
}
