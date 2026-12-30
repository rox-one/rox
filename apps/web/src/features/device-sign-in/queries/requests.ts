import { SERVER_HOSTS } from '@core/constant/servers';
import { platformFetch } from '@core/util/platformFetch';
import { Telemetry } from '@rox-one/observability';
import type {
  ClaimedDeviceLink,
  CompleteDeviceSignInRequest,
  DeviceLinkOwner,
  DeviceRequests,
  DeviceSignInState,
  EmailCodeDeviceRequest,
  DeviceLink as WireDeviceLink,
} from '@service-auth/generated/schemas';
import { match } from 'ts-pattern';
import type {
  LinkResult,
  NewDeviceStatus,
  ScannedDeviceSource,
  SignedInDeviceSource,
} from '../context/device-sign-in-source';

/** Nothing when the service could not be reached. */
function send(
  method: 'GET' | 'POST',
  path: string,
  body?: object
): Promise<Response | undefined> {
  return platformFetch(
    `${SERVER_HOSTS['auth-service']}/session/device${path}`,
    {
      method,
      cache: 'no-store',
      credentials: 'include',
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    }
  ).catch(() => undefined);
}

async function read<T>(response: Response | undefined): Promise<LinkResult<T>> {
  if (response?.status === 410) return { t: 'gone' };
  if (!response?.ok) return { t: 'failed' };
  const value = (await response.json().catch(() => undefined)) as T | undefined;
  return value === undefined ? { t: 'failed' } : { t: 'ok', value };
}

/** One step the person took, so a slow or failed one is found by its span. */
function step<T extends { t: string }>(
  name: string,
  run: () => Promise<T>
): Promise<T> {
  return Telemetry.span(`auth.device_sign_in.${name}`, async (span) => {
    const result = await run();
    span.setAttr('auth.device_sign_in.outcome', result.t);
    return result;
  });
}

async function check(
  request: CompleteDeviceSignInRequest
): Promise<NewDeviceStatus | undefined> {
  const response = await send('POST', '/complete', request);
  // The emailed code's hold on this sign-in ran out.
  if (response?.status === 401) return 'expired';
  const state = await read<DeviceSignInState>(response);
  if (state.t !== 'ok') return undefined;
  return (
    match(state.value.status)
      .with('waiting', () => 'waiting' as const)
      .with('signed_in', () => 'signed-in' as const)
      .with('declined', () => 'declined' as const)
      .with('expired', () => 'expired' as const)
      // A status this version doesn't know: ask again.
      .exhaustive(() => undefined)
  );
}

export const signedInDeviceSource: SignedInDeviceSource = {
  createLink: () =>
    step('create_link', async () => {
      const response = await send('POST', '/link');
      // An organization's sign-in, or a server without this feature.
      if (response?.status === 409 || response?.status === 404)
        return { t: 'unavailable' };
      const link = await read<WireDeviceLink>(response);
      if (link.t !== 'ok') return { t: 'failed' };
      const { request_id, code, expires_at } = link.value;
      return {
        t: 'created',
        link: {
          requestId: request_id,
          code,
          expiresAt: Date.parse(expires_at),
        },
      };
    }),
  waitingDevices: async () => {
    const response = await send('GET', '/requests');
    // A server without this feature has nobody waiting.
    if (response?.status === 404) return [];
    const list = await read<DeviceRequests>(response);
    if (list.t !== 'ok') return undefined;
    return list.value.requests.map((request) => ({
      id: request.id,
      matchCode: request.match_code,
      userAgent: request.user_agent ?? undefined,
    }));
  },
  answer: async (id, decision) => {
    const result = await step(decision, async () => {
      const response = await send(
        'POST',
        `/requests/${encodeURIComponent(id)}/${decision}`
      );
      if (response?.ok) return { t: 'done' as const };
      if (response?.status === 404) return { t: 'gone' as const };
      return { t: 'failed' as const };
    });
    return result.t;
  },
};

export const scannedDeviceSource: ScannedDeviceSource = {
  linkOwner: async (code) => {
    const owner = await read<DeviceLinkOwner>(
      await send('POST', '/link/owner', { code })
    );
    if (owner.t !== 'ok') return owner;
    const { handle, display_name } = owner.value;
    return { t: 'ok', value: { name: handle ? `@${handle}` : display_name } };
  },
  claim: (code) =>
    step('claim_link', async () => {
      const claimed = await read<ClaimedDeviceLink>(
        await send('POST', '/link/claim', { code })
      );
      if (claimed.t !== 'ok') return claimed;
      const { secret, match_code } = claimed.value;
      return { t: 'ok', value: { secret, matchCode: match_code } };
    }),
  check: (secret) => check({ secret }),
};

/** Asks the signed-in devices after a right emailed code, with its cookie. */
export async function askByEmailCode(): Promise<string | undefined> {
  const asked = await step('ask_by_email_code', async () =>
    read<EmailCodeDeviceRequest>(await send('POST', '/email_code'))
  );
  return asked.t === 'ok' ? asked.value.match_code : undefined;
}

export const checkEmailCodeRequest = () => check({});
