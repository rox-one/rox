/**
 * The spreadsheet ribbon's Home tab: Clipboard, Font, Alignment, Number and
 * Editing groups shared by the desktop ribbon and phone command sheet.
 */

import { t } from '@app/lib/i18n';
import {
  ColorBarIcon,
  PopoverItem,
  PopoverLabel,
  PopoverRow,
  PopoverSeparator,
  RibbonButton,
  RibbonGroup,
  RibbonLargeButton,
  RibbonPopover,
  RibbonRow,
  RibbonSplitButton,
  RibbonStack,
  RibbonTextButton,
  useInRibbonSheet,
} from '@core/component/OfficeRibbon/controls';
import type { RibbonTab } from '@core/component/OfficeRibbon/ribbon';
import AlignMiddle from '@icon/system/regular/align-center-vertical-simple.svg';
import ArrowBendDownRight from '@icon/system/regular/arrow-bend-down-right.svg';
import ArrowDown from '@icon/system/regular/arrow-down.svg';
import ArrowRight from '@icon/system/regular/arrow-right.svg';
import Clipboard from '@icon/system/regular/clipboard-text.svg';
import CurrencyDollar from '@icon/system/regular/currency-dollar.svg';
import Eraser from '@icon/system/regular/eraser.svg';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import Minus from '@icon/system/regular/minus.svg';
import PaintBucket from '@icon/system/regular/paint-bucket.svg';
import Percent from '@icon/system/regular/percent.svg';
import Plus from '@icon/system/regular/plus.svg';
import Sigma from '@icon/system/regular/sigma.svg';
import Table from '@icon/system/regular/table.svg';
import TextColor from '@icon/system/regular/text-a-underline.svg';
import TextAlignCenter from '@icon/system/regular/text-align-center.svg';
import TextAlignLeft from '@icon/system/regular/text-align-left.svg';
import TextAlignRight from '@icon/system/regular/text-align-right.svg';
import TextB from '@icon/system/regular/text-b.svg';
import TextIndent from '@icon/system/regular/text-indent.svg';
import TextItalic from '@icon/system/regular/text-italic.svg';
import TextOutdent from '@icon/system/regular/text-outdent.svg';
import TextStrikethrough from '@icon/system/regular/text-strikethrough.svg';
import TextUnderline from '@icon/system/regular/text-underline.svg';
import { Button } from '@ui/components/Button';
import { For, type JSX, Show } from 'solid-js';
import type { SpreadsheetCell } from '../core/spreadsheet-document';
import { functionHint, numberFormatLabel } from '../core/spreadsheet-labels';
import {
  SPREADSHEET_DATE_FORMATS,
  SPREADSHEET_FUNCTIONS,
  SPREADSHEET_NUMBER_FORMATS,
  type SpreadsheetToolbarProps,
} from '../core/toolbar-types';

const FONT_FAMILIES = [
  {
    value: 'sans',
    label: 'spreadsheetEditor.fontSans',
    font: 'var(--font-sans)',
  },
  {
    value: 'serif',
    label: 'spreadsheetEditor.fontSerif',
    font: 'Georgia, serif',
  },
  {
    value: 'mono',
    label: 'spreadsheetEditor.fontMono',
    font: 'var(--font-mono)',
  },
] as const;

const ALIGNMENTS = {
  auto: 'spreadsheetEditor.automatic',
  left: 'spreadsheetEditor.alignLeft',
  center: 'spreadsheetEditor.alignCenter',
  right: 'spreadsheetEditor.alignRight',
  top: 'spreadsheetEditor.alignTop',
  middle: 'spreadsheetEditor.alignMiddle',
  bottom: 'spreadsheetEditor.alignBottom',
} as const;

// These are document colors, rather than application theme colors.
const CELL_COLORS = [
  { value: '#000000', name: 'spreadsheetEditor.black' },
  { value: '#434343', name: 'spreadsheetEditor.charcoal' },
  { value: '#666666', name: 'spreadsheetEditor.gray' },
  { value: '#b7b7b7', name: 'spreadsheetEditor.lightGray' },
  { value: '#d9d9d9', name: 'spreadsheetEditor.silver' },
  { value: '#ffffff', name: 'spreadsheetEditor.white' },
  { value: '#ea4335', name: 'spreadsheetEditor.red' },
  { value: '#ff9900', name: 'spreadsheetEditor.orange' },
  { value: '#fbbc04', name: 'spreadsheetEditor.yellow' },
  { value: '#34a853', name: 'spreadsheetEditor.green' },
  { value: '#4285f4', name: 'spreadsheetEditor.blue' },
  { value: '#a142f4', name: 'spreadsheetEditor.purple' },
  { value: '#f4cccc', name: 'spreadsheetEditor.lightRed' },
  { value: '#fce5cd', name: 'spreadsheetEditor.lightOrange' },
  { value: '#fff2cc', name: 'spreadsheetEditor.lightYellow' },
  { value: '#d9ead3', name: 'spreadsheetEditor.lightGreen' },
  { value: '#cfe2f3', name: 'spreadsheetEditor.lightBlue' },
  { value: '#d9d2e9', name: 'spreadsheetEditor.lightPurple' },
] as const;

const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 36;

/**
 * A font size step: a small ribbon button, or in a phone sheet a plain one
 * beside the size (a tile with a caption would split the stepper).
 */
function SizeStep(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: JSX.Element;
}) {
  return (
    <Show
      when={useInRibbonSheet()}
      fallback={
        <RibbonButton
          aria-label={props.label}
          tooltip={props.label}
          disabled={props.disabled}
          onClick={() => props.onClick()}
        >
          {props.children}
        </RibbonButton>
      }
    >
      <Button
        variant="ghost"
        size="icon-lg"
        class="[&_svg]:size-5"
        aria-label={props.label}
        disabled={props.disabled}
        onClick={() => props.onClick()}
      >
        {props.children}
      </Button>
    </Show>
  );
}

function CellColorMenu(
  props: SpreadsheetToolbarProps & { kind: 'textColor' | 'fillColor' }
) {
  const label = () =>
    props.kind === 'textColor'
      ? t('spreadsheetEditor.textColor')
      : t('spreadsheetEditor.fillColor');
  const current = () => props.cell?.[props.kind] || undefined;
  return (
    <RibbonPopover
      label={label()}
      disabled={props.readonly}
      icon={
        <ColorBarIcon
          icon={props.kind === 'textColor' ? <TextColor /> : <PaintBucket />}
          color={
            current() ??
            (props.kind === 'textColor'
              ? 'var(--color-ink)'
              : 'var(--color-edge)')
          }
        />
      }
    >
      {(close) => (
        <div class="flex flex-col gap-1">
          <PopoverItem
            label={
              props.kind === 'textColor'
                ? t('spreadsheetEditor.automatic')
                : t('spreadsheetEditor.noFill')
            }
            active={!current()}
            onClick={() => {
              close();
              props.onStyle({ [props.kind]: '' });
            }}
          />
          <div class="grid grid-cols-6 gap-1 p-1.5 touch:grid-cols-5">
            <For each={CELL_COLORS}>
              {(color) => (
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={current() === color.value}
                  aria-label={`${label()}: ${t(color.name)}`}
                  title={t(color.name)}
                  class="size-6 rounded-sm border border-edge-muted outline-none hover:ring-2 hover:ring-accent focus-visible:ring-2 focus-visible:ring-accent touch:size-[44px]"
                  classList={{
                    'ring-2 ring-accent': current() === color.value,
                  }}
                  style={{ 'background-color': color.value }}
                  onClick={() => {
                    close();
                    props.onStyle({ [props.kind]: color.value });
                  }}
                />
              )}
            </For>
          </div>
        </div>
      )}
    </RibbonPopover>
  );
}

function ToggleButton(props: {
  label: string;
  tooltip?: string;
  on: boolean;
  disabled: boolean;
  onClick: () => void;
  children: JSX.Element;
}) {
  return (
    <RibbonButton
      aria-label={props.label}
      tooltip={props.tooltip ?? props.label}
      aria-pressed={props.on}
      disabled={props.disabled}
      onClick={() => props.onClick()}
    >
      {props.children}
    </RibbonButton>
  );
}

function BorderMenu(props: SpreadsheetToolbarProps) {
  const choices: Array<{ label: string; run: () => void }> = [
    {
      label: t('spreadsheetEditor.allBorders'),
      run: () => props.onCommand('border-all'),
    },
    {
      label: t('spreadsheetEditor.outerBorders'),
      run: () => props.onCommand('border-outer'),
    },
    {
      label: t('spreadsheetEditor.bottomBorder'),
      run: () => props.onStyle({ borderBottom: true }),
    },
    {
      label: t('spreadsheetEditor.topBorder'),
      run: () => props.onStyle({ borderTop: true }),
    },
    {
      label: t('spreadsheetEditor.leftBorder'),
      run: () => props.onStyle({ borderLeft: true }),
    },
    {
      label: t('spreadsheetEditor.rightBorder'),
      run: () => props.onStyle({ borderRight: true }),
    },
    {
      label: t('spreadsheetEditor.clearBorders'),
      run: () => props.onCommand('border-none'),
    },
  ];
  return (
    <RibbonPopover
      label={t('spreadsheetEditor.borders')}
      icon={<Table />}
      disabled={props.readonly}
    >
      {(close) => (
        <For each={choices}>
          {(choice) => (
            <PopoverItem
              label={choice.label}
              onClick={() => {
                close();
                choice.run();
              }}
            />
          )}
        </For>
      )}
    </RibbonPopover>
  );
}

function FontGroup(props: SpreadsheetToolbarProps) {
  const size = () => props.cell?.fontSize ?? 10;
  const setSize = (value: number) => {
    if (Number.isFinite(value))
      props.onStyle({
        fontSize: Math.max(
          MIN_FONT_SIZE,
          Math.min(MAX_FONT_SIZE, Math.round(value))
        ),
      });
  };
  const cell = () => props.cell;
  const style = (patch: Partial<Omit<SpreadsheetCell, 'value'>>) =>
    props.onStyle(patch);
  return (
    <RibbonGroup label={t('spreadsheetEditor.font')} icon={<TextColor />}>
      <RibbonStack>
        <RibbonRow>
          <RibbonPopover
            label={t('spreadsheetEditor.fontFamily')}
            field="w-28"
            text={t(
              FONT_FAMILIES.find((font) => font.value === cell()?.fontFamily)
                ?.label ?? 'spreadsheetEditor.fontSans'
            )}
            disabled={props.readonly}
          >
            {(close) => (
              <For each={FONT_FAMILIES}>
                {(font) => (
                  <PopoverRow
                    active={(cell()?.fontFamily ?? 'sans') === font.value}
                    onClick={() => {
                      close();
                      style({ fontFamily: font.value });
                    }}
                  >
                    <span style={{ 'font-family': font.font }}>
                      {t(font.label)}
                    </span>
                  </PopoverRow>
                )}
              </For>
            )}
          </RibbonPopover>
          {/* One row in a phone sheet too: − size + reads as a stepper. */}
          <div class="flex items-center gap-0.5">
            <SizeStep
              label={t('spreadsheetEditor.decreaseFontSize')}
              disabled={props.readonly || size() <= MIN_FONT_SIZE}
              onClick={() => setSize(size() - 1)}
            >
              <Minus />
            </SizeStep>
            <input
              aria-label={t('spreadsheetEditor.fontSize')}
              title={t('spreadsheetEditor.fontSize')}
              inputmode="numeric"
              type="number"
              min={MIN_FONT_SIZE}
              max={MAX_FONT_SIZE}
              value={size()}
              disabled={props.readonly}
              class="h-7 w-9 appearance-none rounded-md border border-edge-muted bg-input text-center text-ink text-xs outline-none focus:border-accent disabled:opacity-50 touch:h-[44px] touch:w-[44px] touch:text-[max(16px,1rem)] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              onChange={(event) => {
                setSize(Number(event.currentTarget.value));
                event.currentTarget.value = String(size());
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.blur();
                  props.onRestoreFocus?.();
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.currentTarget.value = String(size());
                  event.currentTarget.blur();
                  props.onRestoreFocus?.();
                }
              }}
            />
            <SizeStep
              label={t('spreadsheetEditor.increaseFontSize')}
              disabled={props.readonly || size() >= MAX_FONT_SIZE}
              onClick={() => setSize(size() + 1)}
            >
              <Plus />
            </SizeStep>
          </div>
        </RibbonRow>
        <RibbonRow>
          <ToggleButton
            label={t('spreadsheetEditor.bold')}
            tooltip={t('spreadsheetEditor.boldTip')}
            on={!!cell()?.bold}
            disabled={props.readonly}
            onClick={() => style({ bold: !cell()?.bold })}
          >
            <TextB />
          </ToggleButton>
          <ToggleButton
            label={t('spreadsheetEditor.italic')}
            tooltip={t('spreadsheetEditor.italicTip')}
            on={!!cell()?.italic}
            disabled={props.readonly}
            onClick={() => style({ italic: !cell()?.italic })}
          >
            <TextItalic />
          </ToggleButton>
          <ToggleButton
            label={t('spreadsheetEditor.underline')}
            tooltip={t('spreadsheetEditor.underlineTip')}
            on={!!cell()?.underline}
            disabled={props.readonly}
            onClick={() => style({ underline: !cell()?.underline })}
          >
            <TextUnderline />
          </ToggleButton>
          <ToggleButton
            label={t('spreadsheetEditor.strikethrough')}
            on={!!cell()?.strikethrough}
            disabled={props.readonly}
            onClick={() => style({ strikethrough: !cell()?.strikethrough })}
          >
            <TextStrikethrough />
          </ToggleButton>
          <BorderMenu {...props} />
          <CellColorMenu {...props} kind="fillColor" />
          <CellColorMenu {...props} kind="textColor" />
        </RibbonRow>
      </RibbonStack>
    </RibbonGroup>
  );
}

function AlignmentGroup(props: SpreadsheetToolbarProps) {
  const horizontal = () => props.cell?.horizontalAlign ?? 'auto';
  return (
    <RibbonGroup
      label={t('spreadsheetEditor.alignment')}
      icon={<TextAlignLeft />}
    >
      <RibbonStack>
        <RibbonRow>
          <RibbonPopover
            label={t('spreadsheetEditor.horizontalAlignment')}
            disabled={props.readonly}
            icon={
              horizontal() === 'center' ? (
                <TextAlignCenter />
              ) : horizontal() === 'right' ? (
                <TextAlignRight />
              ) : (
                <TextAlignLeft />
              )
            }
          >
            {(close) => (
              <For each={['auto', 'left', 'center', 'right'] as const}>
                {(align) => (
                  <PopoverItem
                    label={t(ALIGNMENTS[align])}
                    active={horizontal() === align}
                    onClick={() => {
                      close();
                      props.onStyle({ horizontalAlign: align });
                    }}
                  />
                )}
              </For>
            )}
          </RibbonPopover>
          <RibbonPopover
            label={t('spreadsheetEditor.verticalAlignment')}
            disabled={props.readonly}
            icon={<AlignMiddle />}
          >
            {(close) => (
              <For each={['top', 'middle', 'bottom'] as const}>
                {(align) => (
                  <PopoverItem
                    label={t(ALIGNMENTS[align])}
                    active={(props.cell?.verticalAlign ?? 'middle') === align}
                    onClick={() => {
                      close();
                      props.onStyle({ verticalAlign: align });
                    }}
                  />
                )}
              </For>
            )}
          </RibbonPopover>
        </RibbonRow>
        <RibbonRow>
          <RibbonButton
            aria-label={t('spreadsheetEditor.decreaseIndent')}
            tooltip={t('spreadsheetEditor.decreaseIndent')}
            disabled={props.readonly}
            onClick={() => props.onCommand('indent-decrease')}
          >
            <TextOutdent />
          </RibbonButton>
          <RibbonButton
            aria-label={t('spreadsheetEditor.increaseIndent')}
            tooltip={t('spreadsheetEditor.increaseIndent')}
            disabled={props.readonly}
            onClick={() => props.onCommand('indent-increase')}
          >
            <TextIndent />
          </RibbonButton>
        </RibbonRow>
      </RibbonStack>
      <RibbonStack>
        <RibbonTextButton
          aria-label={t('spreadsheetEditor.wrapText')}
          aria-pressed={!!props.cell?.wrap}
          disabled={props.readonly}
          onClick={() => props.onStyle({ wrap: !props.cell?.wrap })}
        >
          <ArrowBendDownRight />
          {t('spreadsheetEditor.wrapTextButton')}
        </RibbonTextButton>
      </RibbonStack>
    </RibbonGroup>
  );
}

function NumberGroup(props: SpreadsheetToolbarProps) {
  const decimals = () =>
    props.cell?.decimals != null && props.cell.decimals >= 0
      ? props.cell.decimals
      : 2;
  const format = () => props.cell?.format ?? 'general';
  const formatLabel = () => numberFormatLabel(format());
  return (
    <RibbonGroup
      label={t('spreadsheetEditor.number')}
      icon={<CurrencyDollar />}
    >
      <RibbonStack>
        <RibbonPopover
          label={t('spreadsheetEditor.numberFormat')}
          field="w-[7.5rem]"
          text={formatLabel()}
          disabled={props.readonly}
        >
          {(close) => (
            <div class="flex max-h-[60vh] min-w-56 flex-col overflow-y-auto">
              <For each={SPREADSHEET_NUMBER_FORMATS}>
                {(item) => (
                  <PopoverItem
                    label={numberFormatLabel(item.value)}
                    hint={item.example}
                    active={format() === item.value}
                    onClick={() => {
                      close();
                      props.onStyle({ format: item.value });
                    }}
                  />
                )}
              </For>
              <PopoverSeparator />
              <PopoverLabel>{t('spreadsheetEditor.dateFormats')}</PopoverLabel>
              <For each={SPREADSHEET_DATE_FORMATS}>
                {(date) => (
                  <PopoverItem
                    label={date.example}
                    active={
                      format() === 'date' &&
                      props.cell?.numberFormat === date.numberFormat
                    }
                    onClick={() => {
                      close();
                      props.onStyle({
                        format: 'date',
                        numberFormat: date.numberFormat,
                      });
                    }}
                  />
                )}
              </For>
              <PopoverItem
                label={t('spreadsheetEditor.customDateTime')}
                onClick={() => {
                  close();
                  props.onCommand('custom-date-format');
                }}
              />
            </div>
          )}
        </RibbonPopover>
        <RibbonRow>
          <RibbonButton
            aria-label={t('spreadsheetEditor.formatCurrency')}
            tooltip={t('spreadsheetEditor.formatCurrency')}
            disabled={props.readonly}
            onClick={() => props.onStyle({ format: 'currency' })}
          >
            <CurrencyDollar />
          </RibbonButton>
          <RibbonButton
            aria-label={t('spreadsheetEditor.formatPercent')}
            tooltip={t('spreadsheetEditor.formatPercent')}
            disabled={props.readonly}
            onClick={() => props.onStyle({ format: 'percent' })}
          >
            <Percent />
          </RibbonButton>
          <RibbonButton
            aria-label={t('spreadsheetEditor.decreaseDecimals')}
            tooltip={t('spreadsheetEditor.decreaseDecimals')}
            class="w-auto px-1"
            disabled={props.readonly || decimals() === 0}
            onClick={() => props.onStyle({ decimals: decimals() - 1 })}
          >
            <span class="font-sans text-[11px] tracking-tight">.0←</span>
          </RibbonButton>
          <RibbonButton
            aria-label={t('spreadsheetEditor.increaseDecimals')}
            tooltip={t('spreadsheetEditor.increaseDecimals')}
            class="w-auto px-1"
            disabled={props.readonly || decimals() === 10}
            onClick={() => props.onStyle({ decimals: decimals() + 1 })}
          >
            <span class="font-sans text-[11px] tracking-tight">.00→</span>
          </RibbonButton>
        </RibbonRow>
      </RibbonStack>
    </RibbonGroup>
  );
}

function EditingGroup(props: SpreadsheetToolbarProps) {
  return (
    <RibbonGroup
      label={t('spreadsheetEditor.editing')}
      icon={<MagnifyingGlass />}
    >
      <RibbonStack>
        <RibbonPopover
          label={t('spreadsheetEditor.functions')}
          text={t('spreadsheetEditor.autoSum')}
          icon={<Sigma />}
          disabled={props.readonly}
        >
          {(close) => (
            <For each={SPREADSHEET_FUNCTIONS}>
              {(item) => (
                <PopoverItem
                  label={item.name}
                  hint={functionHint(item.command)}
                  onClick={() => {
                    close();
                    props.onCommand(item.command);
                  }}
                />
              )}
            </For>
          )}
        </RibbonPopover>
        <RibbonPopover
          label={t('spreadsheetEditor.fill')}
          text={t('spreadsheetEditor.fill')}
          icon={<ArrowDown />}
          disabled={props.readonly}
        >
          {(close) => (
            <>
              <PopoverItem
                label={t('spreadsheetEditor.fillDown')}
                icon={<ArrowDown class="size-4" />}
                onClick={() => {
                  close();
                  props.onCommand('fill-down');
                }}
              />
              <PopoverItem
                label={t('spreadsheetEditor.fillRight')}
                icon={<ArrowRight class="size-4" />}
                onClick={() => {
                  close();
                  props.onCommand('fill-right');
                }}
              />
            </>
          )}
        </RibbonPopover>
        <RibbonPopover
          label={t('spreadsheetEditor.clear')}
          text={t('spreadsheetEditor.clear')}
          icon={<Eraser />}
          disabled={props.readonly}
        >
          {(close) => (
            <>
              <PopoverItem
                label={t('spreadsheetEditor.clearFormatting')}
                icon={<Eraser class="size-4" />}
                onClick={() => {
                  close();
                  props.onCommand('clear-formatting');
                }}
              />
              <PopoverItem
                label={t('spreadsheetEditor.clearValues')}
                onClick={() => {
                  close();
                  props.onCommand('clear-values');
                }}
              />
            </>
          )}
        </RibbonPopover>
      </RibbonStack>
      <RibbonLargeButton
        label={t('spreadsheetEditor.find')}
        aria-label={t('spreadsheetEditor.findAndReplace')}
        tooltip={t('spreadsheetEditor.findAndReplaceTip')}
        icon={<MagnifyingGlass />}
        onClick={() => props.onCommand('find')}
      />
    </RibbonGroup>
  );
}

export function homeTab(props: SpreadsheetToolbarProps): RibbonTab {
  return {
    id: 'home',
    label: t('spreadsheetEditor.home'),
    content: () => (
      <>
        <RibbonGroup
          label={t('spreadsheetEditor.clipboard')}
          icon={<Clipboard />}
        >
          <RibbonSplitButton
            label={t('spreadsheetEditor.paste')}
            icon={<Clipboard />}
            disabled={props.readonly}
            onClick={() => props.onCommand('paste')}
            menuLabel={t('spreadsheetEditor.pasteSpecial')}
          >
            {(close) => (
              <>
                <Show when={!useInRibbonSheet()}>
                  <PopoverItem
                    label={t('spreadsheetEditor.paste')}
                    onClick={() => {
                      close();
                      props.onCommand('paste');
                    }}
                  />
                </Show>
                <PopoverItem
                  label={t('spreadsheetEditor.pasteValuesOnly')}
                  onClick={() => {
                    close();
                    props.onCommand('paste-values');
                  }}
                />
              </>
            )}
          </RibbonSplitButton>
        </RibbonGroup>
        <FontGroup {...props} />
        <AlignmentGroup {...props} />
        <NumberGroup {...props} />
        <EditingGroup {...props} />
      </>
    ),
  };
}
