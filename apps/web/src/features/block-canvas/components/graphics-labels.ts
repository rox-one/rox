import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import type { GraphicsLabels } from '@rox-one/graphics/solid';

const RESIZE: Record<Parameters<GraphicsLabels['resize']>[0], TranslationKey> =
  {
    n: 'canvasEditor.labelResizeN',
    e: 'canvasEditor.labelResizeE',
    s: 'canvasEditor.labelResizeS',
    w: 'canvasEditor.labelResizeW',
    nw: 'canvasEditor.labelResizeNw',
    ne: 'canvasEditor.labelResizeNe',
    se: 'canvasEditor.labelResizeSe',
    sw: 'canvasEditor.labelResizeSw',
  };

const CORNER_RADIUS: Record<
  Parameters<GraphicsLabels['cornerRadius']>[0],
  TranslationKey
> = {
  'radius-nw': 'canvasEditor.labelRadiusNw',
  'radius-ne': 'canvasEditor.labelRadiusNe',
  'radius-se': 'canvasEditor.labelRadiusSe',
  'radius-sw': 'canvasEditor.labelRadiusSw',
};

/** The graphics surface's spoken words in the interface language. */
export const graphicsLabels = (): GraphicsLabels => ({
  canvas: t('canvasEditor.labelCanvas'),
  selection: t('canvasEditor.labelSelection'),
  connectorEnd: (end) =>
    end === 'start'
      ? t('canvasEditor.labelConnectorStart')
      : t('canvasEditor.labelConnectorEnd'),
  resize: (handle) => t(RESIZE[handle]),
  rotate: t('canvasEditor.labelRotate'),
  cornerRadius: (handle) => t(CORNER_RADIUS[handle]),
  cornerRadiusHint: (radius) =>
    t('canvasEditor.labelRadiusHint', {
      radius: radius.toLocaleString(formatLocale()),
    }),
});
