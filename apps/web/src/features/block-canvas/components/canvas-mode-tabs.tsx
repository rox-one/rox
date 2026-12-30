import { t } from '@app/lib/i18n';
import Presentation from '@icon/system/regular/presentation.svg';
import SquaresFour from '@icon/system/regular/squares-four.svg';
import { Tabs } from '@ui';

/** A canvas shown as a deck of its slides, or as the whole board. */
export type CanvasMode = 'slides' | 'canvas';

/** The Slides and Canvas switch both views show. */
export function CanvasModeTabs(props: {
  mode: CanvasMode;
  onMode: (mode: CanvasMode) => void;
}) {
  return (
    <Tabs
      aria-label={t('canvasEditor.view')}
      size="sm"
      options={[
        {
          value: 'slides',
          label: t('canvasEditor.slides'),
          icon: Presentation,
        },
        { value: 'canvas', label: t('canvasEditor.canvas'), icon: SquaresFour },
      ]}
      value={props.mode}
      onChange={props.onMode}
    />
  );
}
