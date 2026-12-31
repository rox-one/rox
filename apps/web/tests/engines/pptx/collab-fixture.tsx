/**
 * One collaborator of a shared presentation: the real editor over the real
 * sync service (the compiled Rust worker in Miniflare, see `sync-server.ts`),
 * without the app shell. Query parameters name the document, the user, and
 * the worker's URLs and token; `window.pptxFixture` exposes the engine and
 * the shared document to tests.
 */

import {
  closePresentation,
  enableCollab,
  openPresentation,
} from '@core/pptx-engine/client';
import type { OpcAssetDescriptor } from '@core/pptx-engine/types';
import { noopChatter } from '@rox-one/collaboration/collab/chatter';
import type { SnapshotStore } from '@rox-one/collaboration/collab/snapshot-store';
import { InMemoryWALStore } from '@rox-one/collaboration/collab/wal';
import { InitializeFromSnapshotRequest } from '@rox-one/collaboration/sync-service/generated/schema';
import { createSyncSocket } from '@rox-one/collaboration/sync-service/socket';
import {
  mapToSyncStatus,
  SyncServiceSource,
} from '@rox-one/collaboration/sync-service/source';
import { createWebsocketStateSignal } from '@rox-one/collaboration/websocket/solid/state-signal';
import { LoroDoc } from 'loro-crdt';
import { createSignal, Match, onCleanup, Show, Switch } from 'solid-js';
import {
  PptxEditorProvider,
  type PresentationEngine,
} from '../../../src/features/block-pptx/context/pptx-editor-context';
import {
  offloadAssetChanges,
  readEntries,
  writeEntryChanges,
} from '../../../src/features/block-pptx/core/collab-entries';
import { createPresentationCollabSession } from '../../../src/features/block-pptx/queries/presentation-collab';
import { openCollaborativePresentation } from '../../../src/features/block-pptx/queries/presentation-engine';
import { PptxEditor } from '../../../src/features/block-pptx/views/pptx-editor';

class MemorySnapshots implements SnapshotStore<Uint8Array> {
  private value: Uint8Array | null = null;
  async save(snapshot: Uint8Array) {
    this.value = snapshot;
  }
  async load() {
    return this.value;
  }
  async delete() {
    this.value = null;
  }
}

const shortName = (id: string | undefined) =>
  (id ?? '')
    .replace(/^macro\|/, '')
    .split('@')[0]
    .replace(/^./, (c) => c.toUpperCase()) || 'Someone';

export function CollabFixture(props: {
  params: URLSearchParams;
  deckUrl: string;
}) {
  const documentId = props.params.get('document') ?? 'local';
  const worker = props.params.get('worker') ?? '';
  const socketUrl = props.params.get('socket') ?? '';
  const token = props.params.get('token') ?? '';
  const user = props.params.get('user') ?? 'macro|alice@example.com';
  const readonly = props.params.has('readonly');
  const [engine, setEngine] = createSignal<PresentationEngine>();
  const [errors, setErrors] = createSignal<string[]>([]);
  const deckBytes = fetch(props.deckUrl).then((r) => r.arrayBuffer());
  const assets = new Map<string, Uint8Array>();
  let assetSeq = 0;
  const uploadAsset = async (
    bytes: Uint8Array,
    contentType: string
  ): Promise<OpcAssetDescriptor> => {
    const sha256 = (++assetSeq).toString(16).padStart(64, '0');
    assets.set(sha256, bytes.slice());
    return {
      blob_ref: `doc:${sha256}`,
      sha256,
      content_type: contentType,
      byte_len: bytes.byteLength,
    };
  };
  const fetchAsset = async (desc: OpcAssetDescriptor): Promise<Uint8Array> => {
    const data = assets.get(desc.sha256);
    if (!data) throw new Error(`Missing fixture asset ${desc.sha256}`);
    return data;
  };

  const session = createPresentationCollabSession({
    documentId,
    userId: user,
    canEdit: () => !readonly,
    displayName: shortName,
    openDocument: async () => {
      const exists = (
        await fetch(`${worker}document/${documentId}/exists`, {
          headers: { Authorization: `Bearer ${token}` },
          method: 'HEAD',
        })
      ).ok;
      if (exists) return;
      const deck = await deckBytes;
      const seedDoc = new LoroDoc();
      const key = `collab-seed-${Date.now().toString(36)}-${assetSeq++}`;
      try {
        await openPresentation(key, deck.slice(0));
        const changes = await offloadAssetChanges(
          seedDoc,
          await enableCollab(key, 1, 3),
          uploadAsset
        );
        writeEntryChanges(seedDoc, changes, 'pptx-seed');
      } finally {
        closePresentation(key);
      }
      const snapshot = seedDoc.export({ mode: 'snapshot' });
      const response = await fetch(
        `${worker}document/${documentId}/initialize`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: new Uint8Array(
            InitializeFromSnapshotRequest.encode({ snapshot })
          ),
        }
      );
      if (!response.ok) {
        const existsNow = (
          await fetch(`${worker}document/${documentId}/exists`, {
            headers: { Authorization: `Bearer ${token}` },
            method: 'HEAD',
          })
        ).ok;
        if (!existsNow)
          throw new Error(`initialize failed: ${response.status}`);
      }
    },
    connect: () => {
      const socket = createSyncSocket(socketUrl);
      const state = createWebsocketStateSignal(socket);
      const source = new SyncServiceSource(socket, documentId, {
        status: () => mapToSyncStatus(state()),
      });
      return { source, doInitialSync: source.doInitialSync };
    },
    persistence: {
      snapshots: new MemorySnapshots(),
      wal: new InMemoryWALStore<Uint8Array>(),
      // Collaborators reach each other only through the sync service, even
      // when two of them share an origin (the side-by-side demo).
      makeChatter: () => noopChatter(),
    },
  });

  const doc = () => {
    const state = session.state();
    return state.t === 'ready' ? state.doc : undefined;
  };

  window.pptxFixture = {
    renders: () => [],
    engine,
    errors,
    // An edit made elsewhere is another collaborator's here.
    externalEdit: () => Promise.reject(new Error('Join as another person.')),
    collab: {
      status: session.collaboration.status,
      peers: session.collaboration.peers,
      ready: () => !!engine(),
      entries: () => {
        const current = doc();
        return current ? readEntries(current) : {};
      },
    },
  };

  return (
    <div class="flex h-screen flex-col bg-page text-ink">
      <header class="flex h-11 shrink-0 items-center gap-3 border-edge-muted border-b px-3 text-sm">
        <span class="font-semibold">{shortName(user)}</span>
        <span class="text-ink-muted text-xs" data-testid="fixture-collab">
          {session.collaboration.status()}
        </span>
      </header>
      <main class="min-h-0 flex-1">
        <Switch
          fallback={
            <div class="p-6 text-ink-muted text-sm">{session.state().t}</div>
          }
        >
          <Match when={doc()} keyed>
            {(ready) => {
              let closed = false;
              void openCollaborativePresentation(ready, {
                fetchAsset,
                uploadAsset,
                onError: (e) => setErrors((list) => [...list, String(e)]),
              }).then(
                (e) => (closed ? e.close() : setEngine(e)),
                (e: unknown) => setErrors((list) => [...list, String(e)])
              );
              onCleanup(() => {
                closed = true;
                engine()?.close();
                setEngine(undefined);
              });
              return (
                <Show when={engine()} keyed>
                  {(e) => (
                    <PptxEditorProvider
                      context={{
                        engine: e,
                        canEdit: () => !readonly,
                        fileName: () => 'Presentation.pptx',
                        download: () => {},
                        exportPresentation: async () => {},
                        notifyError: (message) =>
                          setErrors((list) => [...list, message]),
                        collaboration: session.collaboration,
                        currentUser: () => ({ name: shortName(user) }),
                      }}
                    >
                      <PptxEditor />
                    </PptxEditorProvider>
                  )}
                </Show>
              );
            }}
          </Match>
        </Switch>
      </main>
    </div>
  );
}
