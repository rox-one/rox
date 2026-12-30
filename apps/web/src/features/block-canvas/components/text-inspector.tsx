import { t } from '@app/lib/i18n';
import Text from '@icon/system/regular/text-t.svg';
import type { TextGeometry } from '@rox-one/graphics';
import { Show } from 'solid-js';
import type { TextAlign } from '../core/text-codec';
import type { InspectorNumberScrub } from '../primitives/create-inspector-preview';
import { InspectorField } from './inspector-field';
import { InspectorNumberField } from './inspector-number-field';
import { InspectorSection } from './inspector-section';
import { InspectorSelect } from './inspector-select';
import { FLUSH_ALIGNMENTS, TextAlignGroup } from './text-align-group';

export function TextInspector(props: {
  label?: boolean;
  /** How the text is aligned; undefined when its blocks differ. */
  align?: TextAlign;
  /** Align the whole text; absent where it cannot be aligned from here. */
  onAlign?: (align: TextAlign) => void;
  onScrub: () => InspectorNumberScrub;
  geometry: Pick<TextGeometry, 'fontSize' | 'fontFamily'> &
    Partial<Pick<TextGeometry, 'autoWidth'>>;
  onChange: (
    patch: Partial<Pick<TextGeometry, 'fontSize' | 'fontFamily' | 'autoWidth'>>
  ) => void;
}) {
  return (
    <InspectorSection title={t('canvasEditor.typography')}>
      <div class="grid grid-cols-2 gap-2">
        <InspectorField label={t('canvasEditor.font')}>
          <InspectorSelect
            label={t('canvasEditor.fontFamily')}
            value={props.geometry.fontFamily}
            options={[
              { value: 'sans', label: t('canvasEditor.fontSans') },
              { value: 'serif', label: t('canvasEditor.fontSerif') },
              { value: 'mono', label: t('canvasEditor.fontMono') },
            ]}
            onChange={(fontFamily) => props.onChange({ fontFamily })}
          />
        </InspectorField>
        <InspectorField label={t('canvasEditor.size')}>
          <InspectorNumberField
            label={t('canvasEditor.fontSize')}
            icon={<Text class="size-3" />}
            value={Math.round(props.geometry.fontSize * 10) / 10}
            min={4}
            max={512}
            unit="px"
            onChange={(fontSize) => props.onChange({ fontSize })}
            onScrub={props.onScrub}
          />
        </InspectorField>
      </div>
      <Show when={props.onAlign}>
        {(onAlign) => (
          <InspectorField label={t('canvasEditor.align')}>
            <TextAlignGroup
              alignments={FLUSH_ALIGNMENTS}
              value={props.align}
              besideObjects
              onChange={(align) => onAlign()(align)}
            />
          </InspectorField>
        )}
      </Show>
      <Show when={!props.label}>
        <button
          type="button"
          aria-pressed={props.geometry.autoWidth}
          class="h-6 w-full rounded-md bg-hover/50 px-2 text-xs outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-edge-muted"
          onClick={() =>
            props.onChange({ autoWidth: !props.geometry.autoWidth })
          }
        >
          {props.geometry.autoWidth
            ? t('canvasEditor.autoWidth')
            : t('canvasEditor.wrapToWidth')}
        </button>
      </Show>
    </InspectorSection>
  );
}
