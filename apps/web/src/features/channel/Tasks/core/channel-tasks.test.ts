import type { DocumentEntity, TaskEntityWithProperties } from '@entity';
import {
  PROPERTY_OPTION_IDS,
  SYSTEM_PROPERTY_IDS,
} from '@property/identifiers';
import { describe, expect, it } from 'vitest';
import {
  appendLinkedTaskId,
  buildChannelTaskContent,
  channelTasksSoupInput,
  countChannelTasks,
  filterChannelTasks,
  formatTaskDueLabel,
  isTaskOverdue,
  linkedTasksSoupInput,
  mergeChannelTasks,
  taskReferencesChannel,
} from './channel-tasks';

const CHANNEL_ID = '00000000-0000-4000-8000-0000000000aa';
const OTHER_CHANNEL_ID = '00000000-0000-4000-8000-0000000000bb';

function makeTask(
  id: string,
  name: string,
  overrides: Partial<TaskEntityWithProperties> = {}
): TaskEntityWithProperties {
  return {
    id,
    type: 'document',
    name,
    ownerId: 'owner-1',
    fileType: 'md',
    subType: { type: 'task', is_completed: false },
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function withEntityRef(
  task: TaskEntityWithProperties,
  definitionId: string,
  entityId: string
): TaskEntityWithProperties {
  return {
    ...task,
    properties: [
      ...(task.properties ?? []),
      {
        id: `prop-${definitionId}`,
        definition: {
          id: definitionId,
          display_name: 'Channel',
          data_type: 'ENTITY',
          is_multi_select: true,
          specific_entity_type: 'CHANNEL',
          is_system: false,
          is_metadata: false,
          owner: { scope: 'team', team_id: 'team-1' },
          created_at: '',
          updated_at: '',
        },
        value: {
          type: 'EntityReference',
          value: [{ entity_type: 'CHANNEL', entity_id: entityId }],
        },
      },
    ],
  };
}

function withStatus(
  task: TaskEntityWithProperties,
  optionId: string
): TaskEntityWithProperties {
  return {
    ...task,
    properties: [
      ...(task.properties ?? []),
      {
        id: `prop-status-${task.id}`,
        definition: {
          id: SYSTEM_PROPERTY_IDS.STATUS,
          display_name: 'Status',
          data_type: 'SELECT_STRING',
          is_multi_select: false,
          specific_entity_type: null,
          is_system: true,
          is_metadata: false,
          owner: { scope: 'system' },
          created_at: '',
          updated_at: '',
        },
        value: {
          type: 'SelectOption',
          value: [optionId],
        },
      },
    ],
  };
}

describe('channel tasks core', () => {
  it('detects tasks referencing the channel via any entity reference property', () => {
    const linked = withEntityRef(
      makeTask('t1', 'Follow up'),
      '00000001-0000-0000-0000-000000000099',
      CHANNEL_ID
    );
    const other = withEntityRef(
      makeTask('t2', 'Other channel'),
      '00000001-0000-0000-0000-000000000099',
      OTHER_CHANNEL_ID
    );
    expect(taskReferencesChannel(linked, CHANNEL_ID)).toBe(true);
    expect(taskReferencesChannel(other, CHANNEL_ID)).toBe(false);
    expect(taskReferencesChannel(makeTask('t3', 'Plain'), CHANNEL_ID)).toBe(
      false
    );
  });

  it('merges attached, referenced, and linked tasks without duplicates and ignores non-tasks', () => {
    const doc: DocumentEntity = {
      id: 'doc-1',
      type: 'document',
      name: 'Notes',
      ownerId: 'owner-1',
      fileType: 'md',
    };
    const attachedLight = makeTask('t1', 'Ship feature', {
      updatedAt: '2026-12-01T10:00:00.000Z',
    });
    const referencedRich = withEntityRef(
      makeTask('t1', 'Ship feature', {
        updatedAt: '2026-12-02T10:00:00.000Z',
      }),
      '00000001-0000-0000-0000-000000000099',
      CHANNEL_ID
    );
    const unrelatedRef = withEntityRef(
      makeTask('t2', 'Wrong channel'),
      '00000001-0000-0000-0000-000000000099',
      OTHER_CHANNEL_ID
    );
    const done = withStatus(
      makeTask('t3', 'Done task', {
        subType: { type: 'task', is_completed: true },
        updatedAt: '2026-12-10T10:00:00.000Z',
      }),
      PROPERTY_OPTION_IDS.STATUS.COMPLETED
    );

    const merged = mergeChannelTasks(
      {
        attached: [doc, attachedLight],
        referenced: [referencedRich, unrelatedRef],
        linked: [done],
      },
      CHANNEL_ID
    );

    expect(merged.map((task) => task.id)).toEqual(['t1', 't3']);
    expect(merged[0]?.properties?.length).toBe(1);
  });

  it('counts and filters tasks by completion state and search query', () => {
    const openTask = makeTask('t1', 'Prepare release notes');
    const doneTask = makeTask('t2', 'Fix release bug', {
      subType: { type: 'task', is_completed: true },
    });
    const list = [openTask, doneTask];

    expect(countChannelTasks(list)).toEqual({ all: 2, open: 1, completed: 1 });
    expect(filterChannelTasks(list, 'all', '')).toHaveLength(2);
    expect(filterChannelTasks(list, 'open', '')).toEqual([openTask]);
    expect(filterChannelTasks(list, 'completed', '')).toEqual([doneTask]);
    expect(filterChannelTasks(list, 'all', '  BUG ')).toEqual([doneTask]);
    expect(filterChannelTasks(list, 'open', 'bug')).toEqual([]);
  });

  it('appends linked task IDs idempotently without mutating the map', () => {
    const initial = { [CHANNEL_ID]: ['t1'] };
    const updated = appendLinkedTaskId(initial, CHANNEL_ID, 't2');
    expect(updated[CHANNEL_ID]).toEqual(['t1', 't2']);
    expect(initial[CHANNEL_ID]).toEqual(['t1']);
    expect(appendLinkedTaskId(updated, CHANNEL_ID, 't2')).toBe(updated);
  });

  it('builds bounded Soup query inputs and markdown back-links', () => {
    expect(linkedTasksSoupInput([])).toBeUndefined();
    const linkedInput = linkedTasksSoupInput(['t1', 't1', '  ', 't2']);
    expect(linkedInput?.limit).toBe(2);
    expect(channelTasksSoupInput().limit).toBe(100);
    expect(
      buildChannelTaskContent({
        channelId: CHANNEL_ID,
        channelName: 'General [Team]',
        channelUrl: `https://rox.one/app/channel/${CHANNEL_ID}`,
        prefix: 'Канал:',
      })
    ).toBe(`Канал: [General Team](https://rox.one/app/channel/${CHANNEL_ID})`);
  });

  it('flags overdue open tasks and formats due labels', () => {
    const now = new Date('2026-12-28T12:00:00.000Z');
    const overdue = makeTask('t1', 'Late', {
      properties: [
        {
          id: 'p-due',
          definition: {
            id: SYSTEM_PROPERTY_IDS.DUE_DATE,
            display_name: 'Due Date',
            data_type: 'DATE',
            is_multi_select: false,
            specific_entity_type: null,
            is_system: true,
            is_metadata: false,
            owner: { scope: 'system' },
            created_at: '',
            updated_at: '',
          },
          value: {
            type: 'Date',
            value: '2026-12-20',
            has_time: false,
          },
        },
      ],
    });
    expect(isTaskOverdue(overdue, false, now)).toBe(true);
    expect(isTaskOverdue(overdue, true, now)).toBe(false);
    expect(formatTaskDueLabel('2026-12-20T00:00:00.000Z', 'en-US', now)).toBe(
      'Dec 20'
    );
  });
});
