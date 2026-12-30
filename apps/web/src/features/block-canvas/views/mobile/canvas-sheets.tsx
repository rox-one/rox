import { type TranslationKey, t } from '@app/lib/i18n';
import { MobileDrawer } from '@components/app/mobile/MobileDrawer';
import { fireAndForget } from '@core/util/fireAndForget';
import ArrowDown from '@icon/system/regular/arrow-down.svg';
import ArrowLineDown from '@icon/system/regular/arrow-line-down.svg';
import ArrowLineUp from '@icon/system/regular/arrow-line-up.svg';
import ArrowUp from '@icon/system/regular/arrow-up.svg';
import Check from '@icon/system/regular/check.svg';
import Clipboard from '@icon/system/regular/clipboard.svg';
import ClipboardText from '@icon/system/regular/clipboard-text.svg';
import Code from '@icon/system/regular/code.svg';
import Copy from '@icon/system/regular/copy.svg';
import DownloadSimple from '@icon/system/regular/download-simple.svg';
import Image from '@icon/system/regular/image.svg';
import Link from '@icon/system/regular/link.svg';
import Scissors from '@icon/system/regular/scissors.svg';
import Selection from '@icon/system/regular/selection.svg';
import SelectionAll from '@icon/system/regular/selection-all.svg';
import SelectionPlus from '@icon/system/regular/selection-plus.svg';
import SelectionSlash from '@icon/system/regular/selection-slash.svg';
import Trash from '@icon/system/regular/trash-simple.svg';
import UploadSimple from '@icon/system/regular/upload-simple.svg';
import { copyFromMenu } from '@ui/utils/announce-copied';
import {
  type Component,
  type ComponentProps,
  For,
  type JSX,
  type ParentProps,
  Show,
  splitProps,
} from 'solid-js';
import { Dynamic } from 'solid-js/web';
import type { CanvasSnapMode } from '../../core/snapping';

/** A bottom sheet of rows, titled for screen readers only. */
function CanvasSheet(
  props: ParentProps<{
    title: string;
    open: boolean;
    onClose: () => void;
    /** Stays open through the lift of the long press that opened it. */
    openedByLongPress?: boolean;
  }>
) {
  return (
    <MobileDrawer
      open={props.open}
      closeOnOutsidePointerStrategy={
        props.openedByLongPress ? 'pointerdown' : undefined
      }
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <MobileDrawer.Portal>
        <MobileDrawer.Overlay />
        <MobileDrawer.Content aria-label={props.title}>
          <MobileDrawer.Handle />
          <MobileDrawer.ScrollBody>
            <div class="flex flex-col gap-3">{props.children}</div>
          </MobileDrawer.ScrollBody>
        </MobileDrawer.Content>
      </MobileDrawer.Portal>
    </MobileDrawer>
  );
}

function SheetRow(
  props: Omit<ComponentProps<'button'>, 'children'> & {
    icon?: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
    label: string;
    /** Draws a check at the end: the row is the chosen one, or switched on. */
    checked?: boolean;
  }
) {
  const [local, rest] = splitProps(props, ['icon', 'label', 'checked']);
  return (
    <MobileDrawer.Item
      {...rest}
      role={local.checked === undefined ? undefined : 'menuitemcheckbox'}
      aria-checked={local.checked}
    >
      <Show when={local.icon}>
        {(icon) => <Dynamic component={icon()} class="size-5 shrink-0" />}
      </Show>
      <span class="min-w-0 flex-1 truncate">{local.label}</span>
      <Show when={local.checked}>
        <Check class="size-5 shrink-0" />
      </Show>
    </MobileDrawer.Item>
  );
}

const ZOOM_PRESETS = [50, 100, 200];

const SNAP_MODES: { mode: CanvasSnapMode; label: TranslationKey }[] = [
  { mode: 'none', label: 'canvasEditor.noGridSnapping' },
  { mode: 'pixel', label: 'canvasEditor.snapToPx' },
  { mode: 'auto', label: 'canvasEditor.autoSnapping' },
];

/**
 * Zoom, and on an editable canvas the grid and snapping, as a sheet: what the
 * desktop inspector's zoom menu offers.
 */
export function MobileCanvasViewSheet(props: {
  open: boolean;
  onClose: () => void;
  scale: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
  hasSelection: boolean;
  onFitSelection: () => void;
  /** Absent on a canvas that cannot be edited: it has no grid to snap to. */
  editing?: {
    grid: boolean;
    onGrid: (visible: boolean) => void;
    snapToObjects: boolean;
    onSnapToObjects: (enabled: boolean) => void;
    snapMode: CanvasSnapMode;
    onSnapMode: (mode: CanvasSnapMode) => void;
    /** A drawing tool stays chosen after it has drawn. */
    toolLocked: boolean;
    onToolLocked: (locked: boolean) => void;
    /**
     * Only the pen draws, and fingers move the canvas. Absent until a pen has
     * pressed the canvas: without one there is nothing to choose.
     */
    penOnly?: boolean;
    onPenOnly: (only: boolean) => void;
  };
}) {
  const percent = () => Math.round(props.scale * 100);
  /** Zooming and fitting are done once chosen; toggles stay to be compared. */
  const closeAfter = (action: () => void) => () => {
    action();
    props.onClose();
  };
  return (
    <CanvasSheet
      title={t('canvasEditor.view')}
      open={props.open}
      onClose={props.onClose}
    >
      <MobileDrawer.Section>
        <SheetRow
          label={t('canvasEditor.zoomToFit')}
          onClick={closeAfter(props.onFit)}
        />
        <SheetRow
          label={t('canvasEditor.zoomToSelection')}
          disabled={!props.hasSelection}
          onClick={closeAfter(props.onFitSelection)}
        />
        <For each={ZOOM_PRESETS}>
          {(preset) => (
            <SheetRow
              label={t('canvasEditor.zoomToPercent', { percent: preset })}
              checked={percent() === preset}
              onClick={closeAfter(() =>
                props.onZoom(preset / 100 / props.scale)
              )}
            />
          )}
        </For>
      </MobileDrawer.Section>
      <Show when={props.editing}>
        {(editing) => (
          <>
            <MobileDrawer.Section>
              <SheetRow
                label={t('canvasEditor.dotGrid')}
                checked={editing().grid}
                onClick={() => editing().onGrid(!editing().grid)}
              />
              <SheetRow
                label={t('canvasEditor.snapToObjects')}
                checked={editing().snapToObjects}
                onClick={() =>
                  editing().onSnapToObjects(!editing().snapToObjects)
                }
              />
            </MobileDrawer.Section>
            <MobileDrawer.Section>
              <For each={SNAP_MODES}>
                {(option) => (
                  <SheetRow
                    label={t(option.label)}
                    checked={editing().snapMode === option.mode}
                    onClick={() => editing().onSnapMode(option.mode)}
                  />
                )}
              </For>
            </MobileDrawer.Section>
            <MobileDrawer.Section>
              <SheetRow
                label={t('canvasEditor.keepTool')}
                checked={editing().toolLocked}
                onClick={() => editing().onToolLocked(!editing().toolLocked)}
              />
              <Show when={editing().penOnly !== undefined}>
                <SheetRow
                  label={t('canvasEditor.drawWithPenOnly')}
                  checked={!!editing().penOnly}
                  onClick={() => editing().onPenOnly(!editing().penOnly)}
                />
              </Show>
            </MobileDrawer.Section>
          </>
        )}
      </Show>
    </CanvasSheet>
  );
}

/**
 * Clipboard, grouping, layer order and select all: every action the desktop
 * context menu has, for the selection bar's More and for a long press.
 */
export function MobileCanvasActionsSheet(props: {
  open: boolean;
  onClose: () => void;
  openedByLongPress: boolean;
  hasSelection: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  onCut: () => void;
  /** Resolves to whether the selection reached the clipboard. */
  onCopy: () => Promise<boolean>;
  onPaste: () => void;
  onPasteInPlace: () => void;
  onDuplicate: () => void;
  onSelectAll: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  /**
   * Present when a long press landed on an item inside the selected group:
   * selects that item alone, as Cmd/Ctrl-click does with a mouse.
   */
  onSelectInside?: () => void;
  onReorder: (operation: 'front' | 'forward' | 'backward' | 'back') => void;
  onDelete: () => void;
  /** Present with exactly one image selected. */
  image?: {
    disabled: boolean;
    onCopy: () => Promise<boolean>;
    onSave: () => void;
  };
}) {
  const run = (action: () => void) => () => {
    props.onClose();
    action();
  };
  // A copy closes the sheet like any other row: no check, no toast.
  const copy = (action: () => Promise<boolean>) => () => {
    fireAndForget(copyFromMenu(action), 'canvas-sheet');
    props.onClose();
  };
  return (
    <CanvasSheet
      title={t('canvasEditor.canvasActions')}
      open={props.open}
      onClose={props.onClose}
      openedByLongPress={props.openedByLongPress}
    >
      <MobileDrawer.Section>
        <SheetRow
          icon={Scissors}
          label={t('canvasEditor.cut')}
          disabled={!props.hasSelection}
          onClick={run(props.onCut)}
        />
        <SheetRow
          icon={Copy}
          label={t('canvasEditor.copy')}
          disabled={!props.hasSelection}
          onClick={copy(props.onCopy)}
        />
        <SheetRow
          icon={Clipboard}
          label={t('canvasEditor.paste')}
          onClick={run(props.onPaste)}
        />
        <SheetRow
          icon={ClipboardText}
          label={t('canvasEditor.pasteInPlace')}
          onClick={run(props.onPasteInPlace)}
        />
        <SheetRow
          icon={Copy}
          label={t('canvasEditor.duplicate')}
          disabled={!props.hasSelection}
          onClick={run(props.onDuplicate)}
        />
        <SheetRow
          icon={SelectionAll}
          label={t('canvasEditor.selectAll')}
          onClick={run(props.onSelectAll)}
        />
      </MobileDrawer.Section>
      <Show when={props.image}>
        {(image) => (
          <MobileDrawer.Section>
            <SheetRow
              icon={Copy}
              label={t('canvasEditor.copyImage')}
              disabled={image().disabled}
              onClick={copy(() => image().onCopy())}
            />
            <SheetRow
              icon={DownloadSimple}
              label={t('canvasEditor.saveImage')}
              disabled={image().disabled}
              onClick={run(() => image().onSave())}
            />
          </MobileDrawer.Section>
        )}
      </Show>
      <MobileDrawer.Section>
        <SheetRow
          icon={SelectionPlus}
          label={t('canvasEditor.groupAction')}
          disabled={!props.canGroup}
          onClick={run(props.onGroup)}
        />
        <SheetRow
          icon={SelectionSlash}
          label={t('canvasEditor.ungroup')}
          disabled={!props.canUngroup}
          onClick={run(props.onUngroup)}
        />
        <Show when={props.onSelectInside}>
          {(onSelectInside) => (
            <SheetRow
              icon={Selection}
              label={t('canvasEditor.selectInsideGroup')}
              onClick={run(onSelectInside())}
            />
          )}
        </Show>
      </MobileDrawer.Section>
      <MobileDrawer.Section>
        <SheetRow
          icon={ArrowLineUp}
          label={t('canvasEditor.bringToFront')}
          disabled={!props.hasSelection}
          onClick={run(() => props.onReorder('front'))}
        />
        <SheetRow
          icon={ArrowUp}
          label={t('canvasEditor.bringForward')}
          disabled={!props.hasSelection}
          onClick={run(() => props.onReorder('forward'))}
        />
        <SheetRow
          icon={ArrowDown}
          label={t('canvasEditor.sendBackward')}
          disabled={!props.hasSelection}
          onClick={run(() => props.onReorder('backward'))}
        />
        <SheetRow
          icon={ArrowLineDown}
          label={t('canvasEditor.sendToBack')}
          disabled={!props.hasSelection}
          onClick={run(() => props.onReorder('back'))}
        />
      </MobileDrawer.Section>
      <MobileDrawer.Section>
        <SheetRow
          icon={Trash}
          label={t('canvasEditor.delete')}
          class="text-failure-ink"
          disabled={!props.hasSelection}
          onClick={run(props.onDelete)}
        />
      </MobileDrawer.Section>
    </CanvasSheet>
  );
}

/**
 * What the Attach button offers, as a sheet: the choices of the desktop Attach
 * menu, in its order.
 */
export function MobileCanvasInsertSheet(props: {
  open: boolean;
  onClose: () => void;
  onMedia: () => void;
  onUpload: () => void;
  onReference: () => void;
  onArtifact: () => void;
}) {
  return (
    <CanvasSheet
      title={t('canvasEditor.attach')}
      open={props.open}
      onClose={props.onClose}
    >
      <div>
        <SheetRow
          icon={Image}
          label={t('canvasEditor.media')}
          onClick={props.onMedia}
        />
        <SheetRow
          icon={UploadSimple}
          label={t('canvasEditor.uploadMedia')}
          onClick={props.onUpload}
        />
        <SheetRow
          icon={Link}
          label={t('canvasEditor.reference')}
          onClick={props.onReference}
        />
        <SheetRow
          icon={Code}
          label={t('canvasEditor.artifact')}
          onClick={props.onArtifact}
        />
      </div>
    </CanvasSheet>
  );
}
