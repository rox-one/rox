import { t } from '@app/lib/i18n';
import {
  resolveTaskStatusId,
  TaskStatusIcon,
} from '@core/component/TaskStatusIcon';
import { popMark } from '@ui/motion/effects';
import { createEffect, Match, on, Switch } from 'solid-js';
import type { PropertySaveFn } from '../core/context';
import { isOpenStatus } from '../core/task-dependencies';
import { PropertyEmptyIcon } from '../extractors/PropertyEmpty';
import { PROPERTY_OPTION_IDS, SYSTEM_PROPERTY_IDS } from '../identifiers';
import { Property } from '../property';
import type { Property as PropertyValue } from '../types';
import type { TaskStatus } from '../utils/task-status';
import { getSelectedTaskStatus, hasValue } from '../utils/typeGuards';
import { TaskDependencyHoverCard } from '../views/task-dependency-hover-card';

/** Shared leading Status/Priority editor for task and project rows. */
export function PropertyIconControl(props: {
  property: PropertyValue;
  canEdit: boolean;
  onSave: PropertySaveFn;
  completed?: boolean;
  blocked?: boolean;
  taskId?: string;
}) {
  const isStatus = () =>
    props.property.propertyDefinitionId === SYSTEM_PROPERTY_IDS.STATUS;
  const isDone = (status: TaskStatus | undefined) =>
    resolveTaskStatusId(status, props.completed) ===
    PROPERTY_OPTION_IDS.STATUS.COMPLETED;
  return (
    <Property.Root
      property={props.property}
      class="shrink-0"
      canEdit={props.canEdit}
      onSave={props.onSave}
    >
      {(shown) => {
        const status = () => getSelectedTaskStatus(shown());
        let mark: HTMLSpanElement | undefined;
        // Only this task turning done is news, not a row that now shows another.
        createEffect(
          on(
            [() => props.taskId, () => isStatus() && isDone(status())],
            ([taskId, done], previous) => {
              const [previousId, wasDone] = previous ?? [];
              if (mark && done && !wasDone && taskId === previousId)
                popMark(mark);
            },
            { defer: true }
          )
        );
        return (
          <>
            <Property.Tooltip property={shown()}>
              <Property.Pill
                aria-label={
                  isStatus()
                    ? t('common.changeStatus')
                    : t('common.changePriority')
                }
                data-blocks-navigation
                stopPropagation={props.canEdit}
                class="flex size-6 shrink-0 items-center justify-center rounded-full border-0 touch:size-9"
              >
                <Switch>
                  <Match when={isStatus()}>
                    <TaskDependencyHoverCard
                      taskId={props.taskId ?? ''}
                      disabled={
                        !props.blocked ||
                        !isOpenStatus(
                          resolveTaskStatusId(status(), props.completed)
                        )
                      }
                      class="size-4"
                    >
                      <span ref={mark} class="block size-full">
                        <TaskStatusIcon
                          status={status()}
                          completed={props.completed ?? false}
                          blocked={props.blocked}
                          size="fill"
                          badgeSize="md"
                          decorative
                        />
                      </span>
                    </TaskDependencyHoverCard>
                  </Match>
                  <Match when={hasValue(shown())}>
                    <Property.Icon
                      property={shown()}
                      class="size-4 shrink-0 mobile:size-5"
                    />
                  </Match>
                  <Match when={true}>
                    <PropertyEmptyIcon
                      propertyDefinitionId={props.property.propertyDefinitionId}
                      class="size-4 shrink-0 text-ink-extra-muted mobile:size-5"
                    />
                  </Match>
                </Switch>
              </Property.Pill>
            </Property.Tooltip>
            <Property.PopoverEditor
              taskId={isStatus() ? props.taskId : undefined}
            />
          </>
        );
      }}
    </Property.Root>
  );
}
