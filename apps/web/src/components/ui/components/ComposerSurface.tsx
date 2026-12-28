import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { splitProps } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { cn } from '../utils/classname';
import { Surface, type SurfaceProps } from './Surface';

type ComposerPanelProps = Omit<SurfaceProps, 'depth' | 'hideBorder'>;

function ComposerPanel(props: ComposerPanelProps) {
  const [local, rest] = splitProps(props, ['class']);
  return (
    <Surface
      {...rest}
      class={cn('touch:rounded-3xl touch:island touch:bg-chrome', local.class)}
      // Glass draws its own 1px rim; a Surface border would inset that rim
      // and create a second outline around the composer.
      hideBorder
      depth={isTouchDevice() ? 3 : 2}
      solid
    />
  );
}

/**
 * Shared composer chrome. Use `as="div"` to style an existing card or layout
 * root without adding Surface sizing, clipping, depth, or touch styling. Set
 * `resting` on what lies on the page, as a card does, instead of floating over
 * it: a glass theme draws it opaque and without the float's shadow.
 */
export function ComposerSurface(
  props: ComposerPanelProps & {
    as?: 'div';
    /** `band`: a row of the page itself, such as a list's group header. */
    resting?: boolean | 'band';
  }
) {
  const [local, rest] = splitProps(props, ['as', 'class', 'resting']);
  return (
    <Dynamic
      component={local.as ?? ComposerPanel}
      data-resting={local.resting === true ? '' : local.resting || undefined}
      {...rest}
      class={cn(
        // Light mode keeps the composer's wide halo: a fine outline alone
        // vanishes against near-white content.
        !isTouchDevice() &&
          'rounded-composer border-0 bg-composer text-composer-ink glass-input light-mode:composer-shadow',
        local.class
      )}
    />
  );
}
