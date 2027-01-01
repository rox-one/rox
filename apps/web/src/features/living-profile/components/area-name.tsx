import { cn } from '@ui/utils/classname';
import type { ProfileArea } from '../core/route';
import { AREA_TONE } from './area-tone';
import { areaLabel } from './labels';

/** An area as it is named everywhere: its colour, then its name. */
export function AreaName(props: { area: ProfileArea; class?: string }) {
  return (
    <span class={cn('inline-flex min-w-0 items-center gap-1.5', props.class)}>
      <span
        aria-hidden="true"
        class={cn('size-2 shrink-0 rounded-full', AREA_TONE[props.area].dot)}
      />
      <span class="truncate">{areaLabel(props.area)}</span>
    </span>
  );
}
