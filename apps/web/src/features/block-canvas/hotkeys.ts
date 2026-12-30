import { type TranslationKey, t } from '@app/lib/i18n';
import { createHotkeyGroup, registerHotkey } from '@core/hotkey/hotkeys';
import { TOKENS } from '@core/hotkey/tokens';
import type { HotkeyRegistrationOptions } from '@core/hotkey/types';
import { fireAndForget } from '@core/util/fireAndForget';
import { nudgeCommand, selectAllCommand } from '@rox-one/graphics';
import { onCleanup } from 'solid-js';
import type { CanvasClipboard } from './clipboard';
import type { CanvasState } from './primitives/create-canvas-state';

export function registerCanvasNextHotkeys(
  scopeId: string,
  state: CanvasState,
  clipboard: CanvasClipboard,
  canEdit: () => boolean = () => true,
  onInsert?: () => void
) {
  const group = createHotkeyGroup(),
    editor = state.editor;
  const register = (
    hotkey: HotkeyRegistrationOptions['hotkey'],
    description: TranslationKey,
    action: () => void,
    token?: HotkeyRegistrationOptions['hotkeyToken'],
    proxiedHotkey = false
  ) => {
    group.add(
      registerHotkey({
        scopeId,
        hotkey,
        hotkeyToken: token,
        description: () => t(description),
        proxiedHotkey,
        keyDownHandler: () => {
          if (!canEdit() || state.text.draft() || state.embeds.active())
            return false;
          action();
          return true;
        },
      })
    );
  };
  register(
    'v',
    'canvasEditor.selectionTool',
    () => state.chooseTool('select'),
    TOKENS.canvas.selectTool
  );
  register(
    'r',
    'canvasEditor.rectangleTool',
    () => state.chooseTool('rectangle'),
    TOKENS.canvas.shapeTool
  );
  register('a', 'canvasEditor.arrowTool', () => state.chooseTool('arrow'));
  register('l', 'canvasEditor.lineTool', () => state.chooseTool('line'));
  register('e', 'canvasEditor.eraserTool', () => state.chooseTool('eraser'));
  register('t', 'canvasEditor.textTool', () => state.chooseTool('text'));
  if (onInsert) register('i', 'canvasEditor.insert', onInsert);
  register('enter', 'canvasEditor.editSelectedText', () => {
    const id = editor.getSession().selectedId;
    if (id) state.text.edit(id);
  });
  register('o', 'canvasEditor.ellipseTool', () => state.chooseTool('ellipse'));
  register(
    'p',
    'canvasEditor.pencilTool',
    () => state.chooseTool('pencil'),
    TOKENS.canvas.pencilTool
  );
  register(
    'h',
    'canvasEditor.handTool',
    () => state.chooseTool('pan'),
    TOKENS.canvas.handTool
  );
  register(
    'cmd+a',
    'canvasEditor.selectAll',
    () => {
      state.chooseTool('select');
      editor.execute(selectAllCommand, undefined);
    },
    TOKENS.canvas.selectAll
  );
  register('cmd+d', 'canvasEditor.duplicateSelection', state.duplicate);
  register(
    'cmd+c',
    'canvasEditor.copySelection',
    () => {
      fireAndForget(clipboard.copy(), 'canvas-clipboard');
    },
    TOKENS.canvas.copy,
    true
  );
  register(
    'cmd+x',
    'canvasEditor.cutSelection',
    () => {
      fireAndForget(clipboard.cut(), 'canvas-clipboard');
    },
    TOKENS.canvas.cut,
    true
  );
  register(
    'cmd+v',
    'canvasEditor.pasteShapes',
    () => {
      fireAndForget(clipboard.paste(), 'canvas-clipboard');
    },
    TOKENS.canvas.paste,
    true
  );
  register('cmd+z', 'canvasEditor.undo', editor.undo, TOKENS.canvas.undo);
  register(
    'shift+cmd+v',
    'canvasEditor.pasteInPlace',
    () => {
      fireAndForget(clipboard.paste(true), 'canvas-clipboard');
    },
    undefined,
    true
  );
  register(
    ['shift+cmd+z', 'cmd+y'],
    'canvasEditor.redo',
    editor.redo,
    TOKENS.canvas.redo
  );
  register(
    ['delete', 'backspace'],
    'canvasEditor.deleteSelection',
    editor.deleteSelection,
    TOKENS.canvas.delete
  );
  register(
    'cmd+g',
    'canvasEditor.groupSelection',
    state.group,
    TOKENS.canvas.group
  );
  register(
    'shift+cmd+g',
    'canvasEditor.ungroupSelection',
    state.ungroup,
    TOKENS.canvas.ungroup
  );
  register(
    ']',
    'canvasEditor.bringToFront',
    () => editor.reorderSelection('front'),
    TOKENS.canvas.bringToFront
  );
  register(
    '[',
    'canvasEditor.sendToBack',
    () => editor.reorderSelection('back'),
    TOKENS.canvas.sendToBack
  );
  register(
    'opt+]',
    'canvasEditor.bringForward',
    () => editor.reorderSelection('forward'),
    TOKENS.canvas.bringForward
  );
  register(
    'opt+[',
    'canvasEditor.sendBackward',
    () => editor.reorderSelection('backward'),
    TOKENS.canvas.sendBackward
  );
  for (const [key, x, y, nudge, nudgeFar] of [
    ['arrowleft', -1, 0, 'canvasEditor.nudgeLeft', 'canvasEditor.nudgeLeftFar'],
    [
      'arrowright',
      1,
      0,
      'canvasEditor.nudgeRight',
      'canvasEditor.nudgeRightFar',
    ],
    ['arrowup', 0, -1, 'canvasEditor.nudgeUp', 'canvasEditor.nudgeUpFar'],
    ['arrowdown', 0, 1, 'canvasEditor.nudgeDown', 'canvasEditor.nudgeDownFar'],
  ] as const) {
    register(key, nudge, () =>
      editor.execute(nudgeCommand, {
        x: x * (editor.getSnapUnit() ?? 1),
        y: y * (editor.getSnapUnit() ?? 1),
      })
    );
    register(`shift+${key}`, nudgeFar, () =>
      editor.execute(nudgeCommand, {
        x: x * 10 * (editor.getSnapUnit() ?? 1),
        y: y * 10 * (editor.getSnapUnit() ?? 1),
      })
    );
  }
  register(
    'escape',
    'canvasEditor.clearSelectionOrCancel',
    () => {
      state.chooseTool('select');
      editor.select();
    },
    TOKENS.canvas.cancel
  );
  // Surface also handles Escape and space-pan to release pointer capture.
  onCleanup(() => group.dispose());
}

export function registerCanvasZoomHotkeys(
  scopeId: string,
  state: CanvasState,
  zoom: (factor: number) => void,
  fit: () => void
) {
  const group = createHotkeyGroup();
  for (const [hotkey, description, factor, token] of [
    ['cmd+=', 'canvasEditor.zoomInTitle', 1.2, TOKENS.canvas.zoomIn],
    ['cmd+-', 'canvasEditor.zoomOutTitle', 1 / 1.2, TOKENS.canvas.zoomOut],
  ] as const) {
    group.add(
      registerHotkey({
        scopeId,
        hotkey,
        description: () => t(description),
        hotkeyToken: token,
        keyDownHandler: () => {
          if (state.text.draft() || state.embeds.active()) return false;
          zoom(factor);
          return true;
        },
      })
    );
  }
  group.add(
    registerHotkey({
      scopeId,
      hotkey: '.',
      description: () => t('canvasEditor.zoomToFit'),
      hotkeyToken: TOKENS.canvas.zoomFit,
      keyDownHandler: () => {
        if (state.text.draft() || state.embeds.active()) return false;
        fit();
        return true;
      },
    })
  );
  onCleanup(() => group.dispose());
}
