/**
 * The spreadsheet's ribbon: Excel's Home, Insert, Data, Review and View tabs
 * on the shared office ribbon (`@core/component/OfficeRibbon`). Each command
 * matches the prior toolbar; only the layout is the ribbon's.
 */

import { t } from '@app/lib/i18n';
import {
  PopoverItem,
  PopoverLabel,
  RibbonButton,
  RibbonGroup,
  RibbonLargeButton,
  RibbonPopover,
  RibbonStack,
  RibbonTextButton,
} from '@core/component/OfficeRibbon/controls';
import {
  OfficeCommandSheet,
  OfficePhoneBar,
  OfficePhoneButton,
} from '@core/component/OfficeRibbon/phone';
import {
  OfficeRibbon,
  type RibbonTab,
} from '@core/component/OfficeRibbon/ribbon';
import { useRibbonTabsOnlyStorage } from '@core/component/OfficeRibbon/tabs-only';
import ArrowClockwise from '@icon/system/regular/arrow-clockwise.svg';
import ArrowCounterClockwise from '@icon/system/regular/arrow-counter-clockwise.svg';
import CaretCircleDown from '@icon/system/regular/caret-circle-down.svg';
import ChartBar from '@icon/system/regular/chart-bar.svg';
import CommentIcon from '@icon/system/regular/chat-circle.svg';
import CheckSquare from '@icon/system/regular/check-square.svg';
import Crosshair from '@icon/system/regular/crosshair.svg';
import DotsThree from '@icon/system/regular/dots-three.svg';
import FunctionIcon from '@icon/system/regular/function.svg';
import GridFour from '@icon/system/regular/grid-four.svg';
import ImageIcon from '@icon/system/regular/image.svg';
import MagnifyingGlassPlus from '@icon/system/regular/magnifying-glass-plus.svg';
import Plus from '@icon/system/regular/plus.svg';
import Selection from '@icon/system/regular/selection.svg';
import Sigma from '@icon/system/regular/sigma.svg';
import SortAscending from '@icon/system/regular/sort-ascending.svg';
import SortDescending from '@icon/system/regular/sort-descending.svg';
import Table from '@icon/system/regular/table.svg';
import TextAa from '@icon/system/regular/text-aa.svg';
import TextAlignLeft from '@icon/system/regular/text-align-left.svg';
import { createSignal, For, mergeProps, Show } from 'solid-js';
import { CHART_TYPES, type ChartTypeId } from '../core/chart-builder';
import { chartTypeLabel } from '../core/spreadsheet-labels';
import {
  SPREADSHEET_FUNCTIONS,
  SPREADSHEET_ZOOM_LEVELS,
  type SpreadsheetCommand,
  type SpreadsheetToolbarProps,
} from '../core/toolbar-types';
import { homeTab } from './SpreadsheetRibbonHomeTab';
import { SPREADSHEET_TABS_ONLY_STORE } from './SpreadsheetSkeleton';

/**
 * The editor holds some commands (a dialog, a table, checkboxes) until a
 * closing menu gives focus back. A plain button closes no menu, so it gives
 * focus back itself, which runs them.
 */
function runDeferred(
  props: SpreadsheetToolbarProps,
  command: SpreadsheetCommand
) {
  props.onCommand(command);
  props.onRestoreFocus?.();
}

function CommentsGroup(props: SpreadsheetToolbarProps) {
  return (
    <Show when={props.onComment}>
      <RibbonGroup
        label={t('spreadsheetEditor.comments')}
        icon={<CommentIcon />}
      >
        <RibbonLargeButton
          label={t('spreadsheetEditor.newComment')}
          aria-label={t('spreadsheetEditor.comment')}
          tooltip={t('spreadsheetEditor.commentTip')}
          icon={<CommentIcon />}
          disabled={!props.canComment}
          onClick={() => props.onComment?.()}
        />
      </RibbonGroup>
    </Show>
  );
}

function insertTab(props: SpreadsheetToolbarProps): RibbonTab {
  const charts = (more: boolean) =>
    CHART_TYPES.filter(
      (type) => 'more' in type === more && !('catalog' in type)
    );
  const canInsert = () => !props.readonly && !!props.onInsertChart;
  return {
    id: 'insert',
    label: t('spreadsheetEditor.insert'),
    content: () => (
      <>
        <RibbonGroup label={t('spreadsheetEditor.tables')} icon={<Table />}>
          <RibbonLargeButton
            label={
              props.inTable
                ? t('spreadsheetEditor.tableOptions')
                : t('spreadsheetEditor.table')
            }
            aria-label={
              props.inTable
                ? t('spreadsheetEditor.tableOptions')
                : t('spreadsheetEditor.convertToTable')
            }
            icon={<Table />}
            disabled={props.readonly}
            onClick={() => runDeferred(props, 'table')}
          />
        </RibbonGroup>
        <RibbonGroup label={t('spreadsheetEditor.charts')} icon={<ChartBar />}>
          <RibbonPopover
            label={t('spreadsheetEditor.insertChart')}
            text={t('spreadsheetEditor.chart')}
            icon={<ChartBar />}
            large
            disabled={!canInsert()}
          >
            {(close) => (
              <>
                <PopoverLabel>
                  {t('spreadsheetEditor.chartOfSelection')}
                </PopoverLabel>
                <For each={charts(false)}>
                  {(type) => (
                    <PopoverItem
                      label={chartTypeLabel(type.id)}
                      onClick={() => {
                        close();
                        props.onInsertChart?.(type.id);
                      }}
                    />
                  )}
                </For>
              </>
            )}
          </RibbonPopover>
          <RibbonPopover
            label={t('spreadsheetEditor.moreCharts')}
            text={t('spreadsheetEditor.moreCharts')}
            icon={<ChartBar />}
            large
            disabled={!canInsert()}
          >
            {(close) => (
              <div class="flex max-h-[60vh] flex-col overflow-y-auto">
                <For each={charts(true)}>
                  {(type) => (
                    <PopoverItem
                      label={chartTypeLabel(type.id)}
                      onClick={() => {
                        close();
                        props.onInsertChart?.(type.id);
                      }}
                    />
                  )}
                </For>
              </div>
            )}
          </RibbonPopover>
        </RibbonGroup>
        <RibbonGroup
          label={t('spreadsheetEditor.illustrations')}
          icon={<ImageIcon />}
        >
          <RibbonLargeButton
            label={t('spreadsheetEditor.image')}
            aria-label={t('spreadsheetEditor.imageMenu')}
            icon={<ImageIcon />}
            disabled={props.readonly || !props.onInsertImage}
            onClick={() => props.onInsertImage?.()}
          />
          <Show when={props.onSelectDrawings}>
            {(select) => (
              <RibbonLargeButton
                label={t('spreadsheetEditor.selectDrawings')}
                tooltip={t('spreadsheetEditor.selectDrawingsTip')}
                icon={<Selection />}
                disabled={props.readonly}
                onClick={() => select()()}
              />
            )}
          </Show>
        </RibbonGroup>
        <RibbonGroup
          label={t('spreadsheetEditor.controls')}
          icon={<CheckSquare />}
        >
          <RibbonStack>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.checkbox')}
              disabled={props.readonly}
              onClick={() => runDeferred(props, 'insert-checkbox')}
            >
              <CheckSquare />
              {t('spreadsheetEditor.checkbox')}
            </RibbonTextButton>
          </RibbonStack>
        </RibbonGroup>
        <CommentsGroup {...props} />
      </>
    ),
  };
}

function dataTab(props: SpreadsheetToolbarProps): RibbonTab {
  return {
    id: 'data',
    label: t('spreadsheetEditor.data'),
    content: () => (
      <>
        <RibbonGroup
          label={t('spreadsheetEditor.sort')}
          icon={<SortAscending />}
        >
          <RibbonStack>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.sortRangeAscending')}
              disabled={props.readonly}
              onClick={() => props.onCommand('sort-asc')}
            >
              <SortAscending />
              {t('spreadsheetEditor.sortAscending')}
            </RibbonTextButton>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.sortRangeDescending')}
              disabled={props.readonly}
              onClick={() => props.onCommand('sort-desc')}
            >
              <SortDescending />
              {t('spreadsheetEditor.sortDescending')}
            </RibbonTextButton>
          </RibbonStack>
        </RibbonGroup>
        <RibbonGroup
          label={t('spreadsheetEditor.dataTools')}
          icon={<FunctionIcon />}
        >
          <RibbonStack>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.trimWhitespace')}
              disabled={props.readonly}
              onClick={() => props.onCommand('trim-whitespace')}
            >
              <TextAlignLeft />
              {t('spreadsheetEditor.trimWhitespaceButton')}
            </RibbonTextButton>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.dropdownMenu')}
              disabled={props.readonly}
              onClick={() => runDeferred(props, 'dropdown')}
            >
              <CaretCircleDown />
              {t('spreadsheetEditor.dropdown')}
            </RibbonTextButton>
          </RibbonStack>
        </RibbonGroup>
        <RibbonGroup
          label={t('spreadsheetEditor.forecast')}
          icon={<Crosshair />}
        >
          <RibbonLargeButton
            label={t('spreadsheetEditor.goalSeek')}
            aria-label={t('spreadsheetEditor.goalSeekMenu')}
            icon={<Crosshair />}
            disabled={props.readonly}
            onClick={() => props.onCommand('goal-seek')}
          />
        </RibbonGroup>
      </>
    ),
  };
}

function reviewTab(props: SpreadsheetToolbarProps): RibbonTab {
  return {
    id: 'review',
    label: t('spreadsheetEditor.review'),
    content: () => <CommentsGroup {...props} />,
  };
}

function viewTab(props: SpreadsheetToolbarProps): RibbonTab {
  return {
    id: 'view',
    label: t('spreadsheetEditor.view'),
    content: () => (
      <>
        <RibbonGroup
          label={t('spreadsheetEditor.zoom')}
          icon={<MagnifyingGlassPlus />}
        >
          <RibbonPopover
            label={t('spreadsheetEditor.zoom')}
            text={`${props.zoom}%`}
            icon={<MagnifyingGlassPlus />}
            large
          >
            {(close) => (
              <For each={SPREADSHEET_ZOOM_LEVELS}>
                {(zoom) => (
                  <PopoverItem
                    label={`${zoom}%`}
                    active={props.zoom === zoom}
                    onClick={() => {
                      close();
                      props.onZoom(zoom);
                    }}
                  />
                )}
              </For>
            )}
          </RibbonPopover>
        </RibbonGroup>
        <RibbonGroup label={t('spreadsheetEditor.show')} icon={<GridFour />}>
          <RibbonStack>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.gridlines')}
              aria-pressed={props.showGridlines}
              disabled={props.readonly}
              onClick={() => props.onCommand('toggle-gridlines')}
            >
              <GridFour />
              {t('spreadsheetEditor.gridlines')}
            </RibbonTextButton>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.formulaBar')}
              aria-pressed={props.showFormulaBar}
              onClick={() => props.onCommand('toggle-formula-bar')}
            >
              <FunctionIcon />
              {t('spreadsheetEditor.formulaBarButton')}
            </RibbonTextButton>
            <RibbonTextButton
              aria-label={t('spreadsheetEditor.formulas')}
              aria-pressed={props.showFormulas}
              onClick={() => props.onCommand('toggle-formulas')}
            >
              <Sigma />
              {t('spreadsheetEditor.formulas')}
            </RibbonTextButton>
          </RibbonStack>
        </RibbonGroup>
      </>
    ),
  };
}

/** The spreadsheet's tabs, for the ribbon and the phone's command sheet. */
export function spreadsheetRibbonTabs(
  props: SpreadsheetToolbarProps
): RibbonTab[] {
  return [
    homeTab(props),
    insertTab(props),
    dataTab(props),
    ...(props.onComment ? [reviewTab(props)] : []),
    viewTab(props),
  ];
}

/** Commands that open something to type or answer in: a dialog, the find
 * bar, the cell editor with a function. */
const SHEET_CLOSING_COMMANDS = new Set<SpreadsheetCommand>([
  'table',
  'dropdown',
  'goal-seek',
  'find',
  'custom-date-format',
  ...SPREADSHEET_FUNCTIONS.map((item) => item.command),
]);

export function SpreadsheetRibbon(props: SpreadsheetToolbarProps) {
  const tabsOnlyStorage = useRibbonTabsOnlyStorage(
    () => SPREADSHEET_TABS_ONLY_STORE
  );
  // The ribbon keeps focus where it was, so a command that ends a cell edit
  // would leave the keyboard nowhere: give it back to the grid, except after
  // a command that opens something to type in.
  const ribbonProps = mergeProps(props, {
    onCommand: (command: SpreadsheetCommand) => {
      props.onCommand(command);
      if (!SHEET_CLOSING_COMMANDS.has(command)) props.onRestoreFocus?.();
    },
  });
  return (
    <OfficeRibbon
      tabs={spreadsheetRibbonTabs(ribbonProps)}
      testIdPrefix="sheet"
      tabsOnlyStorage={tabsOnlyStorage()}
      keepFocus
      refocus={() => props.onRestoreFocus?.()}
      start={
        <>
          <RibbonButton
            aria-label={t('spreadsheetEditor.undo')}
            tooltip={t('spreadsheetEditor.undoTip')}
            disabled={props.readonly || !props.canUndo}
            onClick={() => ribbonProps.onCommand('undo')}
          >
            <ArrowCounterClockwise />
          </RibbonButton>
          <RibbonButton
            aria-label={t('spreadsheetEditor.redo')}
            tooltip={t('spreadsheetEditor.redoTip')}
            disabled={props.readonly || !props.canRedo}
            onClick={() => ribbonProps.onCommand('redo')}
          >
            <ArrowClockwise />
          </RibbonButton>
          <div class="mx-1 h-4 w-px bg-edge-muted" />
        </>
      }
      end={
        <div class="flex items-center gap-1">
          <Show when={props.readonly}>
            <span class="px-2 text-ink-muted text-xs">
              {t('spreadsheetEditor.viewOnly')}
            </span>
          </Show>
        </div>
      }
    />
  );
}

/**
 * The spreadsheet's commands on a phone: Undo and Redo, and buttons that open
 * the ribbon's tabs as a sheet of tiles (`OfficeCommandSheet`). Shown under
 * the sheet tabs in place of the ribbon.
 */
export function SpreadsheetPhoneBar(props: SpreadsheetToolbarProps) {
  const [tab, setTab] = createSignal('home');
  const [open, setOpen] = createSignal(false);
  const show = (id: string) => {
    setTab(id);
    setOpen(true);
  };
  const sheetProps = mergeProps(props, {
    onCommand: (command: SpreadsheetCommand) => {
      // Otherwise the first tap in what the command opened only dismisses
      // the sheet, and takes a dialog down with it.
      if (SHEET_CLOSING_COMMANDS.has(command)) setOpen(false);
      props.onCommand(command);
      // The sheet's menus have no ribbon to give focus back as they close,
      // which runs the commands the editor holds until then.
      props.onRestoreFocus?.();
    },
    // These open a file picker, comment composer, or select on the sheet behind: close first.
    get onComment() {
      const comment = props.onComment;
      return (
        comment &&
        (() => {
          setOpen(false);
          comment();
        })
      );
    },
    get onInsertChart() {
      const insert = props.onInsertChart;
      return (
        insert &&
        ((type: ChartTypeId) => {
          setOpen(false);
          insert(type);
        })
      );
    },
    get onInsertImage() {
      const insert = props.onInsertImage;
      return (
        insert &&
        (() => {
          setOpen(false);
          insert();
        })
      );
    },
    get onSelectDrawings() {
      const select = props.onSelectDrawings;
      return (
        select &&
        (() => {
          setOpen(false);
          select();
        })
      );
    },
  });
  return (
    <>
      <OfficePhoneBar keepFocus testId="sheet-phone-toolbar">
        <OfficePhoneButton
          label={t('spreadsheetEditor.undo')}
          icon={<ArrowCounterClockwise class="size-6 shrink-0" />}
          disabled={props.readonly || !props.canUndo}
          onClick={() => sheetProps.onCommand('undo')}
        />
        <OfficePhoneButton
          label={t('spreadsheetEditor.redo')}
          icon={<ArrowClockwise class="size-6 shrink-0" />}
          disabled={props.readonly || !props.canRedo}
          onClick={() => sheetProps.onCommand('redo')}
        />
        <OfficePhoneButton
          label={t('spreadsheetEditor.format')}
          icon={<TextAa class="size-6 shrink-0" />}
          data-testid="sheet-phone-format"
          aria-haspopup="dialog"
          onClick={() => show('home')}
        />
        <OfficePhoneButton
          label={t('spreadsheetEditor.insert')}
          icon={<Plus class="size-6 shrink-0" />}
          data-testid="sheet-phone-insert"
          aria-haspopup="dialog"
          onClick={() => show('insert')}
        />
        <Show when={props.onComment}>
          <OfficePhoneButton
            label={t('spreadsheetEditor.comment')}
            icon={<CommentIcon class="size-6 shrink-0" />}
            disabled={!props.canComment}
            onClick={() => props.onComment?.()}
          />
        </Show>
        <OfficePhoneButton
          label={t('spreadsheetEditor.moreCommands')}
          icon={<DotsThree class="size-6 shrink-0" />}
          data-testid="sheet-phone-more"
          aria-haspopup="dialog"
          onClick={() => show(tab())}
        />
      </OfficePhoneBar>
      <Show when={open()}>
        <OfficeCommandSheet
          tabs={spreadsheetRibbonTabs(sheetProps)}
          activeTab={tab()}
          onTabChange={setTab}
          keepFocus
          testId="sheet-phone-ribbon"
          onClose={() => setOpen(false)}
        />
      </Show>
    </>
  );
}
