import type {
  SoupItemFieldsFragment,
  SoupPropertyFieldsFragment,
} from '../../../src/lib/service-clients/service-storage/graphql/generated/graphql';

const STATUS = '00000001-0000-0000-0000-000000000002';
const ASSIGNEES = '00000001-0000-0000-0000-000000000001';
const DUE_DATE = '00000001-0000-0000-0000-000000000004';
const OPEN = '00000001-0000-0000-0002-000000000001';
const COMPLETED = '00000001-0000-0000-0002-000000000004';

export type StubTask = {
  id: string;
  title: string;
  /** An instant; with `timed` the task is due at that minute. */
  due?: string;
  timed?: boolean;
  completed?: boolean;
  updatedAt: string;
};

const property = (
  propertyDefinitionId: string,
  dataType: SoupPropertyFieldsFragment['dataType'],
  value: SoupPropertyFieldsFragment['value']
): SoupPropertyFieldsFragment => ({
  id: `${propertyDefinitionId}-value`,
  propertyDefinitionId,
  displayName: dataType,
  dataType,
  isMultiSelect: dataType === 'ENTITY',
  specificEntityType: null,
  isSystem: true,
  isMetadata: false,
  value,
});

/** A task of the viewer, as the server lists it. */
export const task = (viewer: string, stub: StubTask) =>
  ({
    __typename: 'GraphqlSoupDocument',
    id: stub.id,
    entityType: 'DOCUMENT',
    displayName: stub.title,
    documentName: stub.title,
    ownerId: viewer,
    ownerType: 'USER',
    createdAt: stub.updatedAt,
    updatedAt: stub.updatedAt,
    fileType: 'md',
    projectId: null,
    viewedAt: null,
    deletedAt: null,
    subType: {
      __typename: 'GraphqlTaskSubType',
      isCompleted: stub.completed ?? false,
    },
    properties: [
      property(STATUS, 'SELECT_STRING', {
        __typename: 'GraphqlSelectOptionPropertyValue',
        optionIds: [stub.completed ? COMPLETED : OPEN],
        selectedOptions: null,
      }),
      property(ASSIGNEES, 'ENTITY', {
        __typename: 'GraphqlEntityReferencePropertyValue',
        references: [
          { entityId: viewer, entityType: 'USER', specificMessageId: null },
        ],
      }),
      ...(stub.due
        ? [
            property(DUE_DATE, 'DATE', {
              __typename: 'GraphqlDatePropertyValue',
              dateValue: stub.due,
              dateHasTime: stub.timed ?? false,
            }),
          ]
        : []),
    ],
    notifications: [],
    blockerTasks: [],
    taskDependencies: null,
    dependentTasks: [],
    isFavorited: false,
    frecencyScore: 0,
  }) satisfies Partial<SoupItemFieldsFragment> & Record<string, unknown>;
