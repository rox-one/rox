import { fireAndForget } from '@core/util/fireAndForget';
import { queryClient } from '@queries/client';
import { queryReadyGate } from '@queries/gate';
import type {
  BroughtProposal,
  LookRecord,
  ProposalAnswer,
  Refusal,
} from '@service-scheduled-action/generated/schemas';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import { type Accessor, createMemo } from 'solid-js';
import type { InitiativeHistorySource } from '../context/bot-profile-context';
import { withAnswered } from '../core/initiative-answers';
import { outcomeOf, read, readOf, type Sent, send } from './http';
import { botProfileKeys } from './keys';

const HOST = 'scheduled-action';
/** A bot writes on its own at any time; answers come from other devices too. */
const POLL_MS = 30_000;

const botPath = (botId: string) =>
  `/scheduled-actions/initiative/bots/${botId}`;

function proposalsQueryOptions(botId: string | undefined) {
  return queryOptions({
    queryKey: botProfileKeys.initiativeProposals(botId ?? '').queryKey,
    queryFn: ({ signal }) =>
      read<BroughtProposal[]>(
        HOST,
        `${botPath(botId ?? '')}/proposals`,
        signal
      ),
    enabled: botId !== undefined,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    // A poll must not close a menu that is open.
    reconcile: 'id',
  });
}

function refusalsQueryOptions(botId: string) {
  return queryOptions({
    queryKey: botProfileKeys.initiativeRefusals(botId).queryKey,
    queryFn: ({ signal }) =>
      read<Refusal[]>(HOST, `${botPath(botId)}/refusals`, signal),
    refetchOnMount: 'always',
  });
}

function looksQueryOptions(botId: string) {
  return queryOptions({
    queryKey: botProfileKeys.initiativeLooks(botId).queryKey,
    queryFn: ({ signal }) =>
      read<LookRecord[]>(HOST, `${botPath(botId)}/looks`, signal),
    refetchOnMount: 'always',
  });
}

/** What the viewer's bot brought lately; empty until it is read. */
export function useBroughtProposals(
  botId: Accessor<string | undefined>
): Accessor<BroughtProposal[]> {
  const proposals = useQuery(() => proposalsQueryOptions(botId()));
  return createMemo(() => (queryReadyGate(proposals) ? proposals.data : []));
}

export function refreshBroughtProposals(botId: string): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: proposalsQueryOptions(botId).queryKey,
  });
}

function refreshSettings(botId: string): Promise<unknown> {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: botProfileKeys.initiative(botId).queryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: botProfileKeys.initiativeRefusals(botId).queryKey,
    }),
  ]);
}

/** Keeps the viewer's answer to what `botId` brought. */
export async function answerBroughtProposal(
  botId: string,
  proposalId: string,
  answer: ProposalAnswer
): Promise<Sent<BroughtProposal>> {
  const { queryKey } = proposalsQueryOptions(botId);
  // A poll that started before the answer would put the old state back.
  await queryClient.cancelQueries({ queryKey });
  const sent = await send<BroughtProposal>(
    HOST,
    'POST',
    `/scheduled-actions/initiative/proposals/${proposalId}/answer`,
    answer
  );
  if (!sent.ok) {
    // Another device may have answered first.
    await refreshBroughtProposals(botId);
    return sent;
  }
  queryClient.setQueryData(
    queryKey,
    (proposals) => proposals && withAnswered(proposals, sent.data)
  );
  // Refusing, and taking it back, change what settings open beside the chat
  // show: what the bot may bring, and what it may not.
  if (answer.answer === 'decline' || answer.answer === 'reopen')
    fireAndForget(refreshSettings(botId), 'bot-profile');
  return sent;
}

export function useInitiativeHistory(
  botId: Accessor<string>
): InitiativeHistorySource {
  const refusals = useQuery(() => refusalsQueryOptions(botId()));
  const looks = useQuery(() => looksQueryOptions(botId()));

  return {
    refusals: readOf(refusals, (found) => found),
    looks: readOf(looks, (found) => found),
    forget: async (refusalId) => {
      const id = botId();
      const sent = await send(
        HOST,
        'DELETE',
        `/scheduled-actions/initiative/refusals/${refusalId}`
      );
      if (sent.ok)
        queryClient.setQueryData(refusalsQueryOptions(id).queryKey, (found) =>
          found?.filter((refusal) => refusal.id !== refusalId)
        );
      return outcomeOf(sent);
    },
  };
}
