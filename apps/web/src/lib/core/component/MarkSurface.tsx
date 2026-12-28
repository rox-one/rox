import { surface, trackLight } from '@core/identity/finish';
import { reflections } from '@core/identity/material';
import { createEffect, createMemo, onCleanup } from 'solid-js';
import { markPaint } from './mark-paint';

/** Closed set of gradient definitions and lenses. No content or URLs from events.
 * Colors come from the variables `markVars` sets on the owning mark. */
export function MarkSurface(props: { id: string; small?: boolean }) {
  let node!: SVGSVGElement;
  const layer = createMemo(() => surface(props.id, markPaint, props.small));
  createEffect(() => {
    layer();
    const host = node.ownerSVGElement;
    if (!host || props.small || !reflections()) return;
    const dispose = trackLight(host);
    if (dispose) onCleanup(dispose);
  });
  return (
    <svg
      ref={node}
      width={100}
      height={100}
      viewBox="0 0 100 100"
      fill="none"
      stroke="none"
      innerHTML={layer()}
    />
  );
}
