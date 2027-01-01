import { queryClient } from '@queries/client';
import type { BotComputer } from '@service-storage/generated/schemas/botComputer';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import {
  type BotBrowser,
  parseComputerLink,
  type ScreenMode,
} from '../browser/browser';
import type { BrowserSource, Outcome } from '../context/bot-profile-context';
import { machinePollMs } from './browser';
import { outcomeOf, read, readOf, type Sent, send } from './http';
import { botProfileKeys } from './keys';

const HOST = 'document-storage-service';

const computerPath = (botId: string) =>
  `/bots/${encodeURIComponent(botId)}/computer`;
const sessionPath = (botId: string, sessionId: string) =>
  `${computerPath(botId)}/sessions/${encodeURIComponent(sessionId)}`;

/** A computer as the places that show a browser know one. It is on no site, and
 *  the bot never waits at it for its owner. */
function asBrowser(computer: BotComputer): BotBrowser {
  const { available, session } = computer;
  return {
    available,
    session: session
      ? { ...session, host: null, url: null, request: null }
      : null,
  };
}

function computerQueryOptions(botId: string, botWorks: boolean) {
  return queryOptions({
    queryKey: botProfileKeys.computer(botId).queryKey,
    queryFn: async ({ signal }) =>
      asBrowser(await read<BotComputer>(HOST, computerPath(botId), signal)),
    refetchInterval: (query) => machinePollMs(query.state.data, botWorks),
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

/** Reads the computer again whatever the answer: a refusal means that what is
 *  shown is old. */
async function changeComputer(
  botId: string,
  change: Promise<Sent<unknown>>
): Promise<Outcome> {
  const sent = await change;
  await queryClient.invalidateQueries({
    queryKey: botProfileKeys.computer(botId).queryKey,
  });
  return outcomeOf(sent);
}

/** The bot's own computer, seen and controlled the way its browser is. */
export function useComputerSource(
  botId: Accessor<string>,
  /** Whether the bot is at work, as far as the caller can tell. */
  botWorks: Accessor<boolean> = () => false
): BrowserSource {
  const query = useQuery(() => computerQueryOptions(botId(), botWorks()));

  return {
    machine: 'computer',
    browser: readOf(query, (computer) => computer),
    // In a frame of our own, which every shell shows.
    showsScreen: true,
    // Not a query or a mutation: either would keep the link in its cache.
    openScreen: async (sessionId: string, mode: ScreenMode) => {
      const sent = await send<{ url: string }>(
        HOST,
        'POST',
        `${sessionPath(botId(), sessionId)}/screen`,
        { mode }
      );
      return sent.ok && parseComputerLink(sent.data.url)
        ? { ok: true, url: sent.data.url }
        : { ok: false };
    },
    // Nothing on a computer depends on being watched.
    watching: async () => undefined,
    take: (sessionId) => {
      const id = botId();
      return changeComputer(
        id,
        send(HOST, 'POST', `${sessionPath(id, sessionId)}/takeover`)
      );
    },
    handBack: (sessionId) => {
      const id = botId();
      return changeComputer(
        id,
        send(HOST, 'POST', `${sessionPath(id, sessionId)}/handback`)
      );
    },
    close: (sessionId) => {
      const id = botId();
      return changeComputer(
        id,
        send(HOST, 'DELETE', sessionPath(id, sessionId))
      );
    },
  };
}
