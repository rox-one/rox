import { ResultAsync } from 'neverthrow';
import { z } from 'zod';
import type { ResultError } from './result';
import { type BaseFetchErrorCode, statusError } from './safeFetch';

/**
 * The service is not running in this RoxD installation: the person did not
 * load its module, or stopped it. Asking again does not help.
 */
export const SERVICE_OFF = 'SERVICE_OFF';

const SERVICE_OFF_RESPONSE = z.object({
  error: z.literal('service-off'),
  service: z.string(),
});

/**
 * A failed answer, with the gateway of a local installation answering for a
 * service that is off (`docs/design/roxd-local-install.md`) told apart from a
 * service that is down.
 */
export async function serviceOffErrorResponse(
  response: Response
): Promise<ResultError<BaseFetchErrorCode | typeof SERVICE_OFF>> {
  if (response.status !== 503) return statusError(response.status);
  const body = await ResultAsync.fromPromise(response.json(), () => undefined);
  const off = SERVICE_OFF_RESPONSE.safeParse(body.unwrapOr(undefined));
  return off.success
    ? { code: SERVICE_OFF, message: `${off.data.service} is off` }
    : statusError(response.status);
}
