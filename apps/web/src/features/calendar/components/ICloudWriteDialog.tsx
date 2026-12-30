import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { useUserId } from '@core/context/user';
import { fireAndForget } from '@core/util/fireAndForget';
import { throwOnErr } from '@core/util/result';
import {
  type ICloudEvent,
  type ICloudMutation,
  type ICloudWriteResponse,
  icloudCalendarClient,
} from '@service-email/icloud-calendar';
import { useQueryClient } from '@tanstack/solid-query';
import { Button, Dialog, Panel } from '@ui';
import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js';
import { icloudKey } from '../hooks/use-icloud-events';
import {
  buildICloudMutation,
  type ICloudDraft,
  initialICloudDraft,
} from '../utils/icloud-write-draft';

export type ICloudWriteTarget =
  | {
      kind: 'create';
      connectionId: string;
      collectionId: string;
      generation: number;
      calendarName: string;
    }
  | { kind: 'edit'; event: ICloudEvent };
type Operation = {
  id: string;
  connectionId: string;
  collectionId: string;
  generation: number;
  mutation: ICloudMutation;
  owner: string | undefined;
};
type State = ICloudWriteResponse['status'] | 'failed';
const message = (status: State) => {
  switch (status) {
    case 'confirmed':
      return t('calendar.icloudWriteConfirmed');
    case 'conflict':
      return t('calendar.icloudWriteConflict');
    case 'uncertain':
    case 'failed':
      return t('calendar.icloudWriteUncertain');
    case 'busy':
      return t('calendar.icloudWriteBusy');
    case 'forbidden':
      return t('calendar.icloudWriteUnsupported');
    case 'reauth_required':
      return t('calendar.icloudReauth');
  }
};
/** Private separate simple-event editor. Never sends a legacy calendar mutation. */
export function ICloudWriteDialog(props: {
  target: ICloudWriteTarget | null;
  enabled: boolean;
  onClose: () => void;
}) {
  const owner = useUserId();
  const client = useQueryClient();
  const [draft, setDraft] = createSignal<ICloudDraft>(initialICloudDraft());
  const [operation, setOperation] = createSignal<Operation>();
  const [state, setState] = createSignal<State>();
  const [busy, setBusy] = createSignal(false);
  const [confirmDelete, setConfirmDelete] = createSignal(false);
  let request: AbortController | undefined;
  const reset = () => {
    request?.abort();
    request = undefined;
    setOperation(undefined);
    setState(undefined);
    setBusy(false);
    setConfirmDelete(false);
    const target = props.target;
    setDraft(
      initialICloudDraft(target?.kind === 'edit' ? target.event : undefined)
    );
  };
  createEffect(on(() => props.target, reset));
  createEffect(
    on(
      owner,
      () => {
        reset();
        props.onClose();
      },
      { defer: true }
    )
  );
  onCleanup(() => request?.abort());
  const targetEvent = () => {
    const target = props.target;
    return target?.kind === 'edit' ? target.event : undefined;
  };
  const update = <K extends keyof ICloudDraft>(key: K, value: ICloudDraft[K]) =>
    setDraft((prior) => ({ ...prior, [key]: value }));
  const eligible = () =>
    props.enabled &&
    !!props.target &&
    (props.target.kind === 'create' ||
      !!(
        targetEvent()?.writeRef?.canUpdate || targetEvent()?.writeRef?.canDelete
      ));
  const canEdit = () =>
    eligible() &&
    (props.target?.kind === 'create' ||
      targetEvent()?.writeRef?.canUpdate === true);
  const retryable = () =>
    state() === 'busy' || state() === 'uncertain' || state() === 'failed';
  const locked = () => busy() || !!operation();
  const createOperation = (mutation: ICloudMutation): Operation | undefined => {
    const target = props.target;
    if (!target || !props.enabled) return;
    const scope = target.kind === 'create' ? target : target.event.writeRef;
    if (!scope || !owner()) return;
    return {
      id: crypto.randomUUID(),
      connectionId: scope.connectionId,
      generation: scope.generation,
      collectionId:
        target.kind === 'create'
          ? target.collectionId
          : target.event.collectionId,
      mutation,
      owner: owner(),
    };
  };
  const run = async (op: Operation) => {
    if (busy() || !eligible() || op.owner !== owner()) return;
    setOperation(op);
    setBusy(true);
    setState(undefined);
    const controller = new AbortController();
    request = controller;
    try {
      const result = await throwOnErr(() =>
        icloudCalendarClient.write(
          op.connectionId,
          op.collectionId,
          op.generation,
          op.id,
          op.mutation,
          controller.signal
        )
      );
      if (controller.signal.aborted || op.owner !== owner()) return;
      if (result.operationId !== op.id) {
        setState('uncertain');
        return;
      }
      setState(result.status);
      client.invalidateQueries({ queryKey: icloudKey(owner()) });
      if (result.status === 'confirmed') {
        toast.success(t('calendar.icloudWriteConfirmed'));
        props.onClose();
      }
    } catch {
      if (!controller.signal.aborted && op.owner === owner()) {
        setState('failed');
        client.invalidateQueries({ queryKey: icloudKey(owner()) });
      }
    } finally {
      if (request === controller) {
        request = undefined;
        setBusy(false);
      }
    }
  };
  const submit = () => {
    if (locked() || !canEdit()) return;
    const mutation = buildICloudMutation(draft(), targetEvent());
    if (!mutation) return;
    const op = createOperation(mutation);
    if (op) fireAndForget(run(op), 'calendar');
  };
  const remove = () => {
    const ref = targetEvent()?.writeRef;
    if (!ref?.canDelete || locked() || !confirmDelete()) return;
    const op = createOperation({
      kind: 'delete',
      resourceId: ref.resourceId,
      etag: ref.etag,
    });
    if (op) fireAndForget(run(op), 'calendar');
  };
  const changeAllDay = (allDay: boolean) => {
    if (allDay) {
      setDraft((d) => {
        const start = d.start.slice(0, 10),
          end = d.end.slice(0, 10);
        const next = new Date(start + 'T00:00:00Z');
        next.setUTCDate(next.getUTCDate() + 1);
        return {
          ...d,
          allDay,
          start,
          end:
            end === start && !Number.isNaN(next.getTime())
              ? next.toISOString().slice(0, 10)
              : end,
        };
      });
    } else
      setDraft((d) => ({
        ...d,
        allDay,
        start: d.start + 'T09:00',
        end: d.end + 'T10:00',
      }));
  };
  const fieldClass =
    'w-full rounded-md border border-edge bg-panel px-3 py-2 text-ink';
  return (
    <Dialog
      open={props.target !== null && props.enabled}
      onOpenChange={(open) => {
        if (!open && !busy()) props.onClose();
      }}
      position="center"
      class="ph-no-capture w-full max-w-md"
    >
      <Panel depth={2} class="rounded-xl overflow-hidden">
        <Panel.Header class="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-edge">
          <Dialog.Title class="text-sm font-semibold text-ink">
            {props.target?.kind === 'create'
              ? t('calendar.icloudCreateEvent')
              : t('calendar.icloudEditEvent')}
          </Dialog.Title>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy()}
            onClick={props.onClose}
          >
            {t('common.close')}
          </Button>
        </Panel.Header>
        <Panel.Body class="p-5">
          <form
            class="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Show
              when={
                props.target?.kind === 'create' && props.target.calendarName
              }
            >
              <p class="text-sm text-ink-muted">
                {props.target?.kind === 'create'
                  ? props.target.calendarName
                  : ''}
              </p>
            </Show>
            <Show when={canEdit()}>
              <label class="flex flex-col gap-1 text-sm">
                {t('calendar.icloudEventTitle')}
                <input
                  class={fieldClass}
                  value={draft().title}
                  onInput={(e) => update('title', e.currentTarget.value)}
                  disabled={locked()}
                  required
                  maxlength={1024}
                />
              </label>
              <label class="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft().allDay}
                  disabled={locked()}
                  onChange={(e) => changeAllDay(e.currentTarget.checked)}
                />
                {t('calendar.icloudAllDay')}
              </label>
              <label class="flex flex-col gap-1 text-sm">
                {t('calendar.icloudStart')}
                <input
                  class={fieldClass}
                  type={draft().allDay ? 'date' : 'datetime-local'}
                  value={draft().start}
                  onInput={(e) => update('start', e.currentTarget.value)}
                  disabled={locked()}
                  required
                />
              </label>
              <label class="flex flex-col gap-1 text-sm">
                {draft().allDay
                  ? t('calendar.icloudExclusiveEnd')
                  : t('calendar.icloudEnd')}
                <input
                  class={fieldClass}
                  type={draft().allDay ? 'date' : 'datetime-local'}
                  value={draft().end}
                  onInput={(e) => update('end', e.currentTarget.value)}
                  disabled={locked()}
                  required
                />
              </label>
              <label class="flex flex-col gap-1 text-sm">
                {t('calendar.icloudLocation')}
                <input
                  class={fieldClass}
                  value={draft().location}
                  onInput={(e) => update('location', e.currentTarget.value)}
                  disabled={locked()}
                  maxlength={1024}
                />
              </label>
              <label class="flex flex-col gap-1 text-sm">
                {t('calendar.icloudEventDescription')}
                <textarea
                  class={fieldClass}
                  value={draft().description}
                  onInput={(e) => update('description', e.currentTarget.value)}
                  disabled={locked()}
                  maxlength={8192}
                />
              </label>
              <p class="text-xs text-ink-muted">
                {t('calendar.icloudSimpleWrites')}
              </p>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={
                  locked() || !buildICloudMutation(draft(), targetEvent())
                }
              >
                {busy()
                  ? t('calendar.icloudLoading')
                  : t('calendar.icloudSaveEvent')}
              </Button>
            </Show>
            <Show
              when={
                targetEvent()?.writeRef?.canDelete && eligible() && !operation()
              }
            >
              <Show
                when={confirmDelete()}
                fallback={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={locked()}
                    onClick={() => setConfirmDelete(true)}
                  >
                    {t('calendar.icloudDeleteEvent')}
                  </Button>
                }
              >
                <p class="text-sm text-ink">
                  {t('calendar.icloudDeleteConfirm')}
                </p>
                <div class="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDelete(false)}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={locked()}
                    onClick={remove}
                  >
                    {t('calendar.icloudDeleteEvent')}
                  </Button>
                </div>
              </Show>
            </Show>
            <Show when={state()}>
              {(status) => (
                <p role="status" class="text-sm text-ink-muted">
                  {message(status())}
                </p>
              )}
            </Show>
            <Show when={retryable() && operation()}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy() || !eligible()}
                onClick={() => {
                  const op = operation();
                  if (op) fireAndForget(run(op), 'calendar');
                }}
              >
                {t('calendar.icloudCheckOperation')}
              </Button>
            </Show>
          </form>
        </Panel.Body>
      </Panel>
    </Dialog>
  );
}
