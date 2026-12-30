import type {
  IndexedLocalFile,
  KbLocalFolderScanResult,
} from '@app/lib/tauri/kb-local-index';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createKbLocalFolderSync,
  type KbLocalFolderAccountDeps,
} from './local-folder-sync';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));
vi.mock('@service-storage/client', () => ({ storageServiceClient: {} }));
vi.mock('../queries/use-kb', () => ({ invalidateKbAll: vi.fn() }));

function file(relativePath: string, sha: string): IndexedLocalFile {
  return {
    relativePath,
    externalPath: `/notes/${relativePath}`,
    fileName: relativePath,
    fileType: 'md',
    byteSize: 3,
    mtimeMs: 1,
    contentSha256: sha,
    extractedText: `text ${sha}`,
  };
}

function scan(...files: IndexedLocalFile[]): KbLocalFolderScanResult {
  return {
    summary: {
      folderId: 'folder-1',
      folderName: 'notes',
      rootPath: '/notes',
      fileCount: files.length,
      scannedAtMs: 1,
      complete: true,
    },
    deltas: files.map((f) => ({
      kind: 'added',
      relativePath: f.relativePath,
      externalPath: f.externalPath,
      previousSha256: null,
      file: f,
    })),
  };
}

/** Desktop app with one watched folder, whatever account is signed in. */
function watch(snapshot: KbLocalFolderScanResult) {
  native.invoke.mockImplementation(async (cmd) => {
    if (cmd === 'pick_kb_local_folder') return snapshot;
    if (cmd === 'list_kb_local_folders') return [snapshot.summary];
    if (cmd === 'list_kb_local_folder_files') return snapshot;
    if (cmd === 'unregister_kb_local_folder') return true;
    throw new Error(`unexpected ${cmd}`);
  });
}

function fakeDeps() {
  let next = 0;
  const created: { databaseId?: string; groupId?: string }[] = [];
  const deps: KbLocalFolderAccountDeps = {
    recordOwnership: vi.fn(async () => ({
      readable: new Set<string>(),
      mine: 0,
      others: 0,
    })),
    createRecord: vi.fn(async (command) => {
      created.push({
        databaseId: command.databaseId,
        groupId: command.groupId,
      });
      // Yield so overlapping syncs would interleave without the queue.
      await Promise.resolve();
      next += 1;
      return { id: `doc-${next}` };
    }),
    updateRecordContent: vi.fn(async () => true),
    deleteRecord: vi.fn(async () => {}),
  };
  return { deps, created };
}

describe('createKbLocalFolderSync', () => {
  beforeEach(() => {
    localStorage.clear();
    native.invoke.mockReset();
  });

  it('serializes overlapping watcher reports so a file is created once', async () => {
    const { deps } = fakeDeps();
    const sync = createKbLocalFolderSync('alice', deps);
    watch(scan());
    await sync.addFolder();
    const report = scan(file('a.md', 'sha-a'));

    await Promise.all([sync.applyChange(report), sync.applyChange(report)]);

    expect(deps.createRecord).toHaveBeenCalledTimes(1);
    expect(sync.folders().map((f) => f.folderId)).toEqual(['folder-1']);
    expect(sync.syncing()).toBe(false);
  });

  it('files later watcher additions where the folder was added', async () => {
    const { deps, created } = fakeDeps();
    const sync = createKbLocalFolderSync('alice', deps);
    native.invoke.mockResolvedValueOnce(scan(file('a.md', 'sha-a')));

    await sync.addFolder({ databaseId: 'db-1', groupId: 'group-1' });
    await sync.applyChange(scan(file('b.md', 'sha-b')));

    expect(created).toEqual([
      { databaseId: 'db-1', groupId: 'group-1' },
      { databaseId: 'db-1', groupId: 'group-1' },
    ]);
  });

  it('removes records of files deleted while no KB view was open', async () => {
    const { deps } = fakeDeps();
    const sync = createKbLocalFolderSync('alice', deps);
    watch(scan(file('a.md', 'sha-a'), file('b.md', 'sha-b')));
    await sync.addFolder();

    watch(scan(file('a.md', 'sha-a')));
    const stop = await sync.start(() => {});
    stop();

    expect(deps.deleteRecord).toHaveBeenCalledExactlyOnceWith('doc-2');
    expect(deps.createRecord).toHaveBeenCalledTimes(2);
    expect(native.listen).toHaveBeenCalledOnce();
  });

  it('forgets a folder only after the desktop app stops indexing it', async () => {
    const { deps } = fakeDeps();
    const sync = createKbLocalFolderSync('alice', deps);
    watch(scan(file('a.md', 'sha-a')));
    await sync.addFolder();

    expect(await sync.removeFolder('folder-1')).toBe(true);

    expect(sync.folders()).toEqual([]);
    expect(localStorage).toHaveLength(0);
    expect(deps.deleteRecord).not.toHaveBeenCalled();
  });

  it("leaves another account's folder alone on a shared computer", async () => {
    const alice = createKbLocalFolderSync('alice', fakeDeps().deps);
    const { deps } = fakeDeps();
    const bob = createKbLocalFolderSync('bob', deps);
    watch(scan(file('a.md', 'sha-a')));
    await alice.addFolder();

    await bob.reconcileAll();
    await bob.applyChange(scan(file('b.md', 'sha-b')));

    expect(bob.folders()).toEqual([]);
    expect(deps.createRecord).not.toHaveBeenCalled();

    await bob.addFolder();
    expect(deps.createRecord).toHaveBeenCalledOnce();
    await bob.removeFolder('folder-1');
    expect(native.invoke).not.toHaveBeenCalledWith(
      'unregister_kb_local_folder',
      expect.anything()
    );
    await alice.reconcileAll();
    expect(alice.folders()).toHaveLength(1);
  });

  it('gives a folder saved without an account to the owner of most records', async () => {
    localStorage.setItem(
      'kb-local-index:folder-1',
      JSON.stringify({
        'a.md': { documentId: 'doc-a', contentSha256: 'sha-a' },
        'b.md': { documentId: 'doc-b', contentSha256: 'sha-b' },
        'c.md': { documentId: 'doc-c', contentSha256: 'sha-c' },
      })
    );
    localStorage.setItem('kb-local-index-target:folder-1', '{}');
    watch(
      scan(file('a.md', 'sha-a'), file('b.md', 'sha-b'), file('c.md', 'sha-c'))
    );

    const stranger = fakeDeps().deps;
    vi.mocked(stranger.recordOwnership).mockResolvedValue({
      readable: new Set(['doc-c']),
      mine: 1,
      others: 2,
    });
    const bob = createKbLocalFolderSync('bob', stranger);
    await bob.reconcileAll();
    expect(bob.folders()).toEqual([]);
    // Picking the folder keeps Bob's record of the third file.
    await bob.addFolder();
    expect(stranger.createRecord).toHaveBeenCalledTimes(2);

    const { deps } = fakeDeps();
    const alice = createKbLocalFolderSync('alice', deps);
    vi.mocked(deps.recordOwnership).mockRejectedValueOnce(new Error('offline'));
    await expect(alice.addFolder()).rejects.toThrow('offline');
    expect(deps.createRecord).not.toHaveBeenCalled();

    vi.mocked(deps.recordOwnership).mockResolvedValue({
      readable: new Set(['doc-a', 'doc-b']),
      mine: 2,
      others: 1,
    });
    await alice.reconcileAll();
    expect(alice.folders()).toHaveLength(1);
    // Alice cannot open Bob's record of the third file, so it gets her own.
    expect(deps.createRecord).toHaveBeenCalledOnce();
    expect(deps.deleteRecord).not.toHaveBeenCalled();
  });

  it('keeps an empty folder saved without an account', async () => {
    localStorage.setItem('kb-local-index-target:folder-1', '{}');
    watch(scan());
    const sync = createKbLocalFolderSync('alice', fakeDeps().deps);

    await sync.reconcileAll();

    expect(sync.folders()).toHaveLength(1);
    expect(localStorage.getItem('kb-local-index-target:folder-1')).toBeNull();
  });

  it('keeps watching when the first reconcile fails', async () => {
    const { deps } = fakeDeps();
    const sync = createKbLocalFolderSync('alice', deps);
    watch(scan());
    await sync.addFolder();
    watch(scan(file('refused.md', 'sha-r')));
    vi.mocked(deps.createRecord).mockRejectedValueOnce(new Error('refused'));
    const onError = vi.fn();

    const stop = await sync.start(onError);
    stop();

    expect(onError).toHaveBeenCalledOnce();
    expect(sync.syncing()).toBe(false);
  });
});
