import { describe, expect, it } from 'bun:test';
import type { ICloudEvent } from '@service-email/icloud-calendar';
import { isICloudGridId, mapICloudGridEvents } from './icloud-grid-events';

const event: ICloudEvent = {
  collectionId: 'calendar',
  id: 'event',
  key: 'key',
  title: 'Private calendar',
  description: 'private description',
  location: null,
  status: 'confirmed',
  time: { kind: 'allDay', startDate: '2027-01-01', endDate: '2027-01-03' },
};
describe('iCloud read-only grid lane', () => {
  it('uses separate prefixed ID and never enables drag, resize or legacy metadata', () => {
    const input = mapICloudGridEvents([event], 'Untitled')[0]!;
    expect(isICloudGridId(String(input.id))).toBe(true);
    expect(input.start).toBe('2027-01-01');
    expect(input.end).toBe('2027-01-03');
    expect(input.editable).toBe(false);
    expect(input.startEditable).toBe(false);
    expect(input.durationEditable).toBe(false);
    expect(input.extendedProps).toEqual({ icloudReadOnly: true });
    expect(JSON.stringify(input)).not.toContain('private description');
  });
  it('filters cancelled and invalid date objects', () => {
    expect(
      mapICloudGridEvents([{ ...event, status: 'cancelled' }], 'Untitled')
    ).toEqual([]);
    expect(
      mapICloudGridEvents(
        [
          {
            ...event,
            time: { kind: 'timed', startsAt: 'invalid', endsAt: 'invalid' },
          },
        ],
        'Untitled'
      )
    ).toEqual([]);
  });
});
