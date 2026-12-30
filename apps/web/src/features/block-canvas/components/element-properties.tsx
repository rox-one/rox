import { t } from '@app/lib/i18n';
import CopyIcon from '@icon/system/regular/copy.svg';
import TextT from '@icon/system/regular/text-t.svg';
import TrashIcon from '@icon/system/regular/trash.svg';
import { Button, Input } from '@ui';
import { For, Show } from 'solid-js';
import {
  type PickedElement,
  type SourceElement,
  styleProperty,
} from '../core/artifact-source-edit';
import {
  colorToHex,
  elementLabel,
  firstFontFamily,
  fontFamilyValue,
  fontWeights,
  lineHeightRatio,
  pixels,
  type SizeMode,
  sizeMode,
  sizeModes,
  sizeValue,
  textStyles,
  uniformSides,
} from '../core/element-style';
import { InspectorColorField } from './inspector-color-field';
import { InspectorField } from './inspector-field';
import { InspectorNumberField } from './inspector-number-field';
import { InspectorSection } from './inspector-section';
import { InspectorSelect } from './inspector-select';
import { TEXT_ALIGNMENTS, TextAlignGroup } from './text-align-group';

const DEFAULT_FONTS = [
  'Inter',
  'Helvetica',
  'Arial',
  'Georgia',
  'Times New Roman',
  'Courier New',
  'system-ui',
  'serif',
  'sans-serif',
  'monospace',
];

/** Elements that draw a picture or a grid rather than words. */
const NOT_TEXT = new Set([
  'img',
  'svg',
  'x-icon',
  'x-shape',
  'x-connector',
  'video',
  'iframe',
  'hr',
]);

/** Attributes a component's use takes that are not its props. */
const NOT_PROPS = /^(name|style|class|id|hint-.*|data-.*)$/;

const Letter = (props: { children: string }) => (
  <span class="text-[10px] font-medium">{props.children}</span>
);

export interface ElementPropertiesProps {
  picked: PickedElement;
  source: SourceElement | undefined;
  /** Font families the deck or page loads, offered first. */
  fonts: readonly string[];
  /** Colours the source already uses. */
  colors: readonly string[];
  onStyle: (property: string, value: string | null) => void;
  onAttribute: (name: string, value: string | null) => void;
  onRetag: (tag: string) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  /** Ask for a new picture for an image. */
  onReplaceImage?: () => void;
}

function SizeField(props: {
  dimension: 'width' | 'height';
  written: string | undefined;
  computed: number | undefined;
  onChange: (value: string | null) => void;
}) {
  const mode = () => sizeMode(props.written);
  const isWidth = () => props.dimension === 'width';
  const label = () =>
    isWidth() ? t('canvasEditor.width') : t('canvasEditor.height');
  return (
    <InspectorField label={label()}>
      <div class="grid grid-cols-2 gap-1">
        <InspectorSelect<SizeMode>
          label={
            isWidth()
              ? t('canvasEditor.widthMode')
              : t('canvasEditor.heightMode')
          }
          value={mode()}
          options={sizeModes(props.dimension)}
          onChange={(next) => props.onChange(sizeValue(next, props.computed))}
        />
        <InspectorNumberField
          label={label()}
          icon={
            <Letter>
              {isWidth()
                ? t('canvasEditor.letterWidth')
                : t('canvasEditor.letterHeight')}
            </Letter>
          }
          value={props.computed}
          min={0}
          max={20_000}
          unit="px"
          onChange={(value) => props.onChange(`${value}px`)}
        />
      </div>
    </InspectorField>
  );
}

/** The properties panel's sections for one picked element. */
export function ElementProperties(props: ElementPropertiesProps) {
  const styles = () => props.picked.styles;
  const written = (property: string) =>
    props.source ? styleProperty(props.source.style, property) : undefined;
  const isText = () =>
    !props.picked.imported && !NOT_TEXT.has(props.picked.tag);
  const fontOptions = () => {
    const current = firstFontFamily(styles()['font-family']);
    const families = [
      ...(current ? [current] : []),
      ...props.fonts,
      ...DEFAULT_FONTS,
    ];
    return [...new Set(families)].map((family) => ({
      value: family,
      label: family,
    }));
  };
  /** The named weights, plus a numbered one the element uses (320). */
  const weightOptions = () => {
    const current = styles()['font-weight'];
    const weights: { value: string; label: string }[] = fontWeights();
    if (!current || weights.some((weight) => weight.value === current))
      return weights;
    return [...weights, { value: current, label: current }].sort(
      (a, b) => Number(a.value) - Number(b.value)
    );
  };
  const textStyleOptions = () => {
    const styles = textStyles();
    return styles.some((style) => style.value === props.picked.tag)
      ? styles
      : [
          { value: props.picked.tag, label: elementLabel(props.picked.tag) },
          ...styles,
        ];
  };
  const componentProps = () =>
    Object.entries(props.source?.attributes ?? {}).filter(
      ([name]) => !NOT_PROPS.test(name)
    );

  return (
    <div data-slides-element-properties>
      <div class="flex h-10 items-center justify-between gap-2 border-b border-edge-muted px-3">
        <span
          class="truncate text-xs font-medium"
          data-testid="element-properties-title"
        >
          {props.picked.imported
            ? t('canvasEditor.componentNamed', {
                name: props.source?.attributes.name ?? '',
              })
            : elementLabel(props.picked.tag)}
        </span>
        <Show when={props.picked.path.length > 0}>
          <div class="flex items-center">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('canvasEditor.duplicateElement')}
              tooltip={t('canvasEditor.duplicate')}
              onClick={props.onDuplicate}
            >
              <CopyIcon class="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('canvasEditor.deleteElement')}
              tooltip={t('canvasEditor.delete')}
              onClick={props.onRemove}
            >
              <TrashIcon class="size-3.5" />
            </Button>
          </div>
        </Show>
      </div>

      <Show when={props.picked.imported}>
        <InspectorSection title={t('canvasEditor.props')}>
          <p class="text-[10px] text-ink-muted">
            {t('canvasEditor.componentHint')}
          </p>
          <For each={componentProps()}>
            {([name, value]) => (
              <InspectorField label={name}>
                <Input
                  size="sm"
                  aria-label={t('canvasEditor.propNamed', { name })}
                  value={value}
                  onChange={(event) =>
                    props.onAttribute(name, event.currentTarget.value)
                  }
                />
              </InspectorField>
            )}
          </For>
          <Show when={componentProps().length === 0}>
            <p class="text-xs text-ink-muted">
              {t('canvasEditor.noPropsHere')}
            </p>
          </Show>
        </InspectorSection>
      </Show>

      <Show when={isText()}>
        <InspectorSection title={t('canvasEditor.text')}>
          <Show when={props.source?.bound}>
            <p class="text-[10px] text-ink-muted">
              {t('canvasEditor.boundTextHint')}
            </p>
          </Show>
          <Show when={props.picked.path.length > 0}>
            <InspectorField label={t('canvasEditor.textStyle')}>
              <InspectorSelect
                label={t('canvasEditor.textStyle')}
                value={props.picked.tag}
                options={textStyleOptions()}
                onChange={props.onRetag}
              />
            </InspectorField>
          </Show>
          <InspectorField label={t('canvasEditor.font')}>
            <InspectorSelect
              label={t('canvasEditor.fontFamily')}
              value={firstFontFamily(styles()['font-family'])}
              options={fontOptions()}
              onChange={(family) =>
                props.onStyle('font-family', fontFamilyValue(family))
              }
            />
          </InspectorField>
          <div class="grid grid-cols-2 gap-2">
            <InspectorField label={t('canvasEditor.fontWeightShort')}>
              <InspectorSelect
                label={t('canvasEditor.fontWeight')}
                value={styles()['font-weight']}
                options={weightOptions()}
                onChange={(weight) => props.onStyle('font-weight', weight)}
              />
            </InspectorField>
            <InspectorField label={t('canvasEditor.size')}>
              <InspectorNumberField
                label={t('canvasEditor.fontSize')}
                icon={<TextT class="size-3" />}
                value={pixels(styles()['font-size'])}
                min={1}
                max={1000}
                unit="px"
                onChange={(size) => props.onStyle('font-size', `${size}px`)}
              />
            </InspectorField>
          </div>
          <InspectorField label={t('canvasEditor.spacing')}>
            <div class="grid grid-cols-2 gap-2">
              <InspectorNumberField
                label={t('canvasEditor.lineHeight')}
                icon={<Letter>{t('canvasEditor.letterLineHeight')}</Letter>}
                value={lineHeightRatio(styles())}
                min={0.5}
                max={5}
                step={0.05}
                onChange={(ratio) =>
                  props.onStyle('line-height', String(ratio))
                }
              />
              <InspectorNumberField
                label={t('canvasEditor.letterSpacing')}
                icon={<Letter>{t('canvasEditor.letterLetterSpacing')}</Letter>}
                value={pixels(styles()['letter-spacing']) ?? 0}
                min={-50}
                max={100}
                step={0.1}
                unit="px"
                onChange={(spacing) =>
                  props.onStyle('letter-spacing', `${spacing}px`)
                }
              />
            </div>
          </InspectorField>
          <InspectorField label={t('canvasEditor.color')}>
            <InspectorColorField
              canvasColors={props.colors}
              label={t('canvasEditor.text')}
              value={colorToHex(styles().color)}
              onChange={(color) => props.onStyle('color', color)}
            />
          </InspectorField>
          <InspectorField label={t('canvasEditor.align')}>
            <TextAlignGroup
              alignments={TEXT_ALIGNMENTS}
              value={styles()['text-align']}
              onChange={(align) => props.onStyle('text-align', align)}
            />
          </InspectorField>
        </InspectorSection>
      </Show>

      <Show when={props.picked.tag === 'img' && !props.picked.imported}>
        <InspectorSection title={t('canvasEditor.image')}>
          <Show when={props.onReplaceImage}>
            {(replace) => (
              <Button size="sm" variant="secondary" onClick={() => replace()()}>
                {t('canvasEditor.replaceImage')}
              </Button>
            )}
          </Show>
          <InspectorField label={t('canvasEditor.description')}>
            <Input
              size="sm"
              aria-label={t('canvasEditor.imageDescription')}
              value={props.source?.attributes.alt ?? ''}
              onChange={(event) =>
                props.onAttribute('alt', event.currentTarget.value || null)
              }
            />
          </InspectorField>
          <InspectorField label={t('canvasEditor.fitLabel')}>
            <InspectorSelect
              label={t('canvasEditor.imageFit')}
              value={styles()['object-fit'] ?? written('object-fit') ?? 'fill'}
              options={[
                { value: 'fill', label: t('canvasEditor.stretch') },
                { value: 'cover', label: t('canvasEditor.fitCover') },
                { value: 'contain', label: t('canvasEditor.fit') },
              ]}
              onChange={(fit) => props.onStyle('object-fit', fit)}
            />
          </InspectorField>
        </InspectorSection>
      </Show>

      <Show when={props.picked.tag === 'a' && !props.picked.imported}>
        <InspectorSection title={t('canvasEditor.link')}>
          <InspectorField label={t('canvasEditor.address')}>
            <Input
              size="sm"
              aria-label={t('canvasEditor.linkAddress')}
              value={props.source?.attributes.href ?? ''}
              onChange={(event) =>
                props.onAttribute('href', event.currentTarget.value || null)
              }
            />
          </InspectorField>
        </InspectorSection>
      </Show>

      <Show when={!props.picked.imported}>
        <InspectorSection title={t('canvasEditor.size')}>
          <SizeField
            dimension="width"
            written={written('width')}
            computed={pixels(styles().width)}
            onChange={(value) => props.onStyle('width', value)}
          />
          <SizeField
            dimension="height"
            written={written('height')}
            computed={pixels(styles().height)}
            onChange={(value) => props.onStyle('height', value)}
          />
        </InspectorSection>

        <Show when={styles().position === 'absolute'}>
          <InspectorSection title={t('canvasEditor.position')}>
            <div class="grid grid-cols-2 gap-2">
              <InspectorNumberField
                label="X"
                icon={<Letter>X</Letter>}
                value={pixels(styles().left)}
                min={-20_000}
                max={20_000}
                unit="px"
                onChange={(x) => props.onStyle('left', `${x}px`)}
              />
              <InspectorNumberField
                label="Y"
                icon={<Letter>Y</Letter>}
                value={pixels(styles().top)}
                min={-20_000}
                max={20_000}
                unit="px"
                onChange={(y) => props.onStyle('top', `${y}px`)}
              />
            </div>
          </InspectorSection>
        </Show>

        <InspectorSection title={t('canvasEditor.layout')}>
          <div class="grid grid-cols-2 gap-2">
            <InspectorField label={t('canvasEditor.padding')}>
              <InspectorNumberField
                label={t('canvasEditor.padding')}
                icon={<Letter>{t('canvasEditor.letterPadding')}</Letter>}
                value={uniformSides(styles(), 'padding')}
                min={0}
                max={2000}
                unit="px"
                onChange={(value) => props.onStyle('padding', `${value}px`)}
              />
            </InspectorField>
            <InspectorField label={t('canvasEditor.margin')}>
              <InspectorNumberField
                label={t('canvasEditor.margin')}
                icon={<Letter>{t('canvasEditor.letterMargin')}</Letter>}
                value={uniformSides(styles(), 'margin')}
                min={-2000}
                max={2000}
                unit="px"
                onChange={(value) => props.onStyle('margin', `${value}px`)}
              />
            </InspectorField>
          </div>
        </InspectorSection>

        <InspectorSection title={t('canvasEditor.appearance')}>
          <InspectorField label={t('canvasEditor.fill')}>
            <InspectorColorField
              canvasColors={props.colors}
              label={t('canvasEditor.fill')}
              value={colorToHex(styles()['background-color'])}
              onChange={(color) => props.onStyle('background', color)}
            />
          </InspectorField>
          <div class="grid grid-cols-2 gap-2">
            <InspectorField label={t('canvasEditor.opacity')}>
              <InspectorNumberField
                label={t('canvasEditor.opacity')}
                icon={<Letter>%</Letter>}
                value={Math.round(Number(styles().opacity ?? 1) * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(value) =>
                  // Explicit even at full: a class may set it lower.
                  props.onStyle('opacity', String(Math.min(value, 100) / 100))
                }
              />
            </InspectorField>
            <InspectorField label={t('canvasEditor.radius')}>
              <InspectorNumberField
                label={t('canvasEditor.cornerRadius')}
                icon={<Letter>{t('canvasEditor.letterRadius')}</Letter>}
                value={pixels(styles()['border-top-left-radius'])}
                min={0}
                max={2000}
                unit="px"
                onChange={(value) =>
                  props.onStyle('border-radius', `${value}px`)
                }
              />
            </InspectorField>
          </div>
          <InspectorField label={t('canvasEditor.border')}>
            <div class="grid grid-cols-[5rem_1fr] gap-2">
              <InspectorNumberField
                label={t('canvasEditor.borderWidth')}
                icon={<Letter>{t('canvasEditor.letterBorder')}</Letter>}
                value={
                  styles()['border-top-style'] === 'none'
                    ? 0
                    : pixels(styles()['border-top-width'])
                }
                min={0}
                max={200}
                unit="px"
                onChange={(value) =>
                  props.onStyle(
                    'border',
                    value
                      ? `${value}px solid ${colorToHex(styles()['border-top-color']) ?? 'currentColor'}`
                      : 'none'
                  )
                }
              />
              <InspectorColorField
                canvasColors={props.colors}
                label={t('canvasEditor.border')}
                value={colorToHex(styles()['border-top-color'])}
                onChange={(color) =>
                  props.onStyle(
                    'border',
                    `${Math.max(1, pixels(styles()['border-top-width']) ?? 1)}px solid ${color}`
                  )
                }
              />
            </div>
          </InspectorField>
        </InspectorSection>
      </Show>
    </div>
  );
}
