/**
 * The Word editor's ribbon: Word's Home, Insert and Review tabs, and a Table
 * tab while the caret is in a table, on the office ribbon the presentation
 * and spreadsheet editors share (`@core/component/OfficeRibbon`).
 */

import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import {
  ColorBarIcon,
  PopoverItem,
  PopoverRow,
  PopoverSeparator,
  RibbonButton,
  RibbonGroup,
  RibbonLargeButton,
  RibbonPopover,
  RibbonRow,
  RibbonStack,
  RibbonTextButton,
} from '@core/component/OfficeRibbon/controls';
import {
  OfficeRibbon,
  type RibbonTab,
} from '@core/component/OfficeRibbon/ribbon';
import { useRibbonTabsOnlyStorage } from '@core/component/OfficeRibbon/tabs-only';
import ArrowClockwise from '@icon/system/regular/arrow-clockwise.svg';
import ArrowCounterClockwise from '@icon/system/regular/arrow-counter-clockwise.svg';
import ArrowsDownUp from '@icon/system/regular/arrows-down-up.svg';
import AsteriskSimple from '@icon/system/regular/asterisk-simple.svg';
import ChatCircleText from '@icon/system/regular/chat-circle-text.svg';
import Check from '@icon/system/regular/check.svg';
import ColumnsPlusLeft from '@icon/system/regular/columns-plus-left.svg';
import ColumnsPlusRight from '@icon/system/regular/columns-plus-right.svg';
import Eye from '@icon/system/regular/eye.svg';
import EyeSlash from '@icon/system/regular/eye-slash.svg';
import GitDiff from '@icon/system/regular/git-diff.svg';
import Highlighter from '@icon/system/regular/highlighter.svg';
import ListBullets from '@icon/system/regular/list-bullets.svg';
import ListNumbers from '@icon/system/regular/list-numbers.svg';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import Note from '@icon/system/regular/note.svg';
import RowsPlusBottom from '@icon/system/regular/rows-plus-bottom.svg';
import RowsPlusTop from '@icon/system/regular/rows-plus-top.svg';
import Table from '@icon/system/regular/table.svg';
import TextAUnderline from '@icon/system/regular/text-a-underline.svg';
import TextAa from '@icon/system/regular/text-aa.svg';
import TextAlignCenter from '@icon/system/regular/text-align-center.svg';
import TextAlignJustify from '@icon/system/regular/text-align-justify.svg';
import TextAlignLeft from '@icon/system/regular/text-align-left.svg';
import TextAlignRight from '@icon/system/regular/text-align-right.svg';
import TextB from '@icon/system/regular/text-b.svg';
import TextIndent from '@icon/system/regular/text-indent.svg';
import TextItalic from '@icon/system/regular/text-italic.svg';
import TextOutdent from '@icon/system/regular/text-outdent.svg';
import TextStrikethrough from '@icon/system/regular/text-strikethrough.svg';
import TextSubscript from '@icon/system/regular/text-subscript.svg';
import TextSuperscript from '@icon/system/regular/text-superscript.svg';
import TextTSlash from '@icon/system/regular/text-t-slash.svg';
import TextUnderline from '@icon/system/regular/text-underline.svg';
import Trash from '@icon/system/regular/trash.svg';
import X from '@icon/system/regular/x.svg';
import { For, type JSX, Show } from 'solid-js';
import { DOCX_TABS_ONLY_STORE } from './DocxSkeleton';

export type DocxInlineFormat =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'superscript'
  | 'subscript';
/** Table row and column commands. */
export type DocxTableOp =
  | 'rowAbove'
  | 'rowBelow'
  | 'columnLeft'
  | 'columnRight'
  | 'deleteRow'
  | 'deleteColumn'
  | 'deleteTable';
export type DocxAlignment = 'left' | 'center' | 'right' | 'justify';
export type DocxParagraphStyle = { id: string; name: string };

/** Font sizes offered in the size picker (points). */
const FONT_SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];

/** Font families offered in the font picker. */
const FONT_FAMILIES = [
  'Arial',
  'Calibri',
  'Cambria',
  'Courier New',
  'Garamond',
  'Georgia',
  'Segoe UI',
  'Tahoma',
  'Times New Roman',
  'Verdana',
];

/** Word's standard text colors (`RRGGBB`). */
const TEXT_COLORS: Array<{ name: TranslationKey; hex: string }> = [
  { name: 'documentEditor.black', hex: '000000' },
  { name: 'documentEditor.darkRed', hex: 'C00000' },
  { name: 'documentEditor.red', hex: 'FF0000' },
  { name: 'documentEditor.orange', hex: 'FFC000' },
  { name: 'documentEditor.yellow', hex: 'FFFF00' },
  { name: 'documentEditor.lightGreen', hex: '92D050' },
  { name: 'documentEditor.green', hex: '00B050' },
  { name: 'documentEditor.lightBlue', hex: '00B0F0' },
  { name: 'documentEditor.blue', hex: '0070C0' },
  { name: 'documentEditor.darkBlue', hex: '002060' },
  { name: 'documentEditor.purple', hex: '7030A0' },
];

/** Word's highlight colors: name in the file, label, swatch. */
const HIGHLIGHTS: Array<{ value: string; name: TranslationKey; hex: string }> =
  [
    { value: 'yellow', name: 'documentEditor.yellow', hex: 'FFFF00' },
    { value: 'green', name: 'documentEditor.brightGreen', hex: '00FF00' },
    { value: 'cyan', name: 'documentEditor.turquoise', hex: '00FFFF' },
    { value: 'magenta', name: 'documentEditor.pink', hex: 'FF00FF' },
    { value: 'blue', name: 'documentEditor.blue', hex: '0000FF' },
    { value: 'red', name: 'documentEditor.red', hex: 'FF0000' },
    { value: 'darkBlue', name: 'documentEditor.darkBlue', hex: '000080' },
    { value: 'darkCyan', name: 'documentEditor.teal', hex: '008080' },
    { value: 'darkGreen', name: 'documentEditor.green', hex: '008000' },
    { value: 'darkMagenta', name: 'documentEditor.violet', hex: '800080' },
    { value: 'darkRed', name: 'documentEditor.darkRed', hex: '800000' },
    { value: 'darkYellow', name: 'documentEditor.darkYellow', hex: '808000' },
    { value: 'darkGray', name: 'documentEditor.gray50', hex: '808080' },
    { value: 'lightGray', name: 'documentEditor.gray25', hex: 'C0C0C0' },
  ];

/** Line spacing multiples offered. */
const LINE_SPACINGS = [1, 1.15, 1.5, 2, 2.5, 3];

const TABLE_INSERT_OPS: Array<{
  op: DocxTableOp;
  label: TranslationKey;
  icon: () => JSX.Element;
}> = [
  {
    op: 'rowAbove',
    label: 'documentEditor.insertRowAbove',
    icon: () => <RowsPlusTop />,
  },
  {
    op: 'rowBelow',
    label: 'documentEditor.insertRowBelow',
    icon: () => <RowsPlusBottom />,
  },
  {
    op: 'columnLeft',
    label: 'documentEditor.insertColumnLeft',
    icon: () => <ColumnsPlusLeft />,
  },
  {
    op: 'columnRight',
    label: 'documentEditor.insertColumnRight',
    icon: () => <ColumnsPlusRight />,
  },
];

const TABLE_DELETE_OPS: Array<{ op: DocxTableOp; label: TranslationKey }> = [
  { op: 'deleteRow', label: 'documentEditor.deleteRow' },
  { op: 'deleteColumn', label: 'documentEditor.deleteColumn' },
  { op: 'deleteTable', label: 'documentEditor.deleteTable' },
];

export type DocxRibbonProps = {
  canEdit: boolean;
  canComment: boolean;
  format: Partial<Record<DocxInlineFormat, boolean>>;
  /** Font size at the selection (points). */
  fontSize: number | null;
  /** Font family at the selection. */
  fontFamily: string | null;
  /** Text color at the selection (`RRGGBB`, null for automatic). */
  color: string | null;
  /** Highlight at the selection (a Word highlight name). */
  highlight: string | null;
  /** Line spacing of the paragraph as a multiple, when it is one. */
  lineSpacing: number | null;
  /** The caret is in a table. */
  inTable: boolean;
  paragraphStyle: string | null;
  paragraphStyles: DocxParagraphStyle[];
  /** Tracked changes shown inline (else the document as if accepted). */
  showMarkup: boolean;
  /** The document records everyone's edits as tracked changes. */
  tracking: boolean;
  /** The selection (or the caret) is on a tracked change. */
  onRevision: boolean;
  onFormat: (format: DocxInlineFormat) => void;
  onFontSize: (size: number) => void;
  onFontFamily: (family: string) => void;
  /** Set the text color (`RRGGBB`), or null for automatic. */
  onColor: (color: string | null) => void;
  /** Set the highlight (a Word highlight name), or null to remove it. */
  onHighlight: (highlight: string | null) => void;
  onClearFormat: () => void;
  /** Indent (or outdent) the paragraphs. */
  onIndent: (forward: boolean) => void;
  onLineSpacing: (multiple: number) => void;
  onTable: (op: DocxTableOp) => void;
  /** Put focus back in the document (after a menu closes). */
  onRefocus?: () => void;
  onParagraphStyle: (styleId: string) => void;
  onList: (kind: 'bullet' | 'number') => void;
  onAlign: (alignment: DocxAlignment) => void;
  onUndo: () => void;
  onRedo: () => void;
  onInsertTable: () => void;
  /** Insert a footnote (or endnote) at the caret. */
  onInsertNote: (endnote: boolean) => void;
  /** The selection is in the body (notes are inserted from there). */
  inBody: boolean;
  onToggleMarkup: () => void;
  onToggleTracking: () => void;
  /** Accept the change at the selection, or every change. */
  onAccept: (all: boolean) => void;
  /** Reject the change at the selection, or every change. */
  onReject: (all: boolean) => void;
  onComment: () => void;
  /** Open find (and replace). */
  onFind: () => void;
};

const INLINE: Array<{
  format: DocxInlineFormat;
  label: TranslationKey;
  icon: () => JSX.Element;
  shortcut?: string;
}> = [
  {
    format: 'bold',
    label: 'documentEditor.bold',
    icon: () => <TextB />,
    shortcut: 'Mod+B',
  },
  {
    format: 'italic',
    label: 'documentEditor.italic',
    icon: () => <TextItalic />,
    shortcut: 'Mod+I',
  },
  {
    format: 'underline',
    label: 'documentEditor.underline',
    icon: () => <TextUnderline />,
    shortcut: 'Mod+U',
  },
  {
    format: 'strike',
    label: 'documentEditor.strikethrough',
    icon: () => <TextStrikethrough />,
  },
  {
    format: 'superscript',
    label: 'documentEditor.superscript',
    icon: () => <TextSuperscript />,
    shortcut: 'Mod+Shift+=',
  },
  {
    format: 'subscript',
    label: 'documentEditor.subscript',
    icon: () => <TextSubscript />,
    shortcut: 'Mod+=',
  },
];

const ALIGNMENTS: Array<{
  alignment: DocxAlignment;
  label: TranslationKey;
  icon: () => JSX.Element;
}> = [
  {
    alignment: 'left',
    label: 'documentEditor.alignLeft',
    icon: () => <TextAlignLeft />,
  },
  {
    alignment: 'center',
    label: 'documentEditor.alignCenter',
    icon: () => <TextAlignCenter />,
  },
  {
    alignment: 'right',
    label: 'documentEditor.alignRight',
    icon: () => <TextAlignRight />,
  },
  {
    alignment: 'justify',
    label: 'documentEditor.justify',
    icon: () => <TextAlignJustify />,
  },
];

/** A square of a document color. */
function Swatch(props: { hex: string | null }) {
  return (
    <span
      class="inline-block size-3.5 shrink-0 rounded-[3px] border border-edge-muted"
      style={{ background: props.hex ? `#${props.hex}` : 'transparent' }}
    />
  );
}

/** Writes a size the way Word shows it (10.5, not 10.50). */
const sizeLabel = (size: number | null) =>
  size === null ? '' : size.toLocaleString(formatLocale());

function highlightColor(highlight: string | null): string | undefined {
  const hex = HIGHLIGHTS.find((h) => h.value === highlight)?.hex;
  return hex ? `#${hex}` : undefined;
}

function FontGroup(props: DocxRibbonProps) {
  const ro = () => !props.canEdit;
  const families = () =>
    props.fontFamily && !FONT_FAMILIES.includes(props.fontFamily)
      ? [props.fontFamily, ...FONT_FAMILIES]
      : FONT_FAMILIES;
  const sizes = () =>
    props.fontSize !== null && !FONT_SIZES.includes(props.fontSize)
      ? [...FONT_SIZES, props.fontSize].sort((a, b) => a - b)
      : FONT_SIZES;

  return (
    <RibbonGroup label={t('documentEditor.font')} icon={<TextAa />}>
      <RibbonStack>
        <RibbonRow>
          <RibbonPopover
            label={t('documentEditor.font')}
            field="w-32"
            text={props.fontFamily ?? ''}
            testId="docx-menu-font"
            disabled={ro()}
          >
            {(close) => (
              <div class="flex max-h-[60vh] flex-col overflow-y-auto">
                <For each={families()}>
                  {(family) => (
                    <PopoverRow
                      active={family === props.fontFamily}
                      onClick={() => {
                        close();
                        props.onFontFamily(family);
                      }}
                    >
                      <span style={{ 'font-family': `"${family}"` }}>
                        {family}
                      </span>
                    </PopoverRow>
                  )}
                </For>
              </div>
            )}
          </RibbonPopover>
          <RibbonPopover
            label={t('documentEditor.fontSize')}
            field="w-16"
            text={sizeLabel(props.fontSize)}
            testId="docx-menu-size"
            disabled={ro()}
          >
            {(close) => (
              <div class="flex max-h-[60vh] flex-col overflow-y-auto">
                <For each={sizes()}>
                  {(size) => (
                    <PopoverItem
                      label={sizeLabel(size)}
                      active={size === props.fontSize}
                      onClick={() => {
                        close();
                        props.onFontSize(size);
                      }}
                    />
                  )}
                </For>
              </div>
            )}
          </RibbonPopover>
        </RibbonRow>
        <RibbonRow>
          <For each={INLINE}>
            {(item) => (
              <RibbonButton
                aria-label={t(item.label)}
                tooltip={{ content: t(item.label), shortcut: item.shortcut }}
                aria-pressed={!!props.format[item.format]}
                disabled={ro()}
                onClick={() => props.onFormat(item.format)}
              >
                {item.icon()}
              </RibbonButton>
            )}
          </For>
          <RibbonPopover
            label={t('documentEditor.highlight')}
            icon={
              <ColorBarIcon
                icon={<Highlighter />}
                color={highlightColor(props.highlight)}
              />
            }
            testId="docx-menu-highlight"
            disabled={ro()}
          >
            {(close) => (
              <div class="flex max-h-[60vh] flex-col overflow-y-auto">
                <PopoverRow
                  active={props.highlight === null}
                  onClick={() => {
                    close();
                    props.onHighlight(null);
                  }}
                >
                  <Swatch hex={null} />
                  <span>{t('documentEditor.noHighlight')}</span>
                </PopoverRow>
                <For each={HIGHLIGHTS}>
                  {(h) => (
                    <PopoverRow
                      active={props.highlight === h.value}
                      onClick={() => {
                        close();
                        props.onHighlight(h.value);
                      }}
                    >
                      <Swatch hex={h.hex} />
                      <span>{t(h.name)}</span>
                    </PopoverRow>
                  )}
                </For>
              </div>
            )}
          </RibbonPopover>
          <RibbonPopover
            label={t('documentEditor.textColor')}
            icon={
              <ColorBarIcon
                icon={<TextAUnderline />}
                color={props.color ? `#${props.color}` : undefined}
              />
            }
            testId="docx-menu-color"
            disabled={ro()}
          >
            {(close) => (
              <div class="flex max-h-[60vh] flex-col overflow-y-auto">
                <PopoverRow
                  active={props.color === null}
                  onClick={() => {
                    close();
                    props.onColor(null);
                  }}
                >
                  <Swatch hex={null} />
                  <span>{t('documentEditor.automatic')}</span>
                </PopoverRow>
                <For each={TEXT_COLORS}>
                  {(c) => (
                    <PopoverRow
                      active={props.color === c.hex}
                      onClick={() => {
                        close();
                        props.onColor(c.hex);
                      }}
                    >
                      <Swatch hex={c.hex} />
                      <span>{t(c.name)}</span>
                    </PopoverRow>
                  )}
                </For>
              </div>
            )}
          </RibbonPopover>
          <RibbonButton
            aria-label={t('documentEditor.clearFormatting')}
            tooltip={t('documentEditor.clearFormatting')}
            disabled={ro()}
            onClick={() => props.onClearFormat()}
          >
            <TextTSlash />
          </RibbonButton>
        </RibbonRow>
      </RibbonStack>
    </RibbonGroup>
  );
}

function ParagraphGroup(props: DocxRibbonProps) {
  const ro = () => !props.canEdit;
  return (
    <RibbonGroup label={t('documentEditor.paragraph')} icon={<TextAlignLeft />}>
      <RibbonStack>
        <RibbonRow>
          <RibbonButton
            aria-label={t('documentEditor.bulletedList')}
            tooltip={t('documentEditor.bulletedList')}
            disabled={ro()}
            onClick={() => props.onList('bullet')}
          >
            <ListBullets />
          </RibbonButton>
          <RibbonButton
            aria-label={t('documentEditor.numberedList')}
            tooltip={t('documentEditor.numberedList')}
            disabled={ro()}
            onClick={() => props.onList('number')}
          >
            <ListNumbers />
          </RibbonButton>
          <RibbonButton
            aria-label={t('documentEditor.decreaseIndent')}
            tooltip={{
              content: t('documentEditor.decreaseIndent'),
              shortcut: 'Shift+Tab',
            }}
            disabled={ro()}
            onClick={() => props.onIndent(false)}
          >
            <TextOutdent />
          </RibbonButton>
          <RibbonButton
            aria-label={t('documentEditor.increaseIndent')}
            tooltip={t('documentEditor.increaseIndent')}
            disabled={ro()}
            onClick={() => props.onIndent(true)}
          >
            <TextIndent />
          </RibbonButton>
        </RibbonRow>
        <RibbonRow>
          <For each={ALIGNMENTS}>
            {(item) => (
              <RibbonButton
                aria-label={t(item.label)}
                tooltip={t(item.label)}
                disabled={ro()}
                onClick={() => props.onAlign(item.alignment)}
              >
                {item.icon()}
              </RibbonButton>
            )}
          </For>
          <RibbonPopover
            label={t('documentEditor.lineSpacing')}
            icon={<ArrowsDownUp />}
            testId="docx-menu-line-spacing"
            disabled={ro()}
          >
            {(close) => (
              <For each={LINE_SPACINGS}>
                {(m) => (
                  <PopoverItem
                    label={m.toLocaleString(formatLocale(), {
                      minimumFractionDigits: 1,
                    })}
                    active={
                      props.lineSpacing !== null &&
                      Math.abs(props.lineSpacing - m) < 0.01
                    }
                    onClick={() => {
                      close();
                      props.onLineSpacing(m);
                    }}
                  />
                )}
              </For>
            )}
          </RibbonPopover>
        </RibbonRow>
      </RibbonStack>
    </RibbonGroup>
  );
}

function StylesGroup(props: DocxRibbonProps) {
  const current = () =>
    props.paragraphStyles.find((style) => style.id === props.paragraphStyle)
      ?.name ??
    (props.paragraphStyle
      ? t('documentEditor.customStyle')
      : t('documentEditor.style'));
  return (
    <RibbonGroup label={t('documentEditor.styles')} icon={<TextAa />}>
      <RibbonPopover
        label={t('documentEditor.paragraphStyle')}
        field="w-36"
        text={current()}
        testId="docx-menu-style"
        disabled={!props.canEdit}
      >
        {(close) => (
          <div class="flex max-h-[60vh] flex-col overflow-y-auto">
            <For each={props.paragraphStyles}>
              {(style) => (
                <PopoverItem
                  label={style.name}
                  active={style.id === props.paragraphStyle}
                  onClick={() => {
                    close();
                    props.onParagraphStyle(style.id);
                  }}
                />
              )}
            </For>
          </div>
        )}
      </RibbonPopover>
    </RibbonGroup>
  );
}

function homeTab(props: DocxRibbonProps): RibbonTab {
  return {
    id: 'home',
    label: t('documentEditor.home'),
    content: () => (
      <>
        <FontGroup {...props} />
        <ParagraphGroup {...props} />
        <StylesGroup {...props} />
        <RibbonGroup
          label={t('documentEditor.editing')}
          icon={<MagnifyingGlass />}
        >
          <RibbonLargeButton
            label={t('officeTools.find')}
            aria-label={t('officeTools.findAndReplace')}
            tooltip={{
              content: t('officeTools.findAndReplace'),
              shortcut: 'Mod+F',
            }}
            icon={<MagnifyingGlass />}
            onClick={() => props.onFind()}
          />
        </RibbonGroup>
      </>
    ),
  };
}

function CommentButton(props: DocxRibbonProps) {
  return (
    <RibbonLargeButton
      label={t('documentEditor.newComment')}
      aria-label={t('documentEditor.commentOnSelection')}
      tooltip={{
        content: t('documentEditor.commentOnSelection'),
        shortcut: 'Mod+Alt+M',
      }}
      icon={<ChatCircleText />}
      disabled={!props.canComment}
      onClick={() => props.onComment()}
    />
  );
}

function insertTab(props: DocxRibbonProps): RibbonTab {
  const ro = () => !props.canEdit;
  return {
    id: 'insert',
    label: t('documentEditor.insert'),
    content: () => (
      <>
        <RibbonGroup label={t('documentEditor.tables')} icon={<Table />}>
          <RibbonLargeButton
            label={t('documentEditor.table')}
            aria-label={t('documentEditor.insertTable')}
            tooltip={t('documentEditor.insertTable')}
            icon={<Table />}
            disabled={ro()}
            onClick={() => props.onInsertTable()}
          />
        </RibbonGroup>
        <RibbonGroup
          label={t('documentEditor.notes')}
          icon={<AsteriskSimple />}
        >
          <RibbonStack>
            <RibbonTextButton
              aria-label={t('documentEditor.footnote')}
              tooltip={t('documentEditor.footnote')}
              disabled={ro() || !props.inBody}
              onClick={() => props.onInsertNote(false)}
            >
              <AsteriskSimple />
              {t('documentEditor.footnote')}
            </RibbonTextButton>
            <RibbonTextButton
              aria-label={t('documentEditor.endnote')}
              tooltip={t('documentEditor.endnote')}
              disabled={ro() || !props.inBody}
              onClick={() => props.onInsertNote(true)}
            >
              <Note />
              {t('documentEditor.endnote')}
            </RibbonTextButton>
          </RibbonStack>
        </RibbonGroup>
        <RibbonGroup
          label={t('documentEditor.comments')}
          icon={<ChatCircleText />}
        >
          <CommentButton {...props} />
        </RibbonGroup>
      </>
    ),
  };
}

function reviewTab(props: DocxRibbonProps): RibbonTab {
  const ro = () => !props.canEdit;
  return {
    id: 'review',
    label: t('documentEditor.review'),
    content: () => (
      <>
        <RibbonGroup
          label={t('documentEditor.comments')}
          icon={<ChatCircleText />}
        >
          <CommentButton {...props} />
        </RibbonGroup>
        <RibbonGroup label={t('documentEditor.tracking')} icon={<GitDiff />}>
          <RibbonLargeButton
            label={t('documentEditor.trackChanges')}
            aria-label={
              props.tracking
                ? t('documentEditor.stopTracking')
                : t('documentEditor.startTracking')
            }
            tooltip={
              props.tracking
                ? t('documentEditor.stopTracking')
                : t('documentEditor.startTracking')
            }
            aria-pressed={props.tracking}
            data-docx-track-changes
            icon={<GitDiff />}
            disabled={ro()}
            onClick={() => props.onToggleTracking()}
          />
          <RibbonStack>
            <RibbonTextButton
              aria-label={
                props.showMarkup
                  ? t('documentEditor.hideTracked')
                  : t('documentEditor.showTracked')
              }
              tooltip={
                props.showMarkup
                  ? t('documentEditor.hideTracked')
                  : t('documentEditor.showTracked')
              }
              aria-pressed={props.showMarkup}
              disabled={ro()}
              onClick={() => props.onToggleMarkup()}
            >
              <Show when={props.showMarkup} fallback={<EyeSlash />}>
                <Eye />
              </Show>
              {t('documentEditor.showMarkup')}
            </RibbonTextButton>
          </RibbonStack>
        </RibbonGroup>
        <RibbonGroup label={t('documentEditor.changes')} icon={<Check />}>
          <RibbonPopover
            label={t('documentEditor.acceptChanges')}
            text={t('documentEditor.accept')}
            icon={<Check />}
            large
            testId="docx-menu-accept"
            disabled={ro()}
          >
            {(close) => (
              <>
                <PopoverItem
                  label={t('documentEditor.acceptChange')}
                  disabled={!props.onRevision}
                  onClick={() => {
                    close();
                    props.onAccept(false);
                  }}
                />
                <PopoverItem
                  label={t('documentEditor.acceptAllChanges')}
                  onClick={() => {
                    close();
                    props.onAccept(true);
                  }}
                />
              </>
            )}
          </RibbonPopover>
          <RibbonPopover
            label={t('documentEditor.rejectChanges')}
            text={t('documentEditor.reject')}
            icon={<X />}
            large
            testId="docx-menu-reject"
            disabled={ro()}
          >
            {(close) => (
              <>
                <PopoverItem
                  label={t('documentEditor.rejectChange')}
                  disabled={!props.onRevision}
                  onClick={() => {
                    close();
                    props.onReject(false);
                  }}
                />
                <PopoverItem
                  label={t('documentEditor.rejectAllChanges')}
                  onClick={() => {
                    close();
                    props.onReject(true);
                  }}
                />
              </>
            )}
          </RibbonPopover>
        </RibbonGroup>
      </>
    ),
  };
}

function tableTab(props: DocxRibbonProps): RibbonTab {
  const op = (value: DocxTableOp) => () => props.onTable(value);
  return {
    id: 'table',
    label: t('documentEditor.table'),
    contextual: true,
    content: () => (
      <>
        <RibbonGroup
          label={t('documentEditor.rowsAndColumns')}
          icon={<RowsPlusBottom />}
        >
          <RibbonStack>
            <For each={TABLE_INSERT_OPS.slice(0, 2)}>
              {(item) => (
                <RibbonTextButton
                  aria-label={t(item.label)}
                  tooltip={t(item.label)}
                  disabled={!props.canEdit}
                  onClick={op(item.op)}
                >
                  {item.icon()}
                  {t(item.label)}
                </RibbonTextButton>
              )}
            </For>
          </RibbonStack>
          <RibbonStack>
            <For each={TABLE_INSERT_OPS.slice(2)}>
              {(item) => (
                <RibbonTextButton
                  aria-label={t(item.label)}
                  tooltip={t(item.label)}
                  disabled={!props.canEdit}
                  onClick={op(item.op)}
                >
                  {item.icon()}
                  {t(item.label)}
                </RibbonTextButton>
              )}
            </For>
          </RibbonStack>
        </RibbonGroup>
        <RibbonGroup label={t('documentEditor.delete')} icon={<Trash />}>
          <RibbonPopover
            label={t('documentEditor.deletePartsOfTable')}
            text={t('documentEditor.delete')}
            icon={<Trash />}
            large
            testId="docx-menu-table-delete"
            disabled={!props.canEdit}
          >
            {(close) => (
              <For each={TABLE_DELETE_OPS}>
                {(item) => (
                  <>
                    <Show when={item.op === 'deleteTable'}>
                      <PopoverSeparator />
                    </Show>
                    <PopoverItem
                      label={t(item.label)}
                      onClick={() => {
                        close();
                        props.onTable(item.op);
                      }}
                    />
                  </>
                )}
              </For>
            )}
          </RibbonPopover>
        </RibbonGroup>
      </>
    ),
  };
}

/** The Word editor's tabs, for the ribbon and the phone's command sheet. */
export function docxRibbonTabs(props: DocxRibbonProps): RibbonTab[] {
  const tabs = [homeTab(props), insertTab(props), reviewTab(props)];
  return props.inTable ? [...tabs, tableTab(props)] : tabs;
}

/** Formatting and document actions for the Word editor. */
export function DocxRibbon(props: DocxRibbonProps) {
  const tabsOnlyStorage = useRibbonTabsOnlyStorage(() => DOCX_TABS_ONLY_STORE);
  return (
    <OfficeRibbon
      tabs={docxRibbonTabs(props)}
      testIdPrefix="docx"
      tabsOnlyStorage={tabsOnlyStorage()}
      keepFocus
      refocus={() => props.onRefocus?.()}
      start={
        <>
          <RibbonButton
            aria-label={t('documentEditor.undo')}
            tooltip={{ content: t('documentEditor.undo'), shortcut: 'Mod+Z' }}
            disabled={!props.canEdit}
            onClick={() => props.onUndo()}
          >
            <ArrowCounterClockwise />
          </RibbonButton>
          <RibbonButton
            aria-label={t('documentEditor.redo')}
            tooltip={{
              content: t('documentEditor.redo'),
              shortcut: 'Mod+Shift+Z',
            }}
            disabled={!props.canEdit}
            onClick={() => props.onRedo()}
          >
            <ArrowClockwise />
          </RibbonButton>
          <div class="mx-1 h-4 w-px bg-edge-muted" />
        </>
      }
    />
  );
}
