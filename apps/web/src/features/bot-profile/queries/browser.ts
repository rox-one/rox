import { canFrameOtherSites } from '@core/util/platform';
import { queryClient } from '@queries/client';
import type { BotLogin } from '@service-storage/generated/schemas/botLogin';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import { type BotBrowser, isScreenLink, siteAccess } from '../browser/browser';
import type {
  BrowserSource,
  Outcome,
  Read,
  SitesSource,
} from '../context/bot-profile-context';
import { browserClient } from './browser-client';
import { bothReads, outcomeOf, readOf, type Sent } from './http';
import { botProfileKeys } from './keys';

/** The owner watches what the bot does and waits for its answer. */
const OPEN_POLL_MS = 3000;
/** How soon a browser the bot opened shows, while the bot is at rest. */
const CLOSED_POLL_MS = 10_000;
/** The same while the bot works, which is when it opens one. */
const WORKING_POLL_MS = 2000;
/** After a failure, or on a server without these routes. */
const UNKNOWN_POLL_MS = 60_000;

/** How soon to look again at what a bot has open. */
export function machinePollMs(
  data: BotBrowser | undefined,
  botWorks: boolean
): number | false {
  if (!data) return UNKNOWN_POLL_MS;
  if (!data.available) return false;
  if (data.session) return OPEN_POLL_MS;
  return botWorks ? WORKING_POLL_MS : CLOSED_POLL_MS;
}

function browserQueryOptions(botId: string, botWorks: boolean) {
  return queryOptions({
    queryKey: botProfileKeys.browser(botId).queryKey,
    queryFn: ({ signal }) => browserClient.browser(botId, signal),
    refetchInterval: (query) => machinePollMs(query.state.data, botWorks),
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

function sitesQueryOptions(botId: string) {
  return queryOptions({
    queryKey: botProfileKeys.browserSites(botId).queryKey,
    queryFn: ({ signal }) => browserClient.sites(botId, signal),
    refetchOnMount: 'always',
  });
}

function loginsQueryOptions(botId: string) {
  return queryOptions({
    queryKey: botProfileKeys.browserLogins(botId).queryKey,
    queryFn: ({ signal }) => browserClient.logins(botId, signal),
    // Handing the browser back saves one.
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

/** Reads the browser again whatever the answer: a refusal means that what is
 *  shown is old. */
async function changeBrowser(
  botId: string,
  change: Promise<Sent<unknown>>
): Promise<Outcome> {
  const sent = await change;
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: botProfileKeys.browser(botId).queryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: botProfileKeys.browserLogins(botId).queryKey,
    }),
  ]);
  return outcomeOf(sent);
}

export function useBrowserSource(
  botId: Accessor<string>,
  /** Whether the bot is at work, as far as the caller can tell. */
  botWorks: Accessor<boolean> = () => false
): BrowserSource {
  const query = useQuery(() => browserQueryOptions(botId(), botWorks()));

  return {
    browser: readOf(query, (browser) => browser),
    // Elsewhere the shell would open the link in the system browser, which would
    // hand it out.
    showsScreen: canFrameOtherSites(),
    // Not a query or a mutation: either would keep the link in its cache.
    openScreen: async (sessionId, mode) => {
      const sent = await browserClient.openScreen(botId(), sessionId, mode);
      return sent.ok && isScreenLink(sent.data.url)
        ? { ok: true, url: sent.data.url }
        : { ok: false };
    },
    // A refusal needs no word: the next read of the browser says what changed.
    watching: async (sessionId) => {
      await browserClient.watching(botId(), sessionId);
    },
    take: (sessionId) => {
      const id = botId();
      return changeBrowser(id, browserClient.take(id, sessionId));
    },
    handBack: (sessionId, as) => {
      const id = botId();
      return changeBrowser(id, browserClient.handBack(id, sessionId, as));
    },
    close: (sessionId) => {
      const id = botId();
      return changeBrowser(id, browserClient.close(id, sessionId));
    },
  };
}

export function useBotLogins(botId: Accessor<string>): Read<BotLogin[]> {
  const query = useQuery(() => loginsQueryOptions(botId()));
  return readOf(query, (logins) => logins);
}

async function changeSites(
  botId: string,
  change: Promise<Sent<unknown>>
): Promise<Outcome> {
  const sent = await change;
  // Taking a site off forgets its login too.
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: botProfileKeys.browserSites(botId).queryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: botProfileKeys.browserLogins(botId).queryKey,
    }),
  ]);
  return outcomeOf(sent);
}

export function useSitesSource(botId: Accessor<string>): SitesSource {
  const sites = useQuery(() => sitesQueryOptions(botId()));

  return {
    sites: bothReads(
      readOf(sites, (listed) => listed),
      useBotLogins(botId),
      siteAccess
    ),
    add: (site) => {
      const id = botId();
      return changeSites(id, browserClient.addSite(id, site));
    },
    remove: (site) => {
      const id = botId();
      return changeSites(id, browserClient.removeSite(id, site));
    },
    signOut: (site) => {
      const id = botId();
      return changeSites(id, browserClient.revokeLogin(id, site));
    },
  };
}
