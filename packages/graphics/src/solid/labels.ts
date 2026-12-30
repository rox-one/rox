import type { RadiusHandle } from '../core/radius';
import type { ResizeHandle } from '../core/resize';

/**
 * The words the surface speaks to assistive technology and shows on hover.
 * This package has no translations; an app passes its own through `labels`.
 */
export interface GraphicsLabels {
  canvas: string;
  selection: string;
  connectorEnd: (end: 'start' | 'end') => string;
  resize: (handle: ResizeHandle) => string;
  rotate: string;
  cornerRadius: (handle: RadiusHandle) => string;
  cornerRadiusHint: (radius: number) => string;
}

export const DEFAULT_GRAPHICS_LABELS: GraphicsLabels = {
  canvas: 'Graphics canvas',
  selection: 'Selection overlay',
  connectorEnd: (end) => `Connector ${end}`,
  resize: (handle) => `Resize ${handle}`,
  rotate: 'Rotate selection',
  cornerRadius: (handle) => `Corner radius ${handle.slice(7)}`,
  cornerRadiusHint: (radius) =>
    `Corner radius: ${radius}. Drag to round all corners.`,
};
