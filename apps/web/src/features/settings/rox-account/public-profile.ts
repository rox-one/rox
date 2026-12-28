import { SERVER_HOSTS } from '@core/constant/servers';
import { platformFetch } from '@core/util/platformFetch';
import { z } from 'zod';

const publicProfileSchema = z.object({
  handle: z.string(),
  displayName: z.string(),
  bio: z.string().nullish(),
  avatarUrl: z.string().nullish(),
  showRoxEmail: z.boolean(),
  roxEmail: z.string().nullish(),
  links: z.array(z.object({ label: z.string(), url: z.string() })),
  channels: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      description: z.string().nullish(),
      posts: z.array(z.object({ id: z.string() })),
    })
  ),
});

export type PublicProfile = z.infer<typeof publicProfileSchema>;

/** The page's own address; `rox.one/handle` redirects to it. */
export const publicProfileUrl = (handle: string) =>
  `https://rox.one/@${handle}`;

export const shortProfileUrl = (handle: string) => `https://rox.one/${handle}`;

/**
 * What a signed-out visitor gets for `handle`, or null when nothing is
 * published there. Sent without the session, so it can't show more than that.
 */
export async function fetchPublicProfile(
  handle: string,
  signal: AbortSignal
): Promise<PublicProfile | null> {
  const response = await platformFetch(
    `${SERVER_HOSTS['auth-service']}/public/profiles/${encodeURIComponent(handle)}`,
    { signal, cache: 'no-store', credentials: 'omit' }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return publicProfileSchema.parse(await response.json());
}
