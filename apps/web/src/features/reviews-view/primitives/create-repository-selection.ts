import {
  makePersistedState,
  type PersistenceStorage,
} from '@app/lib/persistence';
import { createUserScopedStorage } from '@core/util/userScopedStorage';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  on,
} from 'solid-js';
import { z } from 'zod';
import {
  type ConnectedRepository,
  knownRepositorySelection,
  repositoryFullName,
} from '../core/connected-repositories';

const selectionSchema = z.array(z.string());

function parseSelection(raw: string): string[] | undefined {
  try {
    return selectionSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    // A damaged value counts as no choice.
    return undefined;
  }
}

/** Per person: the names can be of private repositories. */
const storage = createUserScopedStorage('reviews:repositories');

/**
 * The repositories the viewer chose to see, kept between visits. Pull
 * requests and issues share the choice; none means every repository.
 */
export function createRepositorySelection(
  connected: {
    repositories: Accessor<readonly ConnectedRepository[]>;
    isComplete: Accessor<boolean>;
  },
  userId: Accessor<string | undefined>
) {
  const persistence: PersistenceStorage<string[]> = {
    restore: () => {
      const id = userId();
      const raw = id && storage.read(id);
      return raw ? parseSelection(raw) : undefined;
    },
    write: (value) => {
      const id = userId();
      if (id) storage.write(id, JSON.stringify(value));
    },
  };
  const selection = createSignal<string[]>([]);
  const [chosen, setChosen] = makePersistedState(selection, {
    storages: persistence,
  });
  // The signed-in person can arrive after the view mounts, as on a reload.
  createEffect(
    on(userId, () => selection[1](persistence.restore([]) ?? []), {
      defer: true,
    })
  );
  const ids = createMemo(() =>
    knownRepositorySelection(
      chosen(),
      connected.repositories(),
      connected.isComplete()
    )
  );
  const repositories = createMemo(() =>
    connected
      .repositories()
      .filter((repository) => ids().includes(repository.id))
  );
  return {
    ids,
    select: (next: string[]) => setChosen(next),
    change: (id: string, selected: boolean) =>
      setChosen(
        selected
          ? [...new Set([...ids(), id])]
          : ids().filter((value) => value !== id)
      ),
    clear: () => setChosen([]),
    /** The chosen repositories the list already holds. */
    repositories,
    /** The only chosen repository's name, or undefined for none or several. */
    singleName: () => {
      const [first, ...rest] = ids();
      if (!first || rest.length > 0) return undefined;
      const repository = repositories()[0];
      return repository ? repositoryFullName(repository) : first;
    },
  };
}
