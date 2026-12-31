import {
  clearKbLocalFolderRecords,
  type KbLocalFolderRecords,
  type KbLocalFolderScanResult,
  type KbLocalFolderSummary,
  type KbLocalFolderSyncDeps,
  type KbLocalFolderSyncSummary,
  listenKbLocalIndexChanges,
  listKbLocalFolderFiles,
  listKbLocalFolders,
  loadKbLocalFolderRecords,
  pickKbLocalFolder,
  reconcileKbLocalFolder,
  saveKbLocalFolderRecords,
  syncKbLocalFolderDeltas,
  unregisterKbLocalFolder,
} from '@app/lib/tauri/kb-local-index';
import { fireAndForget } from '@core/util/fireAndForget';
import { throwOnErr } from '@core/util/result';
import { storageServiceClient } from '@service-storage/client';
import { createSignal } from 'solid-js';
import { invalidateKbAll } from '../queries/use-kb';

const PREVIEW_BATCH = 100;

/** KB API calls the local folder sync writes through. */
export const kbLocalFolderSyncDeps: KbLocalFolderAccountDeps = {
  async recordOwnership(accountId, documentIds) {
    const readable = new Set<string>();
    let mine = 0;
    let others = 0;
    for (let i = 0; i < documentIds.length; i += PREVIEW_BATCH) {
      const { previews } = await throwOnErr(() =>
        storageServiceClient.getBatchDocumentPreviews({
          document_ids: documentIds.slice(i, i + PREVIEW_BATCH),
        })
      );
      for (const preview of previews) {
        if (preview.type === 'does_not_exist') continue;
        if (preview.type === 'access') readable.add(preview.document_id);
        if (preview.type === 'access' && preview.owner === accountId) mine += 1;
        else others += 1;
      }
    }
    return { readable, mine, others };
  },
  createRecord: (command) =>
    throwOnErr(() => storageServiceClient.kb.createRecord(command)),
  async updateRecordContent(documentId, content) {
    const result = await storageServiceClient.kb.updateRecord(documentId, {
      content,
    });
    if (result.isOk()) return true;
    if (result.error.some((error) => error.code === 'NOT_FOUND')) return false;
    throw new Error(result.error.map((error) => error.message).join('; '));
  },
  async deleteRecord(documentId) {
    const result = await storageServiceClient.deleteDocument({ documentId });
    if (
      result.isErr() &&
      !result.error.some((error) => error.code === 'NOT_FOUND')
    ) {
      throw new Error(result.error.map((error) => error.message).join('; '));
    }
  },
};

export interface KbLocalFolderAccountDeps extends KbLocalFolderSyncDeps {
  /**
   * The records the account can open, how many it owns and how many belong to
   * others; rejects when that could not be learned.
   */
  recordOwnership: (
    accountId: string,
    documentIds: string[]
  ) => Promise<{ readable: ReadonlySet<string>; mine: number; others: number }>;
}

function changedAny(summary: KbLocalFolderSyncSummary): boolean {
  return summary.added + summary.modified + summary.removed > 0;
}

/** Database and group that records of a folder are filed into. */
export interface KbLocalFolderTarget {
  databaseId?: string;
  groupId?: string;
}

const TARGET_STORAGE_PREFIX = 'kb-local-index-target:';

/**
 * Keeps one account's KB records in step with the local folders it added. The
 * desktop app watches folders for the whole computer, so those another account
 * added are neither listed nor synced here.
 * One instance is shared by every mounted KB view; syncs run one at a time so
 * a watcher burst never creates the same file twice.
 */
export function createKbLocalFolderSync(
  accountId: string,
  deps: KbLocalFolderAccountDeps,
  storage: () => Storage = () => localStorage
) {
  const [folders, setFolders] = createSignal<KbLocalFolderSummary[]>([]);
  const [syncing, setSyncing] = createSignal(false);
  let queue: Promise<unknown> = Promise.resolve();
  let pending = 0;
  let users = 0;
  let listening: Promise<() => void> | undefined;

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    pending += 1;
    setSyncing(true);
    const run = queue.then(task).finally(() => {
      pending -= 1;
      if (pending === 0) setSyncing(false);
    });
    queue = run.catch(() => undefined);
    return run;
  }

  const accountKey = (folderId: string) => `${accountId}:${folderId}`;
  const targetKey = (folderId: string) =>
    `${TARGET_STORAGE_PREFIX}${accountKey(folderId)}`;

  /**
   * Whether this account added the folder. One saved before entries named an
   * account goes to the account that owns most of its records: the others got
   * theirs by signing in on the same computer.
   */
  async function ownsFolder(folderId: string): Promise<boolean> {
    if (storage().getItem(targetKey(folderId)) !== null) return true;
    const ownerlessTarget = `${TARGET_STORAGE_PREFIX}${folderId}`;
    const target = storage().getItem(ownerlessTarget);
    if (target === null) return false;
    const { mine, others } = await takeOverRecords(folderId);
    if (mine < others) return false;
    storage().setItem(targetKey(folderId), target);
    storage().removeItem(ownerlessTarget);
    return true;
  }

  /**
   * Start the account's record map from the one saved without an account, so
   * that files with a record it can open are not saved twice. The old map stays
   * for the other accounts.
   */
  async function takeOverRecords(folderId: string) {
    const records = loadKbLocalFolderRecords(folderId, storage());
    const ownership = await deps.recordOwnership(
      accountId,
      Object.values(records).map((record) => record.documentId)
    );
    const readable = Object.entries(records).filter(([, record]) =>
      ownership.readable.has(record.documentId)
    );
    saveKbLocalFolderRecords(
      accountKey(folderId),
      Object.fromEntries(readable),
      storage()
    );
    return ownership;
  }

  function anotherAccountHas(folderId: string): boolean {
    return Object.keys(storage()).some(
      (key) =>
        key.startsWith(TARGET_STORAGE_PREFIX) &&
        key.endsWith(folderId) &&
        key !== targetKey(folderId)
    );
  }

  function loadTarget(folderId: string): KbLocalFolderTarget {
    try {
      const raw = storage().getItem(targetKey(folderId));
      return raw ? (JSON.parse(raw) as KbLocalFolderTarget) : {};
    } catch {
      return {};
    }
  }

  async function applyToFolder(
    folderId: string,
    sync: (
      records: KbLocalFolderRecords,
      folderDeps: KbLocalFolderSyncDeps
    ) => Promise<KbLocalFolderSyncSummary>
  ): Promise<KbLocalFolderSyncSummary> {
    const records = loadKbLocalFolderRecords(accountKey(folderId), storage());
    const save = () =>
      saveKbLocalFolderRecords(accountKey(folderId), records, storage());
    const summary = await sync(records, {
      ...deps,
      ...loadTarget(folderId),
      onProgress: save,
    });
    save();
    if (changedAny(summary)) await invalidateKbAll();
    return summary;
  }

  function upsertFolder(summary: KbLocalFolderSummary) {
    setFolders((current) => [
      ...current.filter((folder) => folder.folderId !== summary.folderId),
      summary,
    ]);
  }

  function applyChange(result: KbLocalFolderScanResult) {
    return enqueue(async () => {
      if (!(await ownsFolder(result.summary.folderId))) return;
      upsertFolder(result.summary);
      const { error } = await applyToFolder(
        result.summary.folderId,
        (records, folderDeps) =>
          syncKbLocalFolderDeltas(result.deltas, records, folderDeps)
      );
      if (error) throw error;
    });
  }

  function reconcileAll() {
    return enqueue(async () => {
      const owned: KbLocalFolderSummary[] = [];
      const errors: unknown[] = [];
      for (const folder of await listKbLocalFolders()) {
        try {
          if (await ownsFolder(folder.folderId)) owned.push(folder);
        } catch (error) {
          errors.push(error);
        }
      }
      setFolders(owned);
      for (const folder of owned) {
        try {
          const snapshot = await listKbLocalFolderFiles(folder.folderId);
          if (!snapshot) continue;
          const { error } = await applyToFolder(
            folder.folderId,
            (records, folderDeps) =>
              reconcileKbLocalFolder(snapshot, records, folderDeps)
          );
          if (error) errors.push(error);
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length > 0) throw errors[0];
    });
  }

  /**
   * Subscribe to watcher reports and reconcile edits made while unmounted. A
   * failed reconcile goes to `onReconcileError` and keeps the subscription.
   */
  async function start(
    onReconcileError: (error: unknown) => void
  ): Promise<() => void> {
    users += 1;
    if (!listening) {
      listening = listenKbLocalIndexChanges((result) => {
        void applyChange(result).catch((error: unknown) => {
          console.error('kb local folder sync failed', error);
        });
      });
      try {
        await listening;
      } catch (error) {
        listening = undefined;
        users -= 1;
        throw error;
      }
      await reconcileAll().catch(onReconcileError);
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      users -= 1;
      if (users === 0 && listening) {
        fireAndForget(
          listening.then((stop) => stop()),
          'kb'
        );
        listening = undefined;
      }
    };
  }

  /** Pick a folder, index it in place and create a record per file. */
  async function addFolder(target: KbLocalFolderTarget = {}): Promise<void> {
    const result = await pickKbLocalFolder();
    if (!result) return;
    await enqueue(async () => {
      const { folderId } = result.summary;
      if (!(await ownsFolder(folderId))) await takeOverRecords(folderId);
      storage().setItem(targetKey(folderId), JSON.stringify(target));
      upsertFolder(result.summary);
      const { error } = await applyToFolder(folderId, (records, folderDeps) =>
        syncKbLocalFolderDeltas(result.deltas, records, folderDeps)
      );
      if (error) throw error;
    });
  }

  /**
   * Stop syncing a folder; its records stay in the KB, files are untouched. The
   * desktop app goes on watching it while another account has it.
   */
  function removeFolder(folderId: string): Promise<boolean> {
    return enqueue(async () => {
      const removed =
        anotherAccountHas(folderId) ||
        (await unregisterKbLocalFolder(folderId));
      if (removed) {
        clearKbLocalFolderRecords(accountKey(folderId), storage());
        storage().removeItem(targetKey(folderId));
        setFolders((current) =>
          current.filter((folder) => folder.folderId !== folderId)
        );
      }
      return removed;
    });
  }

  return {
    folders,
    syncing,
    start,
    applyChange,
    reconcileAll,
    addFolder,
    removeFolder,
  };
}

export type KbLocalFolderSync = ReturnType<typeof createKbLocalFolderSync>;

const shared = new Map<string, KbLocalFolderSync>();

/** The account's desktop folder sync, shared by the KB views. */
export function kbLocalFolderSync(accountId: string): KbLocalFolderSync {
  const existing = shared.get(accountId);
  if (existing) return existing;
  const created = createKbLocalFolderSync(accountId, kbLocalFolderSyncDeps);
  shared.set(accountId, created);
  return created;
}
