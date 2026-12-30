/**
 * Slot integrations for `rox.team-tasks`:
 * - `entity-row-badge` (additive, objectTypes: ["task"])
 * - `task-card` (exclusive, requires tasks.read)
 */
import { fireAndForget } from '@core/util/fireAndForget';
import type {
  ComponentProps,
  Host,
  ObjectRef,
  SessionSnapshot,
  SlotProps,
} from '@rox-one/extension-sdk';
import {
  Badge,
  Button,
  Card,
  CountBadge,
  toast,
  useHostData,
  useHostTranslate,
} from '@rox-one/extension-sdk/ui';
import { createEffect, createMemo, type JSX, on, Show } from 'solid-js';
import { resolvePresets } from '../core/delegate';
import { runStatusOf } from '../core/lifecycle';
import { runStore } from '../core/run-store';
import { isStarting, startFailure, startRun } from '../core/starts';

type SlotOrPanelProps = ComponentProps & {
  readonly slot?: string;
  readonly props?: { readonly target?: ObjectRef };
};

function targetTaskOf(input: SlotOrPanelProps): ObjectRef<'task'> | undefined {
  const candidate = input.props?.target ?? input.target;
  if (candidate?.type === 'task') {
    return candidate as ObjectRef<'task'>;
  }
  return undefined;
}

function statusOf(run: SessionSnapshot): string {
  return runStore.get()?.status[run.ref.id] ?? runStatusOf(run.status);
}

function badgeVariantForStatus(
  status: string
): 'success' | 'accent' | 'outline' | 'secondary' {
  if (status === 'completed') return 'success';
  if (status === 'working' || status === 'starting') return 'accent';
  if (status === 'failed') return 'outline';
  return 'secondary';
}

async function fetchLinkedRuns(
  host: Host,
  taskId: string | undefined
): Promise<SessionSnapshot[]> {
  if (!taskId || !host.permissions.has('sessions.read')) return [];
  const listFn = host.data?.sessions?.list;
  if (!listFn) return [];
  const runs = await listFn({ taskId, limit: 20 });
  return Array.isArray(runs) ? runs : [];
}

export function TaskRowBadgeSlot(
  props: SlotProps<'entity-row-badge'> | ComponentProps
): JSX.Element {
  const t = useHostTranslate(props.host);
  const task = () => targetTaskOf(props as SlotOrPanelProps);
  const runsState = useHostData(
    props.host,
    (host) => fetchLinkedRuns(host, task()?.id),
    () => task()?.id
  );
  const runs = createMemo(() => runsState.data() ?? []);
  const latestStatus = createMemo(() => {
    const first = runs()[0];
    return first ? statusOf(first) : undefined;
  });

  return (
    <Show when={runs().length > 0}>
      <span
        class="inline-flex items-center gap-1"
        data-testid="team-tasks-row-badge"
      >
        <Badge
          size="xs"
          variant={badgeVariantForStatus(latestStatus() ?? 'idle')}
        >
          {t(`status_${latestStatus() ?? 'idle'}`)}
        </Badge>
        <CountBadge count={runs().length} variant="neutral" />
      </span>
    </Show>
  );
}

export function TaskCardSlot(
  props: SlotProps<'task-card'> | ComponentProps
): JSX.Element {
  const t = useHostTranslate(props.host);
  const task = () => targetTaskOf(props as SlotOrPanelProps);
  const runsState = useHostData(
    props.host,
    (host) => fetchLinkedRuns(host, task()?.id),
    () => task()?.id
  );
  const runs = createMemo(() => runsState.data() ?? []);
  const latest = createMemo(() => runs()[0]);

  // A start from the menu or the panel can end while this card is shown.
  createEffect(
    on(
      () => isStarting(task()?.id),
      (now, before) => {
        if (before && !now)
          fireAndForget(runsState.refetch(), 'rox.team-tasks');
      }
    )
  );

  const handleQuickDelegate = async () => {
    const ref = task();
    if (!ref) return;
    try {
      const presets = await resolvePresets(props.host);
      const first = presets[0];
      if (!first) {
        toast.alert(t('error_preset_not_found'));
        return;
      }
      await startRun(props.host, ref, first.name, `card:${ref.id}`);
      toast.success(t('toast_delegated', { preset: first.name }));
    } catch (err) {
      if (props.host.context.signal.aborted) return;
      toast.failure(t(...startFailure(err)));
    }
  };

  return (
    <Show when={task()}>
      {(ref) => (
        <Card
          variant="filled"
          class="border-edge-muted bg-surface p-2.5"
          data-testid="team-tasks-card-slot"
        >
          <Card.Header class="gap-1 p-0">
            <div class="flex items-center justify-between gap-2">
              <span class="min-w-0 truncate text-sm font-medium text-ink">
                {ref().title || ref().id}
              </span>
              <CountBadge count={runs().length} variant="neutral" />
            </div>
          </Card.Header>
          <Card.Body class="flex flex-wrap items-center gap-1.5 p-0 pt-2 text-xs">
            <Show
              when={latest()}
              fallback={<span class="text-ink-muted">{t('panel_empty')}</span>}
            >
              {(run) => (
                <>
                  <Badge
                    size="xs"
                    variant={badgeVariantForStatus(statusOf(run()))}
                  >
                    {t('badge_run_latest', {
                      status: t(`status_${statusOf(run())}`),
                    })}
                  </Badge>
                  <Badge size="xs" variant="outline">
                    {t('badge_runs_count', { count: runs().length })}
                  </Badge>
                </>
              )}
            </Show>
            <Show when={isStarting(ref().id)}>
              <span class="text-ink-muted" role="status">
                {t('start_waiting')}
              </span>
            </Show>
          </Card.Body>
          <Card.Footer class="mt-2 flex items-center justify-end gap-1.5 border-t border-edge-divider p-0 pt-2">
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                fireAndForget(
                  props.host.ui.open('task-runs', ref()),
                  'rox.team-tasks'
                );
              }}
            >
              {t('action_open_runs')}
            </Button>
            <Button
              size="xs"
              variant="secondary"
              loading={isStarting(ref().id)}
              onClick={() => {
                fireAndForget(handleQuickDelegate(), 'rox.team-tasks');
              }}
            >
              {t('action_delegate_task')}
            </Button>
          </Card.Footer>
        </Card>
      )}
    </Show>
  );
}
