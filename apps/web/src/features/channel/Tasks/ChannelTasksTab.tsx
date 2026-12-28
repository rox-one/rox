import { formatLocale, t } from '@app/lib/i18n';
import { usePreference } from '@app/lib/preferences/use-preference';
import { attachmentSoupInput } from '@channel/Attachments/attachment-soup-input';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { TaskStatusIcon } from '@core/component/TaskStatusIcon';
import { toast } from '@core/component/Toast/Toast';
import { UserIcon } from '@core/component/UserIcon';
import { useChannel } from '@core/context/channels';
import { getDisplayName, tryRoxId } from '@core/user';
import { createTaskWithInitialSnapshot } from '@core/util/create';
import { fireAndForget } from '@core/util/fireAndForget';
import { buildSimpleEntityUrl } from '@core/util/url';
import {
  getTaskAssigneeIds,
  getTaskDueDate,
  getTaskStatus,
  type TaskEntityWithProperties,
} from '@entity';
import { isTaskCompleted } from '@entity/utils/task-properties';
import CalendarBlankIcon from '@icon/system/regular/calendar-blank.svg';
import CheckSquareIcon from '@icon/system/regular/check-square.svg';
import MagnifyingGlassIcon from '@icon/system/regular/magnifying-glass.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import { PROPERTY_OPTION_IDS } from '@property/identifiers';
import {
  type ChannelAttachmentsData,
  flattenAttachments,
  useChannelDocumentAttachmentsQuery,
} from '@queries/channel/channel-attachments';
import { queryReadyGate } from '@queries/gate';
import { useBulkSaveEntityPropertiesMutation } from '@queries/properties/entity';
import { useSoupItemsQuery } from '@queries/soup/items';
import { EntityType } from '@service-properties/generated/schemas/entityType';
import {
  Button,
  cn,
  EmptyStatePanel,
  InputGroup,
  Panel,
  Skeleton,
  Tabs,
} from '@ui';
import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import {
  appendLinkedTaskId,
  buildChannelTaskContent,
  CHANNEL_LINKED_TASKS_PREFERENCE_KEY,
  type ChannelTaskFilter,
  channelTasksSoupInput,
  countChannelTasks,
  filterChannelTasks,
  formatTaskDueLabel,
  getTaskStatusProperty,
  isTaskOverdue,
  linkedTasksSoupInput,
  mergeChannelTasks,
} from './core/channel-tasks';

export type ChannelTasksViewProps = {
  tasks: readonly TaskEntityWithProperties[];
  loading?: boolean;
  error?: boolean;
  isTaskDone?: (task: TaskEntityWithProperties) => boolean;
  canToggleTask?: (task: TaskEntityWithProperties) => boolean;
  renderAssignee?: (userId: string) => { name: string };
  onOpenTask: (task: TaskEntityWithProperties, event: MouseEvent) => void;
  onToggleComplete: (
    task: TaskEntityWithProperties,
    completed: boolean
  ) => void;
  onCreateTask: (title: string) => Promise<boolean>;
  onRetry?: () => void;
};

const MAX_VISIBLE_ASSIGNEES = 2;

function defaultAssigneeName(userId: string) {
  return { name: getDisplayName(tryRoxId(userId)) || userId };
}

/**
 * Presentational and interactive task list for a channel. Accepts explicit
 * callbacks so DOM behavior (search, filter tabs, create form, toggle, open)
 * can be exercised directly without mocking app hooks.
 */
export function ChannelTasksView(props: ChannelTasksViewProps) {
  const searchId = createUniqueId();
  const titleInputId = createUniqueId();
  const [filter, setFilter] = createSignal<ChannelTaskFilter>('all');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [creating, setCreating] = createSignal(false);
  const [draftTitle, setDraftTitle] = createSignal('');
  const [submitting, setSubmitting] = createSignal(false);
  const [createError, setCreateError] = createSignal<string>();

  const checkDone = (task: TaskEntityWithProperties) =>
    props.isTaskDone ? props.isTaskDone(task) : isTaskCompleted(task);
  const canToggle = (task: TaskEntityWithProperties) =>
    props.canToggleTask
      ? props.canToggleTask(task)
      : getTaskStatusProperty(task) !== undefined;
  const assigneeInfo = (userId: string) =>
    props.renderAssignee
      ? props.renderAssignee(userId)
      : defaultAssigneeName(userId);

  const counts = createMemo(() => countChannelTasks(props.tasks, checkDone));
  const filteredTasks = createMemo(() =>
    filterChannelTasks(props.tasks, filter(), searchQuery(), checkDone)
  );
  const tabOptions = createMemo(() => [
    {
      value: 'all' as const,
      label: t('channelView.tasksFilterAll'),
      count: counts().all,
    },
    {
      value: 'open' as const,
      label: t('channelView.tasksFilterOpen'),
      count: counts().open,
    },
    {
      value: 'completed' as const,
      label: t('channelView.tasksFilterCompleted'),
      count: counts().completed,
    },
  ]);

  const trimmedQuery = () => searchQuery().trim();

  const emptyTitle = () => {
    if (trimmedQuery()) {
      return t('channelView.tasksNoMatch', { query: trimmedQuery() });
    }
    if (filter() === 'open') return t('channelView.tasksEmptyOpen');
    if (filter() === 'completed') return t('channelView.tasksEmptyCompleted');
    return t('channelView.tasksEmpty');
  };

  const closeCreateForm = () => {
    setCreating(false);
    setDraftTitle('');
    setCreateError(undefined);
  };

  const submitCreate = async () => {
    if (submitting()) return;
    const title = draftTitle().trim();
    if (!title) {
      setCreateError(t('channelView.tasksCreateTitleRequired'));
      return;
    }
    setCreateError(undefined);
    setSubmitting(true);
    const created = await props.onCreateTask(title);
    setSubmitting(false);
    if (created) {
      closeCreateForm();
    } else {
      setCreateError(t('channelView.tasksCreateFailed'));
    }
  };

  return (
    <div class="relative flex h-full min-h-0 flex-1 justify-center overflow-hidden p-2 touch:pb-[calc(var(--mobile-content-inset-bottom,0px)+0.5rem)]">
      <div class="macro-message-width flex size-full min-h-0 flex-col gap-2">
        <Panel
          depth={2}
          class="flex min-h-0 flex-1 flex-col overflow-hidden text-ink"
        >
          <Panel.Header class="justify-between gap-2 px-6">
            <div class="flex items-center gap-2 text-sm font-semibold">
              <CheckSquareIcon
                class="size-4 shrink-0 text-ink-muted"
                aria-hidden="true"
              />
              <span>{t('channelView.tasks')}</span>
            </div>
            <Show when={!creating()}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCreating(true)}
              >
                <PlusIcon class="size-3.5" aria-hidden="true" />
                {t('channelView.createTask')}
              </Button>
            </Show>
          </Panel.Header>

          <Panel.Toolbar class="h-auto flex-col items-stretch gap-3 border-edge-muted px-6 py-3">
            <Show when={creating()}>
              <form
                class="flex flex-col gap-2 rounded-lg border border-edge-muted bg-surface p-2.5"
                aria-busy={submitting()}
                novalidate
                onSubmit={(event) => {
                  event.preventDefault();
                  fireAndForget(submitCreate(), 'channel-tasks.create');
                }}
              >
                <label for={titleInputId} class="sr-only">
                  {t('channelView.tasksCreateTitleLabel')}
                </label>
                <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <InputGroup size="md" class="min-w-0 flex-1">
                    <InputGroup.Input
                      id={titleInputId}
                      type="text"
                      value={draftTitle()}
                      onInput={(event) => {
                        setDraftTitle(event.currentTarget.value);
                        if (createError()) setCreateError(undefined);
                      }}
                      placeholder={t('channelView.tasksCreatePlaceholder')}
                      aria-invalid={createError() ? 'true' : undefined}
                      aria-describedby={
                        createError() ? `${titleInputId}-error` : undefined
                      }
                      disabled={submitting()}
                      autofocus
                    />
                  </InputGroup>
                  <div class="flex shrink-0 items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={submitting()}
                      onClick={closeCreateForm}
                    >
                      {t('channelView.tasksCreateCancel')}
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={submitting()}
                    >
                      {t('channelView.tasksCreateSubmit')}
                    </Button>
                  </div>
                </div>
                <Show when={createError()}>
                  {(message) => (
                    <p
                      id={`${titleInputId}-error`}
                      role="alert"
                      class="text-xs text-failure"
                    >
                      {message()}
                    </p>
                  )}
                </Show>
              </form>
            </Show>

            <search class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div class="min-w-0 flex-1">
                <label for={searchId} class="sr-only">
                  {t('channelView.tasksSearchLabel')}
                </label>
                <InputGroup size="md" variant="outline" class="rounded-full">
                  <InputGroup.Addon>
                    <MagnifyingGlassIcon aria-hidden="true" />
                  </InputGroup.Addon>
                  <InputGroup.Input
                    id={searchId}
                    type="search"
                    value={searchQuery()}
                    onInput={(event) =>
                      setSearchQuery(event.currentTarget.value)
                    }
                    placeholder={t('channelView.tasksSearchPlaceholder')}
                  />
                  <InputGroup.Addon align="inline-end">
                    <InputGroup.ClearButton />
                  </InputGroup.Addon>
                </InputGroup>
              </div>
              <Tabs
                aria-label={t('channelView.tasksFilterLabel')}
                size="sm"
                class="shrink-0"
                options={tabOptions()}
                value={filter()}
                onChange={setFilter}
              />
            </search>
          </Panel.Toolbar>

          <Panel.Body scroll class="min-h-0 flex-1">
            <Show
              when={!props.loading || props.tasks.length > 0}
              fallback={
                <Skeleton.List
                  label={t('channelView.loadingTasks')}
                  variant="entity"
                  count={6}
                  class="p-2"
                />
              }
            >
              <Show
                when={!props.error || props.tasks.length > 0}
                fallback={
                  <div class="flex flex-col items-center justify-center gap-3 p-8 text-sm text-ink-muted">
                    <span>{t('channelView.tasksLoadFailed')}</span>
                    <Show when={props.onRetry}>
                      {(retry) => (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={retry()}
                        >
                          {t('common.tryAgain')}
                        </Button>
                      )}
                    </Show>
                  </div>
                }
              >
                <Show
                  when={filteredTasks().length > 0}
                  fallback={
                    <EmptyStatePanel
                      title={emptyTitle()}
                      description={
                        trimmedQuery()
                          ? undefined
                          : t('channelView.tasksEmptyHint')
                      }
                    />
                  }
                >
                  <ul class="divide-y divide-edge-divider">
                    <For each={filteredTasks()}>
                      {(task) => {
                        const completed = () => checkDone(task);
                        const due = () => getTaskDueDate(task);
                        const overdue = () => isTaskOverdue(task, completed());
                        const assignees = () => getTaskAssigneeIds(task);
                        const visibleAssignees = () =>
                          assignees().slice(0, MAX_VISIBLE_ASSIGNEES);
                        const extraAssignees = () =>
                          Math.max(
                            0,
                            assignees().length - MAX_VISIBLE_ASSIGNEES
                          );
                        const toggleLabel = () =>
                          completed()
                            ? t('channelView.tasksMarkOpen', {
                                name: task.name,
                              })
                            : t('channelView.tasksMarkComplete', {
                                name: task.name,
                              });
                        return (
                          <li class="flex min-w-0 items-center gap-2.5 px-6 py-2.5 transition-colors hover:bg-hover/60">
                            <button
                              type="button"
                              aria-pressed={completed()}
                              aria-label={toggleLabel()}
                              disabled={!canToggle(task)}
                              class="flex size-6 shrink-0 items-center justify-center rounded-full text-ink-muted outline-none hover:bg-active focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                              onClick={() =>
                                props.onToggleComplete(task, !completed())
                              }
                            >
                              <TaskStatusIcon
                                status={getTaskStatus(task)}
                                completed={completed()}
                                size="sm"
                                badgeSize="sm"
                                decorative
                              />
                            </button>
                            <button
                              type="button"
                              class={cn(
                                'min-w-0 flex-1 truncate rounded-sm text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent',
                                completed()
                                  ? 'text-ink-muted line-through'
                                  : 'text-ink'
                              )}
                              onClick={(event) => props.onOpenTask(task, event)}
                            >
                              {task.name || t('common.untitled')}
                            </button>
                            <div class="flex shrink-0 items-center gap-2">
                              <Show when={due()}>
                                {(dueIso) => (
                                  <span
                                    class={cn(
                                      'inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs tabular-nums',
                                      overdue()
                                        ? 'text-failure'
                                        : 'text-ink-muted'
                                    )}
                                    title={
                                      overdue()
                                        ? t('channelView.tasksOverdue')
                                        : undefined
                                    }
                                  >
                                    <CalendarBlankIcon
                                      class="size-3 shrink-0"
                                      aria-hidden="true"
                                    />
                                    {formatTaskDueLabel(
                                      dueIso(),
                                      formatLocale()
                                    )}
                                  </span>
                                )}
                              </Show>
                              <Show when={visibleAssignees().length > 0}>
                                <div class="flex items-center gap-1">
                                  <For each={visibleAssignees()}>
                                    {(userId) => {
                                      const info = () => assigneeInfo(userId);
                                      return (
                                        <span class="inline-flex max-w-28 items-center gap-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-xs text-ink-muted">
                                          <Show when={!props.renderAssignee}>
                                            <UserIcon
                                              id={userId}
                                              class="size-4 shrink-0"
                                            />
                                          </Show>
                                          <span class="truncate">
                                            {info().name}
                                          </span>
                                        </span>
                                      );
                                    }}
                                  </For>
                                  <Show when={extraAssignees() > 0}>
                                    <span class="rounded-full bg-surface-2 px-1.5 py-0.5 text-xs text-ink-muted tabular-nums">
                                      {t('channelView.tasksAssigneesMore', {
                                        count: extraAssignees(),
                                      })}
                                    </span>
                                  </Show>
                                </div>
                              </Show>
                            </div>
                          </li>
                        );
                      }}
                    </For>
                  </ul>
                </Show>
              </Show>
            </Show>
          </Panel.Body>
        </Panel>
      </div>
    </div>
  );
}

/**
 * Consolidated Tasks tab inside a channel: merges tasks attached in messages,
 * loaded Soup tasks referencing the channel, and locally linked/created tasks.
 */
export function ChannelTasksTab(props: { channelId: string }) {
  const channel = useChannel(props.channelId);
  const { openWithSplit } = useSplitLayout();
  const saveProperties = useBulkSaveEntityPropertiesMutation();
  const [linkedByChannel, setLinkedByChannel] = usePreference<
    Record<string, string[]>
  >(CHANNEL_LINKED_TASKS_PREFERENCE_KEY, { default: {} });
  const [optimisticTasksByChannel, setOptimisticTasksByChannel] = createSignal<
    Record<string, TaskEntityWithProperties[]>
  >({});
  const [optimisticCompletion, setOptimisticCompletion] = createSignal<
    Record<string, boolean>
  >({});

  const attachmentsQuery = useChannelDocumentAttachmentsQuery(
    () => props.channelId
  );
  const documentAttachments = createMemo(() =>
    flattenAttachments(
      queryReadyGate(attachmentsQuery)
        ? (attachmentsQuery.data as ChannelAttachmentsData)
        : undefined
    )
  );
  const hasSoupAttachments = () =>
    documentAttachments().some((item) => item.entity_type !== 'initiative');
  const attachedSoupQuery = useSoupItemsQuery(() =>
    hasSoupAttachments()
      ? attachmentSoupInput(documentAttachments())
      : undefined
  );

  const referencedTasksQuery = useSoupItemsQuery(() => channelTasksSoupInput());

  const linkedIds = createMemo(() => {
    const saved = linkedByChannel()[props.channelId] ?? [];
    const attachedTaskIds = documentAttachments()
      .filter((item) => item.entity_type === 'task')
      .map((item) => item.entity_id);
    return [...new Set([...saved, ...attachedTaskIds])];
  });
  const linkedTasksQuery = useSoupItemsQuery(() =>
    linkedTasksSoupInput(linkedIds())
  );

  const tasks = createMemo(() => {
    const attached =
      hasSoupAttachments() && !attachedSoupQuery.isPlaceholderData
        ? (attachedSoupQuery.data?.entities ?? [])
        : [];
    const referenced = referencedTasksQuery.data?.entities ?? [];
    const linked =
      linkedIds().length > 0 && !linkedTasksQuery.isPlaceholderData
        ? (linkedTasksQuery.data?.entities ?? [])
        : [];
    const optimistic = optimisticTasksByChannel()[props.channelId] ?? [];
    return mergeChannelTasks(
      {
        attached,
        referenced,
        linked: [...linked, ...optimistic],
      },
      props.channelId
    );
  });

  const isTaskDone = (task: TaskEntityWithProperties) => {
    const override = optimisticCompletion()[task.id];
    return override !== undefined ? override : isTaskCompleted(task);
  };

  const handleOpenTask = (
    task: TaskEntityWithProperties,
    event: MouseEvent
  ) => {
    openWithSplit(
      { type: 'task', id: task.id },
      { activate: true, preferNewSplit: event.shiftKey }
    );
  };

  const toggleTaskComplete = async (
    task: TaskEntityWithProperties,
    completed: boolean
  ) => {
    const property = getTaskStatusProperty(task);
    if (!property) return;
    const previous = optimisticCompletion()[task.id];
    setOptimisticCompletion((map) => ({ ...map, [task.id]: completed }));
    try {
      await saveProperties.mutateAsync({
        properties: [
          {
            entityId: task.id,
            entityType: EntityType.TASK,
            property,
            apiValues: {
              valueType: 'SELECT_STRING',
              values: [
                completed
                  ? PROPERTY_OPTION_IDS.STATUS.COMPLETED
                  : PROPERTY_OPTION_IDS.STATUS.NOT_STARTED,
              ],
            },
          },
        ],
      });
    } catch {
      setOptimisticCompletion((map) => {
        const next = { ...map };
        if (previous === undefined) delete next[task.id];
        else next[task.id] = previous;
        return next;
      });
      toast.failure(t('channelView.tasksToggleFailed'));
    }
  };

  const handleToggleComplete = (
    task: TaskEntityWithProperties,
    completed: boolean
  ) => {
    fireAndForget(toggleTaskComplete(task, completed), 'channel-tasks.toggle');
  };

  const handleCreateTask = async (title: string): Promise<boolean> => {
    const currentChannel = channel();
    const channelUrl = buildSimpleEntityUrl({
      type: 'channel',
      id: props.channelId,
    });
    const content = buildChannelTaskContent({
      channelId: props.channelId,
      channelName: currentChannel?.name ?? undefined,
      channelUrl,
      prefix: t('channelView.tasksFromChannel'),
    });
    const created = await createTaskWithInitialSnapshot({
      title,
      content,
      shareWithTeam: currentChannel?.channelType === 'team' ? true : undefined,
      source: 'channel_tasks_tab',
    });
    if (!created) return false;

    const nowIso = new Date().toISOString();
    const placeholder: TaskEntityWithProperties = {
      id: created.documentId,
      type: 'document',
      name: title,
      ownerId: '',
      fileType: 'md',
      subType: { type: 'task', is_completed: false },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setLinkedByChannel((all) =>
      appendLinkedTaskId(all, props.channelId, created.documentId)
    );
    setOptimisticTasksByChannel((all) => ({
      ...all,
      [props.channelId]: [...(all[props.channelId] ?? []), placeholder],
    }));
    return true;
  };

  const loading = () =>
    attachmentsQuery.isPending ||
    (hasSoupAttachments() && attachedSoupQuery.isPending) ||
    referencedTasksQuery.isPending ||
    (linkedIds().length > 0 && linkedTasksQuery.isPending);

  const hasError = () =>
    !!attachmentsQuery.error &&
    !!referencedTasksQuery.error &&
    (linkedIds().length === 0 || !!linkedTasksQuery.error);

  const retry = () => {
    fireAndForget(attachmentsQuery.refetch(), 'channel-tasks.retry');
    fireAndForget(referencedTasksQuery.refresh(), 'channel-tasks.retry');
    if (linkedIds().length > 0) {
      fireAndForget(linkedTasksQuery.refresh(), 'channel-tasks.retry');
    }
  };

  return (
    <ChannelTasksView
      tasks={tasks()}
      loading={loading()}
      error={hasError()}
      isTaskDone={isTaskDone}
      onOpenTask={handleOpenTask}
      onToggleComplete={handleToggleComplete}
      onCreateTask={handleCreateTask}
      onRetry={retry}
    />
  );
}
