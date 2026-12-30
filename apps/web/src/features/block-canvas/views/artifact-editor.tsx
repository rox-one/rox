import { type TranslationKey, t } from '@app/lib/i18n';
import { beginInteraction } from '@app/observability/flow';
import { registerHotkey, useHotkeyDOMScope } from '@core/hotkey/hotkeys';
import type { HotkeyRegistrationOptions } from '@core/hotkey/types';
import { fireAndForget } from '@core/util/fireAndForget';
import Undo from '@icon/system/regular/arrow-u-up-left.svg';
import Redo from '@icon/system/regular/arrow-u-up-right.svg';
import {
  type ArtifactContent,
  type GraphicsEditor,
  setArtifactCommand,
} from '@rox-one/graphics';
import { Button } from '@ui';
import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js';
import { ElementProperties } from '../components/element-properties';
import { useArtifactLibrary } from '../context/artifact-library';
import { staticImageReference } from '../core/artifact-document';
import {
  type PickedElement,
  sourceEditMessage,
} from '../core/artifact-source-edit';
import { sourceColors, stylesheetFontFamilies } from '../core/element-style';
import {
  createArtifactEditing,
  type ElementTarget,
} from '../primitives/create-artifact-editing';
import { ArtifactStage } from './artifact-stage';

/**
 * One artifact of the canvas opened over it to change its contents: pick an
 * element on it, retype text, and set its properties on the right. Each change
 * is an undoable change to the canvas.
 */
export function ArtifactEditor(props: {
  editor: GraphicsEditor;
  id: string;
  onClose: () => void;
  onRefused?: (message: string) => void;
}) {
  const editor = props.editor;
  const artifacts = useArtifactLibrary();
  const [document_, setDocument] = createSignal(editor.document);
  onCleanup(editor.subscribeDocument(setDocument));
  const [history, setHistory] = createSignal(editor.getSession());
  onCleanup(editor.subscribeSession(setHistory));
  let root!: HTMLDivElement;
  let imageInput: HTMLInputElement | undefined;

  const item = createMemo(() => {
    const found = document_().items[props.id];
    return found?.type === 'artifact' ? found : undefined;
  });

  const change = (id: string, content: ArtifactContent) => {
    const selected = editor.getSession().selectedIds;
    editor.execute(setArtifactCommand, { id, content });
    editor.selectMany(selected);
  };

  const editing = createArtifactEditing({
    item,
    change,
    undo: editor.undo,
    redo: editor.redo,
    onRefused: (error) => props.onRefused?.(sourceEditMessage(error)),
    onKey: (key) => {
      if (key.key !== 'Escape') return;
      if (editing.picked()) editing.pick(undefined);
      else props.onClose();
    },
  });

  const styles = () => Object.values(artifacts.library().styles).join('\n');
  const fonts = createMemo(() =>
    stylesheetFontFamilies(`${styles()}\n${item()?.geometry.html ?? ''}`)
  );
  const colors = createMemo(() =>
    sourceColors(`${styles()}\n${item()?.geometry.html ?? ''}`)
  );

  // The image a replacement goes to, held from the moment it was asked for.
  let replacing: ElementTarget | undefined;
  const replaceImage = async (file: File, target: ElementTarget) => {
    const upload = artifacts.images?.upload;
    if (!upload) return;
    const interaction = beginInteraction('canvas.artifact.replace_image');
    try {
      const id = await upload(file);
      interaction.span.setAttr('image.uploaded', !!id);
      if (!id) {
        props.onRefused?.(t('canvasEditor.imageUploadFailed'));
        return;
      }
      const placed = editing.setAttributeAt(
        target,
        'src',
        staticImageReference(id)
      );
      interaction.span.setAttr('image.placed', placed);
      if (placed === 'moved') props.onRefused?.(t('canvasEditor.imageMoved'));
    } finally {
      interaction.end();
    }
  };

  onMount(() => root.focus({ preventScroll: true }));

  // Its own scope, cut off from the canvas behind it: Delete here must not
  // delete the canvas's selection.
  const [attachScope, scopeId] = useHotkeyDOMScope(
    'canvas-artifact-editor',
    true
  );
  const hotkey = (
    keys: HotkeyRegistrationOptions['hotkey'],
    description: TranslationKey,
    action: () => boolean | void
  ) =>
    registerHotkey({
      scopeId,
      hotkey: keys,
      description: () => t(description),
      keyDownHandler: () => action() !== false,
    });
  hotkey('cmd+z', 'canvasEditor.undo', editor.undo);
  hotkey(['shift+cmd+z', 'cmd+y'], 'canvasEditor.redo', editor.redo);
  hotkey(['delete', 'backspace'], 'canvasEditor.deleteElement', editing.remove);
  hotkey('cmd+d', 'canvasEditor.duplicateElement', editing.duplicate);

  return (
    <Show when={item()} fallback={<CloseWhenGone onGone={props.onClose} />}>
      {(current) => (
        <div
          ref={(element) => {
            root = element;
            attachScope(element);
          }}
          tabIndex={-1}
          class="absolute inset-0 z-40 flex flex-col bg-panel outline-none"
          role="dialog"
          aria-label={
            current().geometry.title
              ? t('canvasEditor.editNamed', { name: current().geometry.title })
              : t('canvasEditor.editArtifact')
          }
          data-canvas-artifact-editor={props.id}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            event.stopPropagation();
            if (editing.picked()) editing.pick(undefined);
            else props.onClose();
          }}
        >
          <header class="flex h-12 shrink-0 items-center gap-2 border-b border-edge-muted px-3">
            <span class="min-w-0 truncate text-sm font-medium">
              {current().geometry.title || t('canvasEditor.artifact')}
            </span>
            <span class="text-xs tabular-nums text-ink-muted">
              {current().geometry.designWidth} ×{' '}
              {current().geometry.designHeight}
            </span>
            <div class="flex-1" />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('canvasEditor.undo')}
              tooltip={t('canvasEditor.undo')}
              disabled={!history().canUndo}
              onClick={() => editor.undo()}
            >
              <Undo class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('canvasEditor.redo')}
              tooltip={t('canvasEditor.redo')}
              disabled={!history().canRedo}
              onClick={() => editor.redo()}
            >
              <Redo class="size-4" />
            </Button>
            <Button variant="primary" size="sm" onClick={props.onClose}>
              {t('canvasEditor.done')}
            </Button>
          </header>
          <div class="flex min-h-0 flex-1">
            <div class="flex min-w-0 flex-1 flex-col bg-page">
              <ArtifactStage item={current()} editing={editing} />
            </div>
            <aside
              class="w-64 shrink-0 overflow-y-auto overscroll-contain border-l border-edge-muted bg-surface [scrollbar-gutter:stable]"
              aria-label={t('canvasEditor.properties')}
            >
              <Show when={artifacts.images}>
                <input
                  ref={imageInput}
                  type="file"
                  accept="image/*"
                  hidden
                  aria-hidden="true"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    const target = replacing;
                    replacing = undefined;
                    event.currentTarget.value = '';
                    if (file && target)
                      fireAndForget(
                        replaceImage(file, editing.start(target)),
                        'canvas-artifact-editor'
                      );
                  }}
                />
              </Show>
              <Show
                when={editing.picked()}
                fallback={
                  <p class="px-3 py-3 text-xs text-ink-muted">
                    {t('canvasEditor.artboardHint')}
                  </p>
                }
              >
                {(picked) => {
                  // The panel can update once more before it goes, as when
                  // the slide changes: it keeps the element it last showed.
                  const shown = createMemo<PickedElement>(
                    (last) => editing.picked() ?? last,
                    picked()
                  );
                  return (
                    <ElementProperties
                      picked={shown()}
                      source={editing.source()}
                      fonts={fonts()}
                      colors={colors()}
                      onStyle={editing.setStyle}
                      onAttribute={editing.setAttribute}
                      onRetag={editing.retag}
                      onDuplicate={editing.duplicate}
                      onRemove={editing.remove}
                      onReplaceImage={
                        artifacts.images
                          ? () => {
                              // An image its source does not hold, such as
                              // one a script drew, has nothing to replace.
                              const target = editing.target();
                              if (!target) {
                                props.onRefused?.(
                                  sourceEditMessage({ kind: 'not-found' })
                                );
                                return;
                              }
                              replacing = target;
                              imageInput?.click();
                            }
                          : undefined
                      }
                    />
                  );
                }}
              </Show>
            </aside>
          </div>
        </div>
      )}
    </Show>
  );
}

/** Closes the editor once its artifact is gone: deleted here or by a peer. */
function CloseWhenGone(props: { onGone: () => void }) {
  onMount(props.onGone);
  return null;
}
