import type { FacetSelection } from '@app/features/soup/filters/facets';
import { DEFAULT_TASK_FACET_SELECTION } from '@app/features/tasks-view/filters/task-facets';
import { taskMatchesView } from '@app/features/tasks-view/filters/task-predicates';
import { buildFlatTaskSoupInput } from '@app/features/tasks-view/queries/task-query';
import { access, type MaybeAccessor } from '@app/lib/signals/access';
import { fireAndForget } from '@core/util/fireAndForget';
import { type EntityData, isTaskEntity } from '@entity';
import type { TaskEntityWithProperties } from '@entity/types/entity';
import {
  QUICK_ACCESS_FEED_OPTIONS,
  type SoupEntityFilter,
  type SoupItemsInput,
  type SoupItemsQueryOptions,
  useSoupItemsQuery,
} from '@queries/soup/items';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  on,
} from 'solid-js';
import type { HomeListStatus } from '../bento/types';
import { homeListStatus } from '../core/home-list-state';

export type HomeEntities = {
  entities: Accessor<readonly EntityData[]>;
  status: Accessor<HomeListStatus>;
  stale: Accessor<boolean>;
  /** The server has more rows than these. */
  hasMore: Accessor<boolean>;
  /** When the server last answered while Home was open. */
  checkedAt: Accessor<Date | undefined>;
  /** Why the last request failed. */
  failure: Accessor<Error | undefined>;
  fetching: Accessor<boolean>;
  retry: () => void;
};

/** Chats with whether each holds unread messages. */
export const UNREAD_CHATS_OPTIONS: SoupItemsQueryOptions = {
  graphqlProjection: 'channel-list',
};

/** One Home list: the entities of its kinds and whether they are an answer. */
export function useHomeEntities(
  input: Accessor<SoupItemsInput | undefined>,
  belongs: Accessor<SoupEntityFilter>,
  options: MaybeAccessor<SoupItemsQueryOptions> = QUICK_ACCESS_FEED_OPTIONS
): HomeEntities {
  const query = useSoupItemsQuery(input, () => ({
    ...access(options),
    enabled: input() !== undefined,
    meta: { itemFilter: belongs() },
  }));
  const state = createMemo(() => homeListStatus(query));
  const entities = createMemo(() =>
    state().status === 'ready'
      ? (query.data?.entities ?? []).filter(belongs())
      : []
  );

  // The query reports no time of its last answer, so the end of a fetch is it.
  const [checkedAt, setCheckedAt] = createSignal<Date>();
  createEffect(
    on(
      () => query.isFetching,
      (fetching, wasFetching) => {
        if (wasFetching && !fetching && !query.fetchError && !query.error)
          setCheckedAt(new Date());
      }
    )
  );

  return {
    entities,
    status: () => state().status,
    stale: () => state().stale,
    hasMore: () => state().status === 'ready' && query.hasNextPage,
    checkedAt,
    failure: () => query.fetchError ?? query.error ?? undefined,
    fetching: () => query.isFetching,
    retry: () => fireAndForget(query.refetch(), 'home-list-retry'),
  };
}

const COMPLETED_TASKS: FacetSelection = { status: ['completed'] };

const isMyTask =
  (userId: string | undefined, facets: FacetSelection): SoupEntityFilter =>
  (entity) =>
    isTaskEntity(entity) &&
    taskMatchesView(entity as TaskEntityWithProperties, {
      tab: 'my-tasks',
      userId,
      facets,
    });

type TaskSort = Parameters<typeof buildFlatTaskSoupInput>[0]['sort'];

function useMyTasks(
  userId: Accessor<string | undefined>,
  facets: FacetSelection,
  sort: TaskSort
) {
  const input = createMemo(() =>
    userId()
      ? buildFlatTaskSoupInput({
          tab: 'my-tasks',
          userId: userId(),
          facets,
          groupBy: 'none',
          sort,
        })
      : undefined
  );
  const belongs = createMemo(() => isMyTask(userId(), facets));
  return useHomeEntities(input, belongs);
}

/** The same open tasks the Tasks section lists under "My tasks" by default. */
export const useMyOpenTasks = (
  userId: Accessor<string | undefined>,
  sort: TaskSort = []
) => useMyTasks(userId, DEFAULT_TASK_FACET_SELECTION, sort);

/** The person's completed tasks, those that changed last first. */
export const useMyCompletedTasks = (userId: Accessor<string | undefined>) =>
  useMyTasks(userId, COMPLETED_TASKS, [{ id: 'updated_at' }]);
