import { type TranslationKey, t } from '@app/lib/i18n';
import AlignCenter from '@icon/system/regular/text-align-center.svg';
import AlignJustify from '@icon/system/regular/text-align-justify.svg';
import AlignLeft from '@icon/system/regular/text-align-left.svg';
import AlignRight from '@icon/system/regular/text-align-right.svg';
import { Button } from '@ui';
import { For } from 'solid-js';
import { Dynamic } from 'solid-js/web';

type AlignmentOption<Value extends string> = {
  value: Value;
  label: TranslationKey;
  /** What its button does, for a panel that aligns only text. */
  action: TranslationKey;
  /** The same, where the panel also aligns objects. */
  textAction?: TranslationKey;
  icon: typeof AlignLeft;
};

const alignment = <const Value extends string>(
  option: AlignmentOption<Value>
) => option;

/** Left, centre and right, for text that cannot be justified. */
export const FLUSH_ALIGNMENTS = [
  alignment({
    value: 'left',
    label: 'canvasEditor.left',
    action: 'canvasEditor.alignLeft',
    textAction: 'canvasEditor.alignTextLeft',
    icon: AlignLeft,
  }),
  alignment({
    value: 'center',
    label: 'canvasEditor.center',
    action: 'canvasEditor.alignCenter',
    textAction: 'canvasEditor.alignTextCenter',
    icon: AlignCenter,
  }),
  alignment({
    value: 'right',
    label: 'canvasEditor.right',
    action: 'canvasEditor.alignRight',
    textAction: 'canvasEditor.alignTextRight',
    icon: AlignRight,
  }),
] as const;

/** The ways a block of text can be aligned, in the order they are offered. */
export const TEXT_ALIGNMENTS = [
  ...FLUSH_ALIGNMENTS,
  alignment({
    value: 'justify',
    label: 'canvasEditor.justify',
    action: 'canvasEditor.alignJustify',
    icon: AlignJustify,
  }),
] as const;

type Alignment = (typeof TEXT_ALIGNMENTS)[number];

/**
 * An inspector's row of text-alignment buttons, the current one pressed. A
 * panel that also aligns objects sets `besideObjects`, so its text buttons are
 * named apart from the object ones.
 */
export function TextAlignGroup<Choice extends Alignment>(props: {
  alignments: readonly Choice[];
  value: string | undefined;
  onChange: (align: Choice['value']) => void;
  besideObjects?: boolean;
}) {
  return (
    <div
      class="flex gap-1"
      role="group"
      aria-label={t('canvasEditor.textAlign')}
    >
      <For each={props.alignments}>
        {(alignment) => (
          <Button
            variant={props.value === alignment.value ? 'primary' : 'ghost'}
            size="icon-xs"
            aria-label={t(
              (props.besideObjects && alignment.textAction) || alignment.action
            )}
            aria-pressed={props.value === alignment.value}
            tooltip={t(alignment.label)}
            onClick={() => props.onChange(alignment.value)}
          >
            <Dynamic component={alignment.icon} class="size-3.5" />
          </Button>
        )}
      </For>
    </div>
  );
}
