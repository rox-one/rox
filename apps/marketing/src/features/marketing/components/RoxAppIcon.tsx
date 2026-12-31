/** The Rox app icon. Its file plays the shared letter sequence by itself, for
    every visitor. */
export function RoxAppIcon(props: {
  size: number;
  /** Stands in the opening of a page: asked for before other pictures. */
  first?: boolean;
}) {
  return (
    <img
      class="rx-app-icon"
      src="/rox-intro.svg?v=85041767707f"
      alt=""
      width={props.size}
      height={props.size}
      decoding="async"
      fetchpriority={props.first ? 'high' : undefined}
    />
  );
}
