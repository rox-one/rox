import { formatLocale, t } from '@app/lib/i18n';
import type { ICloudEvent } from '@service-email/icloud-calendar';
import { Button, Dialog, Panel } from '@ui';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { ICloudWriteDialog } from './ICloudWriteDialog';

/** Owner-private read-only details. No legacy event/share/RSVP mutation controls. */
export function ICloudEventDialog(props: {
  event: ICloudEvent | null;
  writesEnabled?: boolean;
  onClose: () => void;
}) {
  const [editing, setEditing] = createSignal<ICloudEvent | null>(null);
  createEffect(() => {
    if (!props.event || !props.writesEnabled) setEditing(null);
  });
  const target = createMemo(() => {
    const event = editing();
    return event ? { kind: 'edit' as const, event } : null;
  });
  const time = () => {
    const event = props.event;
    if (!event) return '';
    if (event.time.kind === 'allDay')
      return `${event.time.startDate} – ${event.time.endDate} (${t('calendar.icloudExclusiveEnd')})`;
    const format = new Intl.DateTimeFormat(formatLocale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return `${format.format(new Date(event.time.startsAt))} – ${format.format(new Date(event.time.endsAt))}`;
  };
  return (
    <>
      <Dialog
        open={props.event !== null && !editing()}
        onOpenChange={(open) => {
          if (!open && !editing()) props.onClose();
        }}
        position="center"
        class="ph-no-capture w-full max-w-md"
      >
        <Panel depth={2} class="rounded-xl overflow-hidden">
          <Panel.Header class="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-edge">
            <Dialog.Title class="text-sm font-semibold text-ink truncate">
              {props.writesEnabled && props.event?.writeRef
                ? t('calendar.icloudTitle')
                : t('calendar.icloudReadOnly')}
            </Dialog.Title>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={props.onClose}
            >
              {t('common.close')}
            </Button>
          </Panel.Header>
          <Panel.Body class="p-5">
            <Show when={props.event}>
              {(event) => (
                <div class="flex flex-col gap-3 text-ink">
                  <h2 class="text-lg font-semibold break-words">
                    {event().title ?? t('calendar.icloudUntitled')}
                  </h2>
                  <p class="text-sm text-ink-muted">{time()}</p>
                  <Show when={event().location}>
                    <p class="text-sm break-words">{event().location}</p>
                  </Show>
                  <Show when={event().description}>
                    <p class="text-sm whitespace-pre-wrap break-words">
                      {event().description}
                    </p>
                  </Show>
                  <Show
                    when={
                      props.writesEnabled &&
                      (event().writeRef?.canUpdate ||
                        event().writeRef?.canDelete)
                    }
                    fallback={
                      <p class="text-xs text-ink-muted">
                        {t('calendar.icloudReadOnlyDescription')}
                      </p>
                    }
                  >
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setEditing(event())}
                    >
                      {t('calendar.icloudEditEvent')}
                    </Button>
                  </Show>
                </div>
              )}
            </Show>
          </Panel.Body>
        </Panel>
      </Dialog>
      <ICloudWriteDialog
        target={target()}
        enabled={props.writesEnabled === true}
        onClose={() => {
          setEditing(null);
          props.onClose();
        }}
      />
    </>
  );
}
