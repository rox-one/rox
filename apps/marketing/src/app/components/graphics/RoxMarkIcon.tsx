import type { JSX } from 'solid-js';

export function RoxMarkIcon(props: {
  style?: JSX.CSSProperties;
  class?: string;
}) {
  return (
    <img
      src="/rox-intro.svg?v=3c92187e5597"
      alt=""
      class={props.class}
      style={props.style}
      draggable={false}
    />
  );
}
