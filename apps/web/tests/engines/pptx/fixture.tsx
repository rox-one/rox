/**
 * Mounts the real PPTX editor (wasm engine in its worker) without the app:
 * no authentication, routes, or document storage. `window.pptxFixture`
 * exposes the engine to tests, and `externalEdit` stands in for an edit made
 * elsewhere (an AI tool call): the editor hears of it as a remote change. With
 * `?collab`, the deck opens over shared maps on a local Loro document, as the
 * app opens it (its undo history included), without a sync service.
 */

import '@fontsource-variable/inter';
import '../../../src/index.css';
import { applyTheme } from '@app/features/theme/utils/themeUtils';
import {
  PaneFrameContext,
  SidePaneFrame,
} from '@core/component/OfficeSidePane/frame';
import { SheetPaneFrame } from '@core/component/OfficeSidePane/sheet';
import { createGoogleFontSource } from '@core/fonts/google-source';
import { attachGlobalDOMScope, useHotKeyRoot } from '@core/hotkey/hotkeys';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import {
  closePresentation,
  enableCollab,
  openPresentation,
} from '@core/pptx-engine/client';
import type {
  CollabEntries,
  EditOp,
  EditResult,
  OpcAssetDescriptor,
} from '@core/pptx-engine/types';
import { Dialog } from '@ui/components/Dialog';
import { LoroDoc, LoroMap, LoroText } from 'loro-crdt';
import { createSignal, For, type JSX, Show, Suspense } from 'solid-js';
import { render } from 'solid-js/web';
import {
  DesktopEditorLayout,
  EditorLayoutContext,
} from '../../../src/features/block-pptx/components/editor-layout';
import { PptxSkeleton } from '../../../src/features/block-pptx/components/pptx-skeleton';
import {
  type PptxEditorContext,
  PptxEditorProvider,
  type PresentationEngine,
  type PresentationPeer,
} from '../../../src/features/block-pptx/context/pptx-editor-context';
import {
  offloadAssetChanges,
  PPTX_TEXT,
  writeEntryChanges,
} from '../../../src/features/block-pptx/core/collab-entries';
import { createPanesAsSheets } from '../../../src/features/block-pptx/primitives/create-panes-as-sheets';
import {
  openCollaborativePresentation,
  openWorkerPresentation,
} from '../../../src/features/block-pptx/queries/presentation-engine';
import { PhoneEditorLayout } from '../../../src/features/block-pptx/views/mobile/editor-layout';
import { PptxEditor } from '../../../src/features/block-pptx/views/pptx-editor';
import { type BenchOptions, type BenchTiming, benchDeck } from './bench';
import { CollabFixture } from './collab-fixture';

declare const __PPTX_CORPUS_URL__: string;
const CORPUS = __PPTX_CORPUS_URL__;

const DECKS: Record<string, string> = {
  'Kitchen sink (financial)': 'generated/kitchen-sink-financial.pptx',
  'Financial statement tables': 'generated/tables-financial-statement.pptx',
  Charts: 'generated/charts-basic.pptx',
  'Text and bullets': 'generated/text-bullets-numbering.pptx',
  'Dallas Fed fiscal policy (wild)': 'wild/dallasfed-fiscal-policy.pptx',
  'Milwaukee 2017 budget (wild)':
    'wild/milwaukee-2017-proposed-budget-overview.pptx',
  'San Francisco budget outlook (wild)':
    'wild/san-francisco-fy2018-budget-outlook.pptx',
};

declare global {
  interface Window {
    /** Engine timings through the worker (`pptx-perf.browser.bench.ts`). */
    pptxBench: (path: string, options: BenchOptions) => Promise<BenchTiming>;
    pptxFixture: {
      /** Every slide render the editor asked for, finished, in order. */
      renders: () => RenderRecord[];
      engine: () => PresentationEngine | undefined;
      errors: () => string[];
      /**
       * Applies `ops` as an edit made elsewhere, which reaches the editor.
       * Unlike a real one, Ctrl+Z takes it back. Not with `?collab`.
       */
      externalEdit: (ops: EditOp[]) => Promise<EditResult>;
      /** `?collab`: each shared text's plain text, by key. */
      sharedTexts?: () => Record<string, string>;
      /**
       * `?collab`: another peer inserts `text` at `at` of a shared text
       * (UTF-16 units; `end`: before its last paragraph end), and the
       * change arrives in the editor's document.
       */
      remoteInsert?: (key: string, at: number | 'end', text: string) => void;
      /**
       * Opens a dialog that plays the shared desktop open animation (the
       * editor's own dialogs open without one), as the app's animated
       * dialogs do.
       */
      openAnimatedDialog?: () => void;
      /** Collaboration mode: the shared document and presence. */
      collab?: {
        status: () => string;
        peers: () => PresentationPeer[];
        ready: () => boolean;
        entries: () => CollabEntries;
      };
    };
  }
}

/**
 * The app's collaborative engine over a document no one else shares, in the
 * layout the app writes.
 */
async function openLocalCollab(bytes: ArrayBuffer) {
  const doc = new LoroDoc();
  const assets = new Map<string, Uint8Array>();
  let seq = 0;
  const uploadAsset = async (
    data: Uint8Array,
    contentType: string
  ): Promise<OpcAssetDescriptor> => {
    const sha256 = (++seq).toString(16).padStart(64, '0');
    assets.set(sha256, data.slice());
    return {
      blob_ref: `doc:${sha256}`,
      sha256,
      content_type: contentType,
      byte_len: data.byteLength,
    };
  };
  const key = `fixture-seed-${Date.now().toString(36)}-${seq++}`;
  try {
    await openPresentation(key, bytes.slice(0));
    const seed = await enableCollab(key, 1, 3);
    const changes = await offloadAssetChanges(doc, seed, uploadAsset);
    writeEntryChanges(doc, changes, 'pptx-seed');
  } finally {
    closePresentation(key);
  }
  const engine = await openCollaborativePresentation(doc, {
    fetchAsset: async (desc) => {
      const data = assets.get(desc.sha256);
      if (!data) throw new Error(`Missing fixture asset ${desc.sha256}`);
      return data;
    },
    uploadAsset,
  });
  return { engine, doc };
}

/** A shared text's rich text, or an error naming what's missing. */
function sharedText(doc: LoroDoc, key: string): LoroText {
  const map = doc.getMap(PPTX_TEXT).get(key);
  const text = map instanceof LoroMap ? map.get('t') : undefined;
  if (!(text instanceof LoroText)) throw new Error(`No shared text ${key}.`);
  return text;
}

/** A slide render: which slide, how wide, and when it finished (ms). */
interface RenderRecord {
  index: number;
  width: number;
  done: number;
}

type RemoteListeners = Set<
  Parameters<NonNullable<PresentationEngine['onRemoteChange']>>[0]
>;

/** `engine` telling `listeners` of remote changes, as a collaborative one does. */
function withRemote(
  engine: PresentationEngine,
  listeners: RemoteListeners
): PresentationEngine {
  return {
    ...engine,
    onRemoteChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** `engine` with each finished `render` appended to `log`. */
function logRenders(
  engine: PresentationEngine,
  log: RenderRecord[]
): PresentationEngine {
  return {
    ...engine,
    render: async (index, width) => {
      const bitmap = await engine.render(index, width);
      log.push({ index, width, done: performance.now() });
      return bitmap;
    },
  };
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const panesAsSheets = createPanesAsSheets();
  const readonly = params.has('readonly');
  const collab = params.has('collab');
  const [engine, setEngine] = createSignal<PresentationEngine>();
  const [error, setError] = createSignal<string>();
  const [name, setName] = createSignal('Presentation.pptx');
  const [errors, setErrors] = createSignal<string[]>([]);
  const [animatedDialog, setAnimatedDialog] = createSignal(false);
  const renders: RenderRecord[] = [];
  const remoteListeners: RemoteListeners = new Set();

  async function externalEdit(ops: EditOp[]): Promise<EditResult> {
    const open = engine();
    if (!open) throw new Error('No deck is open.');
    if (collab) throw new Error('Use remoteInsert with `collab`.');
    const { result, history } = await open.apply(ops);
    if (!result) throw new Error('The edit was refused.');
    for (const listener of remoteListeners) listener(result, history);
    return result;
  }

  window.pptxBench = (path, options) => benchDeck(CORPUS + path, options);

  window.pptxFixture = {
    engine,
    errors,
    externalEdit,
    renders: () => renders,
    openAnimatedDialog: () => setAnimatedDialog(true),
  };

  const showError = (e: unknown) =>
    setError(e instanceof Error ? e.message : String(e));

  async function open(bytes: ArrayBuffer, fileName: string) {
    engine()?.close();
    setEngine(undefined);
    setError(undefined);
    setName(fileName);
    try {
      if (!collab) {
        const opened = await openWorkerPresentation(bytes);
        setEngine(logRenders(withRemote(opened, remoteListeners), renders));
        return;
      }
      const { engine: opened, doc } = await openLocalCollab(bytes);
      window.pptxFixture.sharedTexts = () =>
        Object.fromEntries(
          doc
            .getMap(PPTX_TEXT)
            .keys()
            .map((key) => [key, sharedText(doc, key).toString()])
        );
      window.pptxFixture.remoteInsert = (key, at, text) => {
        const peer = doc.fork();
        const shared = sharedText(peer, key);
        shared.insert(at === 'end' ? shared.length - 1 : at, text);
        peer.commit();
        doc.import(peer.export({ mode: 'update', from: doc.oplogVersion() }));
      };
      setEngine(logRenders(opened, renders));
    } catch (e) {
      showError(e);
    }
  }

  async function openCorpus(path: string) {
    const response = await fetch(CORPUS + path);
    await open(
      await response.arrayBuffer(),
      path.split('/').pop() ?? 'deck.pptx'
    );
  }

  // `?bench` opens nothing: an editor's renders would share the bench's worker.
  const initial = params.get('deck') ?? DECKS['Kitchen sink (financial)'];
  if (!params.has('bench')) openCorpus(initial).catch(showError);

  const downloadBlob = (bytes: Uint8Array, fileName: string) => {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const context = (e: PresentationEngine): PptxEditorContext => ({
    engine: e,
    canEdit: () => !readonly,
    fileName: name,
    download: downloadBlob,
    exportPresentation: async () => {
      downloadBlob(await e.save(), name());
    },
    notifyError: (message) => setErrors((list) => [...list, message]),
    currentUser: () => ({ name: params.get('author') ?? 'Alex Morgan' }),
    // Downloads from Google Fonts only when asked, so regressions stay offline.
    googleFonts: params.has('googleFonts')
      ? createGoogleFontSource()
      : undefined,
  });

  return (
    <div class="flex h-screen flex-col bg-page text-ink">
      <header class="flex h-11 shrink-0 items-center gap-3 border-edge-muted border-b px-3 text-sm">
        <span class="font-semibold">{name()}</span>
        <select
          data-testid="fixture-deck"
          class="rounded border border-edge-muted bg-input px-1 py-0.5"
          onChange={(e) => openCorpus(e.currentTarget.value).catch(showError)}
        >
          <For each={Object.entries(DECKS)}>
            {([label, path]) => (
              <option value={path} selected={path === initial}>
                {label}
              </option>
            )}
          </For>
        </select>
        <label class="cursor-default text-ink-muted">
          Open file…
          <input
            type="file"
            accept=".pptx"
            class="hidden"
            data-testid="fixture-open"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              if (file) await open(await file.arrayBuffer(), file.name);
            }}
          />
        </label>
      </header>
      <main class="min-h-0 flex-1">
        <Show when={error()}>
          <div class="p-6 text-failure">{error()}</div>
        </Show>
        <Show
          when={engine()}
          keyed
          fallback={
            <Show when={!error()}>
              <PptxSkeleton />
            </Show>
          }
        >
          {(e) => (
            <PaneFrameContext.Provider
              value={() =>
                params.has('phone') || panesAsSheets()
                  ? SheetPaneFrame
                  : SidePaneFrame
              }
            >
              <EditorLayoutContext.Provider
                value={
                  params.has('phone') ? PhoneEditorLayout : DesktopEditorLayout
                }
              >
                <PptxEditorProvider context={context(e)}>
                  <PptxEditor />
                </PptxEditorProvider>
              </EditorLayoutContext.Provider>
            </PaneFrameContext.Provider>
          )}
        </Show>
      </main>
      <Dialog
        open={animatedDialog()}
        onOpenChange={setAnimatedDialog}
        animate
        aria-label="Animated dialog"
      >
        <button type="button">Close me</button>
      </Dialog>
    </div>
  );
}

/**
 * The app's hotkey root and global scope, as `Root` and `Layout` mount them;
 * like the app's, the root stays off on touch devices.
 */
function HotkeyHost(props: { children: JSX.Element }) {
  useHotKeyRoot();
  return (
    <div class="contents" ref={(el) => attachGlobalDOMScope(el)}>
      {props.children}
    </div>
  );
}

const params = new URLSearchParams(location.search);
// As the app's boot does, so `touch:` styles apply under touch emulation.
document.documentElement.dataset.touchDevice = String(isTouchDevice());

// `?theme=Macro Light` (or another theme's name) draws the editor in it.
const theme = params.get('theme');
if (theme) applyTheme(theme);
// The app mounts blocks under split-layout's Suspense; a resource the
// editor reads while it loads would replace the whole block with nothing.
render(
  () => (
    <HotkeyHost>
      <Suspense>
        {params.has('socket') ? (
          <CollabFixture
            params={params}
            deckUrl={
              CORPUS + (params.get('deck') ?? DECKS['Kitchen sink (financial)'])
            }
          />
        ) : (
          <Fixture />
        )}
      </Suspense>
    </HotkeyHost>
  ),
  document.getElementById('root')!
);
