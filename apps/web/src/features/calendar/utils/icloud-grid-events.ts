import type { EventInput } from '@fullcalendar/core';
import type { ICloudEvent } from '@service-email/icloud-calendar';

export const ICLOUD_GRID_PREFIX = 'icloud-readonly:';
export const isICloudGridId = (id: string) => id.startsWith(ICLOUD_GRID_PREFIX);
export const iCloudGridId = (event: ICloudEvent) =>
  ICLOUD_GRID_PREFIX + event.id;

/** Independent display-only FullCalendar inputs. Never enter legacy event maps. */
export function mapICloudGridEvents(
  events: readonly ICloudEvent[],
  untitled: string
): EventInput[] {
  return events.flatMap((event) => {
    if (event.status === 'cancelled') return [];
    const allDay = event.time.kind === 'allDay';
    const start =
      event.time.kind === 'allDay' ? event.time.startDate : event.time.startsAt;
    const end =
      event.time.kind === 'allDay' ? event.time.endDate : event.time.endsAt;
    if (
      !Number.isFinite(Date.parse(start)) ||
      !Number.isFinite(Date.parse(end)) ||
      Date.parse(end) < Date.parse(start) ||
      (allDay && start === end)
    )
      return [];
    return [
      {
        id: iCloudGridId(event),
        title: event.title || untitled,
        start,
        end,
        allDay,
        editable: false,
        startEditable: false,
        durationEditable: false,
        interactive: true,
        classNames: ['calendar-icloud-event', 'ph-no-capture'],
        extendedProps: { icloudReadOnly: true },
      },
    ];
  });
}
