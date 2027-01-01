import { SERVER_HOSTS } from '@core/constant/servers';
import { platformFetch } from '@core/util/platformFetch';

/** Thrown when the name belongs to someone, or the account already has one. */
export class RoxAddressTaken extends Error {
  override name = 'RoxAddressTaken';
}

/** Claims `handle` as the account's public name and its @rox.one address. */
export async function claimRoxAddress(handle: string): Promise<void> {
  const response = await platformFetch(
    `${SERVER_HOSTS['auth-service']}/user/handle`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle }),
    }
  );
  if (response.status === 409) throw new RoxAddressTaken(handle);
  if (!response.ok) throw new Error(`Claim answered ${response.status}`);
  const body = (await response.json()) as { address?: unknown };
  if (typeof body.address !== 'string' || body.address.length === 0)
    throw new Error('Claim answered without an address');
}
