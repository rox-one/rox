import type { ResultError } from '@core/util/result';

export type SendFailure = ResultError<string>[] | Error;

/** A link this close to its end counts as expired: clocks and hops differ. */
const EXPIRY_MARGIN_MS = 10_000;

/**
 * Storage checks a link's expiry when a request starts, so a slow transfer
 * outlives its link but one that starts over (the computer slept, the
 * connection dropped) is refused. Returns a check that says whether a failed
 * transfer could succeed with a new link. Age is counted from now on this
 * device's wall clock, which keeps running through sleep, so a wrong clock
 * doesn't matter.
 */
export function watchUploadLink(
  presignedUrl: string
): (failure: SendFailure) => boolean {
  const receivedAt = Date.now();
  const lifetimeMs = linkLifetimeMs(presignedUrl);
  return (failure) =>
    lifetimeMs !== undefined &&
    Date.now() - receivedAt >= lifetimeMs - EXPIRY_MARGIN_MS &&
    couldBeExpiry(failure);
}

function linkLifetimeMs(presignedUrl: string): number | undefined {
  const seconds = presignedUrl.match(/[?&]X-Amz-Expires=(\d+)/)?.[1];
  return seconds ? Number(seconds) * 1000 : undefined;
}

/** A dropped connection carries no status; any status but 403 has its own cause. */
function couldBeExpiry(failure: SendFailure): boolean {
  if (failure instanceof Error) return failure.name !== 'AbortError';
  const status = failure[0]?.status;
  return status === undefined || status === 403;
}
