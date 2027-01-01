import type { JSX } from 'solid-js';

export function RoxMarkIcon(props: {
  style?: JSX.CSSProperties;
  class?: string;
}) {
  return (
    <img
      src="/rox-intro.svg?v=5766f7ae6653"
      alt=""
      class={props.class}
      style={props.style}
      draggable={false}
    />
  );
}
