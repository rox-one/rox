import { t } from '@app/lib/i18n';
import type { ICloudEvent } from '@service-email/icloud-calendar';
import { Button, Dialog, Panel } from '@ui';
import { Show } from 'solid-js';

/** Owner-private read-only details. No legacy event/share/RSVP mutation controls. */
export function ICloudEventDialog(props: {
  event: ICloudEvent | null;
  onClose: () => void;
}) {
  const time = () => {
    const event = props.event;
    if (!event) return '';
    if (event.time.kind === 'allDay')
      return `${event.time.startDate} – ${event.time.endDate} (${t('calendar.icloudExclusiveEnd')})`;
    const format = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return `${format.format(new Date(event.time.startsAt))} – ${format.format(new Date(event.time.endsAt))}`;
  };
  return (
    <Dialog
      open={props.event !== null}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      position="center"
      class="w-full max-w-md"
    >
      <Panel depth={2} class="rounded-xl overflow-hidden">
        <Panel.Header class="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-edge">
          <Dialog.Title class="text-sm font-semibold text-ink truncate">
            {t('calendar.icloudReadOnly')}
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
                <p class="text-xs text-ink-muted">
                  {t('calendar.icloudReadOnlyDescription')}
                </p>
              </div>
            )}
          </Show>
        </Panel.Body>
      </Panel>
    </Dialog>
  );
}
