import type { JSX } from 'solid-js';

export function RoxMarkIcon(props: {
  style?: JSX.CSSProperties;
  class?: string;
}) {
  return (
    <img
      src="/rox-intro.svg?v=85041767707f"
      alt=""
      class={props.class}
      style={props.style}
      draggable={false}
    />
  );
}
