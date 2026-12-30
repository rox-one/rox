import type { JSX } from 'solid-js';

/**
 * A translated sentence with an element where its `slot` placeholder stands,
 * so each language puts the element where its grammar wants it.
 */
export function AroundSlot(props: {
  /** The message with `slot` left in: `t(key)` without that parameter. */
  text: string;
  slot: `{{${string}}}`;
  children: JSX.Element;
}) {
  const parts = () => props.text.split(props.slot);
  return (
    <>
      {parts()[0]}
      {props.children}
      {parts()[1]}
    </>
  );
}
