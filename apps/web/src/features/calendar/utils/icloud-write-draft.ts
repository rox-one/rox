import type {
  ICloudEvent,
  ICloudEventTime,
  ICloudMutation,
  ICloudTextChange,
} from '@service-email/icloud-calendar';

export type ICloudDraft = {
  title: string;
  description: string;
  location: string;
  allDay: boolean;
  start: string;
  end: string;
};
const two = (n: number) => String(n).padStart(2, '0');
export function localDateString(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
function localTimeString(date: Date): string {
  return `${localDateString(date)}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
export function initialICloudDraft(event?: ICloudEvent): ICloudDraft {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  const end = new Date(now.getTime() + 3600000);
  const time = event?.time;
  return {
    title: event?.title ?? '',
    description: event?.description ?? '',
    location: event?.location ?? '',
    allDay: time?.kind === 'allDay',
    start:
      time?.kind === 'allDay'
        ? time.startDate
        : localTimeString(
            time?.kind === 'timed' ? new Date(time.startsAt) : now
          ),
    end:
      time?.kind === 'allDay'
        ? time.endDate
        : localTimeString(time?.kind === 'timed' ? new Date(time.endsAt) : end),
  };
}
function normalizedTime(draft: ICloudDraft): ICloudEventTime | undefined {
  if (draft.allDay) {
    const valid = (value: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
    try {
      if (valid(draft.start) && valid(draft.end) && draft.end > draft.start)
        return { kind: 'allDay', startDate: draft.start, endDate: draft.end };
    } catch {}
    return;
  }
  const start = new Date(draft.start),
    end = new Date(draft.end);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end <= start ||
    localTimeString(start) !== draft.start ||
    localTimeString(end) !== draft.end
  )
    return;
  const ambiguous = (date: Date, value: string) =>
    [-120, -90, -60, -30, 30, 60, 90, 120].some(
      (minutes) =>
        localTimeString(new Date(date.getTime() + minutes * 60000)) === value
    );
  if (ambiguous(start, draft.start) || ambiguous(end, draft.end)) return;
  return {
    kind: 'timed',
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
  };
}
const textChange = (
  before: string,
  after: string
): ICloudTextChange | undefined =>
  before === after
    ? undefined
    : after
      ? { kind: 'set', value: after }
      : { kind: 'clear' };
export function buildICloudMutation(
  draft: ICloudDraft,
  event?: ICloudEvent
): ICloudMutation | undefined {
  if (!draft.title.trim()) return;
  if (!event) {
    const time = normalizedTime(draft);
    return time
      ? {
          kind: 'create',
          time,
          title: draft.title,
          description: draft.description || undefined,
          location: draft.location || undefined,
        }
      : undefined;
  }
  const ref = event.writeRef;
  if (!ref?.canUpdate) return;
  const initial = initialICloudDraft(event);
  const timeChanged =
    initial.allDay !== draft.allDay ||
    initial.start !== draft.start ||
    initial.end !== draft.end;
  const time = timeChanged ? normalizedTime(draft) : undefined;
  if (timeChanged && !time) return;
  const title = initial.title !== draft.title ? draft.title : undefined;
  const description = textChange(initial.description, draft.description),
    location = textChange(initial.location, draft.location);
  if (!time && !title && !description && !location) return;
  return {
    kind: 'update',
    resourceId: ref.resourceId,
    etag: ref.etag,
    time,
    title,
    description,
    location,
  };
}
/** Separate day lane: exclusive all-day end and local-midnight timed overlap. */
export function icloudEventsOnDay(
  events: readonly ICloudEvent[],
  day: Date
): ICloudEvent[] {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const key = localDateString(start);
  return events
    .filter(
      (event) =>
        event.status !== 'cancelled' &&
        (event.time.kind === 'allDay'
          ? event.time.startDate <= key && key < event.time.endDate
          : new Date(event.time.startsAt) < end &&
            (new Date(event.time.endsAt) > start ||
              (event.time.startsAt === event.time.endsAt &&
                new Date(event.time.startsAt) >= start)))
    )
    .sort((a, b) =>
      a.time.kind === 'allDay' && b.time.kind !== 'allDay'
        ? -1
        : b.time.kind === 'allDay' && a.time.kind !== 'allDay'
          ? 1
          : a.time.kind === 'timed' && b.time.kind === 'timed'
            ? a.time.startsAt.localeCompare(b.time.startsAt)
            : (a.title ?? '').localeCompare(b.title ?? '')
    );
}
