import { type TranslationKey, t } from '@app/lib/i18n';
import { TASK_PRIORITY_OPTIONS } from '@entity/utils/task-properties';
import { SYSTEM_PROPERTY_IDS } from '@property/constants';
import type { SoupProperty } from '@service-storage/generated/schemas';
import { match } from 'ts-pattern';
import { type GroupByField, type GroupMeta, NOT_SET_GROUP_KEY } from './types';

const DATE_GROUP_BUCKETS = [
  ['today', 'appMessages.group_today'],
  ['yesterday', 'appMessages.group_yesterday'],
  ['this_week', 'appMessages.group_this_week'],
  ['last_week', 'appMessages.group_last_week'],
  ['this_month', 'appMessages.group_this_month'],
  ['last_month', 'appMessages.group_last_month'],
  ['older', 'appMessages.group_older'],
] as const;

const ENTITY_TYPE_META: Record<
  string,
  { label: TranslationKey; displayOrder: number }
> = {
  document: { label: 'uiControls.groupDocuments', displayOrder: 0 },
  email: { label: 'uiControls.groupEmails', displayOrder: 1 },
  channel: { label: 'uiControls.groupMessages', displayOrder: 2 },
  chat: { label: 'uiControls.groupChats', displayOrder: 3 },
  project: { label: 'uiControls.groupProjects', displayOrder: 4 },
  call: { label: 'uiControls.groupCalls', displayOrder: 5 },
};

const OTHER_TYPE_META: (typeof ENTITY_TYPE_META)[string] = {
  label: 'uiControls.groupOther',
  displayOrder: 6,
};

export type ResolvedGroupMeta = Pick<
  GroupMeta,
  'key' | 'label' | 'displayOrder'
>;

export function resolveGroupMetaForKey(
  groupBy: GroupByField | undefined,
  key: string,
  /** The first row's properties, for a property group (`graphqlSoupRecordProperties`). */
  properties?: readonly SoupProperty[]
): ResolvedGroupMeta | undefined {
  if (!groupBy) return;

  return match(groupBy)
    .with({ type: 'entity_type' }, () => {
      const meta = ENTITY_TYPE_META[key] ?? OTHER_TYPE_META;

      return { key, label: t(meta.label), displayOrder: meta.displayOrder };
    })
    .with({ type: 'project' }, () => {
      if (key === NOT_SET_GROUP_KEY) {
        return {
          key,
          label: t('appMessages.nameNoProject'),
          displayOrder: Number.MAX_SAFE_INTEGER,
        };
      }

      return;
    })
    .with({ type: 'property' }, (propertyGroupBy) => {
      if (propertyGroupBy.bucketing) {
        const { ranges, missingValueBucketKey } = propertyGroupBy.bucketing;
        const order = ranges.findIndex((range) => range.key === key);
        if (order === -1 && key !== missingValueBucketKey) return;
        return {
          key,
          label: key,
          displayOrder: order === -1 ? ranges.length : order,
        };
      }
      if (key === NOT_SET_GROUP_KEY) {
        return {
          key,
          label: t('appMessages.nameNotSet'),
          displayOrder: Number.MAX_SAFE_INTEGER,
        };
      }

      const propertyValueType = properties?.find(
        (property) =>
          property.definition?.id === propertyGroupBy.propertyDefinitionId
      )?.value?.type;

      if (propertyValueType === 'SelectOption') {
        return {
          key,
          label: key,
          displayOrder: null,
        };
      }

      return;
    })
    .with({ type: 'date' }, () => {
      const displayOrder = DATE_GROUP_BUCKETS.findIndex(
        ([bucketKey]) => bucketKey === key
      );
      if (displayOrder === -1) return;
      return {
        key,
        label: t(DATE_GROUP_BUCKETS[displayOrder][1]),
        displayOrder,
      };
    })
    .exhaustive(() => undefined);
}

const PRIORITY_GROUP_ORDER: readonly string[] = TASK_PRIORITY_OPTIONS.map(
  (option) => option.value
);

function keyRank(order: readonly string[], key: string): number {
  const i = order.indexOf(key);
  return i === -1 ? order.length : i;
}

function defaultOrder(a: GroupMeta, b: GroupMeta): number {
  if (a.displayOrder === null && b.displayOrder === null) return 0;
  if (a.displayOrder === null) return 1;
  if (b.displayOrder === null) return -1;
  return a.displayOrder - b.displayOrder;
}

/** Returns the stable display ordering used by grouped Soup parent results. */
export function makeGroupComparator(
  groupBy: GroupByField | undefined
): (a: GroupMeta, b: GroupMeta) => number {
  if (groupBy?.type === 'property') {
    if (groupBy.bucketing) {
      const { ranges, missingValueBucketKey } = groupBy.bucketing;
      const order = [
        ...ranges.map((range) => range.key),
        missingValueBucketKey,
      ];
      return (a, b) => keyRank(order, a.key) - keyRank(order, b.key);
    }
    if (
      groupBy.propertyDefinitionId === SYSTEM_PROPERTY_IDS.ASSIGNEES ||
      groupBy.propertyDefinitionId === SYSTEM_PROPERTY_IDS.PROJECT
    ) {
      return notSetLastByLabel;
    }
    return (a, b) => {
      const aNotSet = a.key === NOT_SET_GROUP_KEY;
      const bNotSet = b.key === NOT_SET_GROUP_KEY;
      if (aNotSet && bNotSet) return 0;
      if (aNotSet) return 1;
      if (bNotSet) return -1;
      if (groupBy.propertyDefinitionId === SYSTEM_PROPERTY_IDS.PRIORITY) {
        const priority =
          keyRank(PRIORITY_GROUP_ORDER, a.key) -
          keyRank(PRIORITY_GROUP_ORDER, b.key);
        if (priority !== 0) return priority;
      }
      // Server metadata uses the definition's option display_order, also used by item sorting.
      return defaultOrder(a, b);
    };
  }
  if (groupBy?.type === 'project') return notSetLastByLabel;
  return defaultOrder;
}

/** People and projects sort by name; the unassigned group closes the list. */
function notSetLastByLabel(a: GroupMeta, b: GroupMeta): number {
  const aNotSet = a.key === NOT_SET_GROUP_KEY;
  const bNotSet = b.key === NOT_SET_GROUP_KEY;
  if (aNotSet && bNotSet) return 0;
  if (aNotSet) return 1;
  if (bNotSet) return -1;
  return a.label.localeCompare(b.label);
}
