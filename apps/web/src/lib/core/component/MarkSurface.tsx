import { surface } from '@core/identity/finish';
import { markPaint } from './mark-paint';

/** Closed set of gradient definitions and lenses. No content or URLs from events.
 * Colors come from the variables `markVars` sets on the owning mark. */
export function MarkSurface(props: { id: string; small?: boolean }) {
  return (
    <svg
      width={100}
      height={100}
      viewBox="0 0 100 100"
      fill="none"
      stroke="none"
      innerHTML={surface(props.id, markPaint, props.small)}
    />
  );
}
