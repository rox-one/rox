import type {
  ICloudEvent,
  ICloudEventsResponse,
} from '@service-email/icloud-calendar';
export interface ICloudOverlayResult {
  events: ICloudEvent[];
  unreadableResources: number;
  failedConnections: number;
  syncPending: boolean;
  partialCoverage: boolean;
}

/** Distinguish partial data and total failure from a successfully empty calendar. */
export function mergeICloudOverlays(
  result: readonly PromiseSettledResult<ICloudEventsResponse>[]
): ICloudOverlayResult {
  const merged: ICloudOverlayResult = {
    events: [],
    unreadableResources: 0,
    failedConnections: 0,
    syncPending: false,
    partialCoverage: false,
  };
  for (const item of result) {
    if (item.status === 'rejected') {
      merged.failedConnections++;
      continue;
    }
    merged.events.push(...item.value.events);
    merged.unreadableResources += item.value.unreadableResources;
    merged.syncPending ||= item.value.syncPending;
    merged.partialCoverage ||= item.value.partialCoverage;
  }
  if (result.length === 0 || merged.failedConnections === result.length)
    throw new Error('iCloud calendar unavailable');
  return merged;
}
