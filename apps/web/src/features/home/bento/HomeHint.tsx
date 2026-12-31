import { cn } from '@ui';
import type { JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { useHomeWidgetParts } from '../context/home-widget-parts';

/** The accessible label carries the explanation even with the card closed. */
export function HomeHint(props: {
  label: string;
  content: JSX.Element;
  class?: string;
  children: JSX.Element;
}) {
  const widgets = useHomeWidgetParts();
  return (
    <Dynamic
      component={widgets().Hint}
      label={props.label}
      triggerClass={cn(
        'rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-edge-focus',
        props.class
      )}
      contentClass="menu-surface max-w-[min(20rem,calc(100vw-2rem))] rounded-xl p-3 text-xs leading-relaxed text-ink whitespace-normal wrap-break-word outline-none"
      content={props.content}
    >
      {props.children}
    </Dynamic>
  );
}
