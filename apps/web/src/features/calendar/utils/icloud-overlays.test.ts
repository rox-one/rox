import { describe, expect, it } from 'bun:test';
import type { ICloudEventsResponse } from '@service-email/icloud-calendar';
import { mergeICloudOverlays } from './icloud-overlays';

const complete: ICloudEventsResponse = {
  events: [],
  unreadableResources: 0,
  syncPending: false,
  partialCoverage: false,
};
describe('iCloud overlay availability', () => {
  it('does not present total failure as empty success', () => {
    expect(() =>
      mergeICloudOverlays([{ status: 'rejected', reason: new Error('failed') }])
    ).toThrow();
  });
  it('keeps pending, partial, unreadable and failed connection state explicit', () => {
    const page = mergeICloudOverlays([
      {
        status: 'fulfilled',
        value: {
          ...complete,
          syncPending: true,
          partialCoverage: true,
          unreadableResources: 2,
        },
      },
      { status: 'rejected', reason: new Error('failed') },
    ]);
    expect(page.events).toEqual([]);
    expect(page.syncPending).toBe(true);
    expect(page.partialCoverage).toBe(true);
    expect(page.unreadableResources).toBe(2);
    expect(page.failedConnections).toBe(1);
  });
  it('only a successful covered empty response is complete', () => {
    const page = mergeICloudOverlays([
      { status: 'fulfilled', value: complete },
    ]);
    expect(page.events).toEqual([]);
    expect(page.partialCoverage).toBe(false);
    expect(page.failedConnections).toBe(0);
  });
});
