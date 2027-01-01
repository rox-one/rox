import { RoxMark } from './RoxMark';

/** The turning mark in the text color, for places that take an icon component.
 * An SVG file cannot do this: the build strips its animation. */
export default function RoxGlyph(props: { class?: string }) {
  return <RoxMark monochrome class={props.class} />;
}
