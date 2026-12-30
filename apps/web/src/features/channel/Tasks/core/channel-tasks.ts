import {
  defineQueryFilters,
  soupInputFromQuery,
} from '@app/features/next-soup/filters/filter-store';
import {
  clause,
  compileGraphqlClause,
  confine,
  graphqlFiltersFromFacetTrees,
} from '@app/features/soup/filters';
import {
  type EntityData,
  getTaskReferencedEntityIds,
  isTaskEntity,
  type TaskEntityWithProperties,
} from '@entity';
import { soupPropertyToProperty } from '@entity/extractors-property';
import { getTaskDueDate, isTaskCompleted } from '@entity/utils/task-properties';
import { SYSTEM_PROPERTY_IDS } from '@property/identifiers';
import type { Property } from '@property/types';
import type { SoupInitialInput } from '@service-storage/graphql/generated/graphql';

/** Tasks this browser linked to a channel before Source held the link; read only. */
export const CHANNEL_LINKED_TASKS_PREFERENCE_KEY =
  'macro:channel-linked-tasks:v1';

export type ChannelTaskFilter = 'all' | 'open' | 'completed';

const CHANNEL_TASKS_QUERY_LIMIT = 100;
const LINKED_TASKS_QUERY_LIMIT = 500;

/** Bounded Soup query for recently updated tasks whose properties may link to a channel. */
export function channelTasksSoupInput(): SoupInitialInput {
  return {
    limit: CHANNEL_TASKS_QUERY_LIMIT,
    expand: true,
    sortMethod: 'UPDATED_AT',
    sortDirection: 'DESC',
    filters: graphqlFiltersFromFacetTrees(
      compileGraphqlClause(
        confine({
          df: clause.eq('subType', 'task'),
        })
      )
    ),
  };
}

/** Soup query for the tasks whose Source is this channel or a message in it. */
export function sourcedTasksSoupInput(channelId: string): SoupInitialInput {
  return {
    limit: CHANNEL_TASKS_QUERY_LIMIT,
    expand: true,
    sortMethod: 'UPDATED_AT',
    sortDirection: 'DESC',
    filters: graphqlFiltersFromFacetTrees(
      compileGraphqlClause(
        confine({
          df: clause.eq('subType', 'task'),
          propf: clause.eq('properties', {
            propertyId: SYSTEM_PROPERTY_IDS.SOURCE,
            type: 'entity',
            value: channelId,
          }),
        })
      )
    ),
  };
}

/** Bounded Soup query for specific task/document IDs; undefined skips the request when empty. */
export function linkedTasksSoupInput(
  taskIds: readonly string[]
): SoupInitialInput | undefined {
  const uniqueIds = [...new Set(taskIds.filter((id) => id.trim().length > 0))];
  if (uniqueIds.length === 0) return undefined;
  return soupInputFromQuery(
    defineQueryFilters({ include: { documentId: uniqueIds } }),
    { limit: Math.min(LINKED_TASKS_QUERY_LIMIT, uniqueIds.length) }
  ).initial;
}

/** True when any EntityReference property on the task points at `channelId`. */
export function taskReferencesChannel(
  task: TaskEntityWithProperties,
  channelId: string
): boolean {
  if (!channelId || !task.properties?.length) return false;
  for (const property of task.properties) {
    if (property.value?.type !== 'EntityReference') continue;
    if (
      getTaskReferencedEntityIds(task, property.definition.id).includes(
        channelId
      )
    ) {
      return true;
    }
  }
  return false;
}

function taskTimestamp(task: TaskEntityWithProperties): number {
  const value = task.updatedAt ?? task.createdAt;
  if (!value) return 0;
  const parsed = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function preferTaskRecord(
  current: TaskEntityWithProperties,
  candidate: TaskEntityWithProperties
): TaskEntityWithProperties {
  const currentProps = current.properties?.length ?? 0;
  const candidateProps = candidate.properties?.length ?? 0;
  if (candidateProps > currentProps) return candidate;
  if (candidateProps < currentProps) return current;
  return taskTimestamp(candidate) > taskTimestamp(current)
    ? candidate
    : current;
}

/**
 * Combines attached, property-referenced, and channel-linked tasks,
 * deduplicated by task ID, with open tasks sorted before completed ones.
 */
export function mergeChannelTasks(
  sources: {
    attached: readonly EntityData[];
    referenced: readonly EntityData[];
    linked: readonly EntityData[];
  },
  channelId: string
): TaskEntityWithProperties[] {
  const byId = new Map<string, TaskEntityWithProperties>();
  const add = (entity: EntityData) => {
    if (!isTaskEntity(entity)) return;
    const existing = byId.get(entity.id);
    byId.set(entity.id, existing ? preferTaskRecord(existing, entity) : entity);
  };

  for (const entity of sources.attached) add(entity);
  for (const entity of sources.referenced) {
    if (isTaskEntity(entity) && taskReferencesChannel(entity, channelId)) {
      add(entity);
    }
  }
  for (const entity of sources.linked) add(entity);

  return [...byId.values()].sort((a, b) => {
    const aDone = isTaskCompleted(a) ? 1 : 0;
    const bDone = isTaskCompleted(b) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const diff = taskTimestamp(b) - taskTimestamp(a);
    if (diff !== 0) return diff;
    return (a.name ?? '').localeCompare(b.name ?? '');
  });
}

export function countChannelTasks(
  tasks: readonly TaskEntityWithProperties[],
  isCompleted: (task: TaskEntityWithProperties) => boolean = isTaskCompleted
): Record<ChannelTaskFilter, number> {
  let completed = 0;
  for (const task of tasks) {
    if (isCompleted(task)) completed += 1;
  }
  return {
    all: tasks.length,
    open: tasks.length - completed,
    completed,
  };
}

export function filterChannelTasks(
  tasks: readonly TaskEntityWithProperties[],
  filter: ChannelTaskFilter,
  query: string,
  isCompleted: (task: TaskEntityWithProperties) => boolean = isTaskCompleted
): TaskEntityWithProperties[] {
  const needle = query.trim().toLowerCase();
  return tasks.filter((task) => {
    const completed = isCompleted(task);
    if (filter === 'open' && completed) return false;
    if (filter === 'completed' && !completed) return false;
    if (needle && !(task.name ?? '').toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });
}

/** Builds markdown linking a newly created task back to its originating channel. */
export function buildChannelTaskContent(args: {
  channelId: string;
  channelName?: string;
  channelUrl: string;
  prefix: string;
}): string {
  const label = (args.channelName?.trim() || args.channelId).replace(
    /[\[\]]/g,
    ''
  );
  return `${args.prefix} [${label}](${args.channelUrl})`;
}

/** Extracts the editable Status property from a Soup task entity, if present. */
export function getTaskStatusProperty(
  task: TaskEntityWithProperties
): Property | undefined {
  const status = task.properties?.find(
    (property) => property.definition.id === SYSTEM_PROPERTY_IDS.STATUS
  );
  if (!status) return undefined;
  try {
    return soupPropertyToProperty(status);
  } catch {
    return undefined;
  }
}

export function formatTaskDueLabel(
  iso: string,
  locale: string,
  now: Date = new Date()
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(
    locale,
    sameYear
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  );
}

export function isTaskOverdue(
  task: TaskEntityWithProperties,
  completed: boolean,
  now: Date = new Date()
): boolean {
  if (completed) return false;
  const due = getTaskDueDate(task);
  if (!due) return false;
  const dueMs = Date.parse(due);
  if (Number.isNaN(dueMs)) return false;
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  return dueMs < startOfToday;
}
