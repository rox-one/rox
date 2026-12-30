import type { ICloudEvent } from '@service-email/icloud-calendar';
import { describe, expect, it } from 'vitest';
import {
  buildICloudMutation,
  icloudEventsOnDay,
  initialICloudDraft,
} from './icloud-write-draft';

const event: ICloudEvent = {
  collectionId: 'calendar',
  id: 'event',
  key: 'master',
  title: 'Title',
  description: 'Note',
  location: 'Room',
  status: 'confirmed',
  time: { kind: 'allDay', startDate: '2027-01-02', endDate: '2027-01-04' },
  writeRef: {
    connectionId: 'connection',
    resourceId: 'opaque-resource',
    generation: 1,
    etag: '"etag"',
    canUpdate: true,
    canDelete: true,
  },
};
describe('private iCloud write drafts and phone day lane', () => {
  it('changes only the intended field and carries exact opaque ETag', () => {
    const draft = initialICloudDraft(event);
    expect(buildICloudMutation(draft, event)).toBeUndefined();
    const result = buildICloudMutation({ ...draft, description: '' }, event);
    expect(result).toEqual({
      kind: 'update',
      resourceId: 'opaque-resource',
      etag: '"etag"',
      description: { kind: 'clear' },
      time: undefined,
      title: undefined,
      location: undefined,
    });
  });
  it('does not edit read-only data or send invalid dates', () => {
    const draft = initialICloudDraft(event);
    expect(
      buildICloudMutation(
        { ...draft, title: 'Other' },
        { ...event, writeRef: undefined }
      )
    ).toBeUndefined();
    expect(
      buildICloudMutation({ ...draft, end: draft.start }, event)
    ).toBeUndefined();
  });
  it('projects exclusive all-day end and local timed overlap separately', () => {
    const timed = {
      ...event,
      id: 'timed',
      time: {
        kind: 'timed',
        startsAt: new Date(2027, 0, 2, 23).toISOString(),
        endsAt: new Date(2027, 0, 3, 1).toISOString(),
      } as const,
    };
    expect(
      icloudEventsOnDay([timed, event], new Date(2027, 0, 2)).map((e) => e.id)
    ).toEqual(['event', 'timed']);
    expect(
      icloudEventsOnDay([timed, event], new Date(2027, 0, 3))
    ).toHaveLength(2);
    expect(
      icloudEventsOnDay([event, timed], new Date(2027, 0, 4))
    ).toHaveLength(0);
  });
});
