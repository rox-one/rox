import { livingProfileKeys } from '@app/features/living-profile/queries/keys';
import { fireAndForget } from '@core/util/fireAndForget';
import { queryClient } from '@queries/client';
import { queryReadyGate } from '@queries/gate';
import type {
  AskedQuestion,
  QuestionAnswer,
} from '@service-scheduled-action/generated/schemas';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import { type Accessor, createMemo } from 'solid-js';
import { read, type Sent, send } from './http';
import { botProfileKeys } from './keys';

const HOST = 'scheduled-action';
/** A bot asks at any time; answers come from other devices too. */
const POLL_MS = 30_000;

function questionsQueryOptions(botId: string | undefined) {
  return queryOptions({
    queryKey: botProfileKeys.initiativeQuestions(botId ?? '').queryKey,
    queryFn: ({ signal }) =>
      read<AskedQuestion[]>(
        HOST,
        `/scheduled-actions/initiative/bots/${botId ?? ''}/questions`,
        signal
      ),
    enabled: botId !== undefined,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    // A poll must not close an answer that is being written.
    reconcile: 'id',
  });
}

/** What the viewer's bot asked them; empty until it is read. */
export function useAskedQuestions(
  botId: Accessor<string | undefined>
): Accessor<AskedQuestion[]> {
  const questions = useQuery(() => questionsQueryOptions(botId()));
  return createMemo(() => (queryReadyGate(questions) ? questions.data : []));
}

export function refreshAskedQuestions(botId: string): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: questionsQueryOptions(botId).queryKey,
  });
}

/** Keeps the viewer's answer to a question of `botId` in their profile. */
export async function answerAskedQuestion(
  botId: string,
  questionId: string,
  answer: QuestionAnswer
): Promise<Sent<AskedQuestion>> {
  const { queryKey } = questionsQueryOptions(botId);
  // A poll that started before the answer would put the old state back.
  await queryClient.cancelQueries({ queryKey });
  const sent = await send<AskedQuestion>(
    HOST,
    'POST',
    `/scheduled-actions/initiative/questions/${questionId}/answer`,
    answer
  );
  if (!sent.ok) {
    // Another device may have answered first.
    await refreshAskedQuestions(botId);
    return sent;
  }
  queryClient.setQueryData(queryKey, (questions) =>
    questions?.map((one) => (one.id === sent.data.id ? sent.data : one))
  );
  fireAndForget(
    queryClient.invalidateQueries({ queryKey: livingProfileKeys._def }),
    'bot-profile'
  );
  return sent;
}
