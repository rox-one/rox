import { SERVER_HOSTS } from '@core/constant/servers';
import { platformFetch } from '@core/util/platformFetch';
import { z } from 'zod';

const publicPageSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string().nullish(),
  entityKind: z.string().default('document'),
  publishedAt: z.string(),
  customDomainHostname: z.string().nullish(),
});

const publicPageDetailSchema = publicPageSummarySchema.extend({
  contentSnapshot: z.string().nullish(),
});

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
  pages: z.array(publicPageSummarySchema).default([]),
});

const publicPageResponseSchema = z.object({
  handle: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullish(),
  page: publicPageDetailSchema,
});

const publicDomainResponseSchema = z.object({
  hostname: z.string(),
  handle: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullish(),
  page: publicPageDetailSchema.nullish(),
  pages: z.array(publicPageSummarySchema).default([]),
  profile: publicProfileSchema,
});

export type PublicPageSummary = z.infer<typeof publicPageSummarySchema>;
export type PublicPageDetail = z.infer<typeof publicPageDetailSchema>;
export type PublicProfile = z.infer<typeof publicProfileSchema>;
export type PublicPageResponse = z.infer<typeof publicPageResponseSchema>;
export type PublicDomainResponse = z.infer<typeof publicDomainResponseSchema>;

/** The page's own address; `rox.one/handle` redirects to it. */
export const publicProfileUrl = (handle: string) =>
  `https://rox.one/@${handle}`;

export const shortProfileUrl = (handle: string) => `https://rox.one/${handle}`;

export const publicPageUrl = (
  handle: string,
  slug: string,
  customDomainHostname?: string | null
) =>
  customDomainHostname
    ? `https://${customDomainHostname}/${slug}`
    : `https://rox.one/@${handle}/${slug}`;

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

/**
 * Anonymous fetch for a single published page at `/@handle/<slug>`.
 */
export async function fetchPublicPage(
  handle: string,
  slug: string,
  signal: AbortSignal
): Promise<PublicPageResponse | null> {
  const response = await platformFetch(
    `${SERVER_HOSTS['auth-service']}/public/profiles/${encodeURIComponent(handle)}/pages/${encodeURIComponent(slug)}`,
    { signal, cache: 'no-store', credentials: 'omit' }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return publicPageResponseSchema.parse(await response.json());
}

/** Anonymous resolution for a verified custom domain root. */
export async function fetchPublicDomain(
  hostname: string,
  signal: AbortSignal
): Promise<PublicDomainResponse | null> {
  const response = await platformFetch(
    `${SERVER_HOSTS['auth-service']}/public/domains/${encodeURIComponent(hostname)}`,
    { signal, cache: 'no-store', credentials: 'omit' }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return publicDomainResponseSchema.parse(await response.json());
}

/** Anonymous resolution for a published page on a verified custom domain. */
export async function fetchPublicDomainPage(
  hostname: string,
  slug: string,
  signal: AbortSignal
): Promise<PublicPageResponse | null> {
  const response = await platformFetch(
    `${SERVER_HOSTS['auth-service']}/public/domains/${encodeURIComponent(hostname)}/pages/${encodeURIComponent(slug)}`,
    { signal, cache: 'no-store', credentials: 'omit' }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return publicPageResponseSchema.parse(await response.json());
}
