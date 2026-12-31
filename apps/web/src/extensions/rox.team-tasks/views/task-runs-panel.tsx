/** Side panel on a task: start linked session, live status, open beside, unlink. */
import { fireAndForget } from '@core/util/fireAndForget';
import type {
  ComponentProps,
  ObjectRef,
  SessionSnapshot,
} from '@rox-one/extension-sdk';
import {
  Badge,
  Button,
  Card,
  CountBadge,
  EmptyStatePanel,
  Panel,
  Select,
  Spinner,
  toast,
  useHostData,
  useHostStorage,
  useHostTranslate,
  useTargetObject,
} from '@rox-one/extension-sdk/ui';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  on,
  Show,
} from 'solid-js';
import {
  type DelegationPreset,
  normalizePresets,
  PRESETS_STORAGE_KEY,
  presetsOf,
} from '../core/delegate';
import { teamTasksHost } from '../core/host-ports';
import { runStatusOf } from '../core/lifecycle';
import { runStore } from '../core/run-store';
import { isStarting, startFailure, startRun } from '../core/starts';

function statusBadgeVariant(
  status: string
): 'success' | 'accent' | 'outline' | 'secondary' {
  if (status === 'completed') return 'success';
  if (status === 'working' || status === 'starting') return 'accent';
  if (status === 'failed') return 'outline';
  return 'secondary';
}

export function TaskRunsPanel(props: ComponentProps): JSX.Element {
  const t = useHostTranslate(props.host);
  const target = useTargetObject<'task'>(
    props.target?.type === 'task'
      ? (props.target as ObjectRef<'task'>)
      : undefined
  );
  const taskId = () => target.id();

  const storedPresets = useHostStorage<DelegationPreset[]>(
    props.host,
    PRESETS_STORAGE_KEY
  );
  const presets = createMemo<DelegationPreset[]>(() => {
    const stored = storedPresets.value();
    if (stored !== undefined) return normalizePresets(stored);
    return presetsOf(props.host);
  });

  const [selectedPresetName, setSelectedPresetName] = createSignal<string>('');
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [pendingDetachId, setPendingDetachId] = createSignal<string | null>(
    null
  );

  const activePreset = createMemo(() => {
    const list = presets();
    const chosen = selectedPresetName();
    return list.find((p) => p.name === chosen) ?? list[0];
  });

  const runsState = useHostData<SessionSnapshot[]>(
    props.host,
    async (host) => {
      const id = taskId();
      if (!id) return [];
      const listFn = host.data?.sessions?.list;
      if (!listFn) return [];
      const rows = await listFn({ taskId: id, limit: 20 });
      return Array.isArray(rows) ? rows : [];
    },
    taskId
  );

  const runs = () => runsState.data() ?? [];

  // A start from the menu or the card can end while this panel is open.
  createEffect(
    on(
      () => isStarting(taskId()),
      (now, before) => {
        if (before && !now)
          fireAndForget(runsState.refetch(), 'rox.team-tasks');
      }
    )
  );

  const statusOf = (run: SessionSnapshot) =>
    runStore.get()?.status[run.ref.id] ?? runStatusOf(run.status);

  const startLinkedSession = async () => {
    const ref = target.ref();
    const preset = activePreset();
    if (!ref) {
      toast.alert(t('error_no_current_task'));
      return;
    }
    if (!preset) {
      toast.alert(t('error_preset_not_found'));
      return;
    }
    setActionError(null);
    try {
      await startRun(
        props.host,
        ref,
        preset.name,
        `panel:${ref.id}:${Date.now()}`
      );
      toast.success(t('toast_delegated', { preset: preset.name }));
    } catch (err) {
      if (props.host.context.signal.aborted) return;
      const text = t(...startFailure(err));
      setActionError(text);
      toast.failure(text);
    }
  };

  const openBeside = async (run: SessionSnapshot) => {
    const ref = target.ref();
    if (!ref) return;
    setActionError(null);
    try {
      await teamTasksHost(props.host).ui.openBeside(run.ref, ref);
    } catch (err) {
      const reason =
        err instanceof Error && err.message ? err.message : 'unknown';
      setActionError(t('error_host_action_failed', { reason }));
    }
  };

  const detach = async (run: SessionSnapshot) => {
    setPendingDetachId(run.ref.id);
    setActionError(null);
    try {
      await teamTasksHost(props.host).sessions.setTask({
        sessionId: run.ref.id,
        taskId: null,
      });
      toast.success(t('toast_detached'));
      await runsState.refetch();
    } catch (err) {
      const reason =
        err instanceof Error && err.message ? err.message : 'unknown';
      setActionError(t('error_host_action_failed', { reason }));
      toast.failure(t('error_host_action_failed', { reason }));
    } finally {
      setPendingDetachId(null);
    }
  };

  return (
    <Panel
      class="size-full"
      aria-label={t('panel_task_runs')}
      data-testid="task-runs-panel"
    >
      <Panel.Header class="justify-between gap-2">
        <div class="flex items-center gap-2">
          <h3 class="text-sm font-semibold text-ink">{t('panel_task_runs')}</h3>
          <CountBadge count={runs().length} variant="neutral" />
        </div>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            fireAndForget(runsState.refetch(), 'rox.team-tasks');
          }}
        >
          {t('action_refresh')}
        </Button>
      </Panel.Header>

      <Show when={target.present()}>
        <Panel.Toolbar class="flex flex-wrap items-center gap-2">
          <Show when={presets().length > 0}>
            <div class="min-w-36 flex-1">
              <Select
                options={presets()}
                optionValue="name"
                optionTextValue="name"
                aria-label={t('preset_select_label')}
                value={activePreset() ?? null}
                onChange={(opt: DelegationPreset | null) => {
                  setSelectedPresetName(opt?.name ?? '');
                }}
              >
                <Select.Trigger class="h-7 text-xs">
                  <Select.Value>
                    {(state?: {
                      selectedOption?: () => DelegationPreset | null;
                    }) => state?.selectedOption?.()?.name}
                  </Select.Value>
                  <Select.Icon />
                </Select.Trigger>
                <Select.Content>
                  <Select.Listbox />
                </Select.Content>
              </Select>
            </div>
          </Show>
          <Button
            size="xs"
            variant="primary"
            loading={isStarting(taskId())}
            onClick={() => {
              fireAndForget(startLinkedSession(), 'rox.team-tasks');
            }}
          >
            {t('action_delegate_task')}
          </Button>
        </Panel.Toolbar>
      </Show>

      <Panel.Body scroll class="flex flex-col gap-2 p-3">
        <Show when={isStarting(taskId())}>
          <Card
            variant="outlined"
            class="border-edge-muted px-3 py-2 text-xs text-ink-muted"
            role="status"
          >
            {t('start_waiting')}
          </Card>
        </Show>
        <Show when={actionError()}>
          {(msg) => (
            <Card
              variant="outlined"
              class="border-edge-muted px-3 py-2 text-xs text-failure"
              role="alert"
            >
              {msg()}
            </Card>
          )}
        </Show>

        <Show when={runsState.error()}>
          <Card
            variant="outlined"
            class="border-edge-muted px-3 py-2 text-xs text-failure"
            role="alert"
          >
            {t('error_load_runs_failed')}
          </Card>
        </Show>

        <Show
          when={!runsState.loading() || runs().length > 0}
          fallback={
            <div class="flex items-center justify-center p-4">
              <Spinner decorative class="size-4" />
            </div>
          }
        >
          <Show
            when={runs().length > 0}
            fallback={
              <EmptyStatePanel centered title={t('panel_empty')}>
                <p class="text-sm text-ink-muted">{t('panel_empty')}</p>
              </EmptyStatePanel>
            }
          >
            <div class="flex flex-col gap-2">
              <For each={runs()}>
                {(run) => (
                  <Card
                    variant="filled"
                    class="border-edge-muted bg-surface p-2.5"
                    data-session-id={run.ref.id}
                  >
                    <Card.Header class="gap-1 p-0">
                      <div class="flex items-center justify-between gap-2">
                        <span class="min-w-0 truncate text-sm font-medium text-ink">
                          {run.ref.title || run.ref.id}
                        </span>
                        <Badge
                          size="xs"
                          data-testid="run-status"
                          variant={statusBadgeVariant(statusOf(run))}
                        >
                          {t(`status_${statusOf(run)}`)}
                        </Badge>
                      </div>
                    </Card.Header>
                    <Card.Footer class="mt-2 flex items-center justify-end gap-1.5 border-t border-edge-divider p-0 pt-2">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          fireAndForget(openBeside(run), 'rox.team-tasks');
                        }}
                      >
                        {t('action_open_result_beside')}
                      </Button>
                      <Button
                        size="xs"
                        variant="danger-ghost"
                        loading={pendingDetachId() === run.ref.id}
                        onClick={() => {
                          fireAndForget(detach(run), 'rox.team-tasks');
                        }}
                      >
                        {t('action_detach')}
                      </Button>
                    </Card.Footer>
                  </Card>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </Panel.Body>
    </Panel>
  );
}
