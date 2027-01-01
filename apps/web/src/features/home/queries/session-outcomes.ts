import { thrownResultErrorHasCode, throwOnErr } from '@core/util/result';
import { agentSessionOutcomeKeys } from '@queries/agent-session/keys';
import { queryClient } from '@queries/client';
import { Telemetry } from '@rox-one/observability';
import { agentHarnessServiceClient } from '@service-agent-harness/client';
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
} from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import type { SessionAsk } from '../core/session-ask';
import {
  canAnswer,
  type SessionOutcome,
  sessionOutcome,
} from '../core/session-outcome';

export type SessionReview = {
  outcome: SessionOutcome;
  /** The person may prompt the session, not only read it. */
  canEdit: boolean;
  ownerId: string;
};

const readHistory = async (sessionId: string) =>
  (await throwOnErr(() => agentHarnessServiceClient.foldedLog(sessionId)))
    .messages;

function sessionReviewQueryOptions(sessionId: string, revision: string) {
  return queryOptions({
    queryKey: agentSessionOutcomeKeys.session(sessionId)._ctx.revision(revision)
      .queryKey,
    // Only the outcome is kept: a session's history can be long.
    queryFn: async (): Promise<SessionReview> => {
      const [messages, session] = await Promise.all([
        readHistory(sessionId),
        throwOnErr(() => agentHarnessServiceClient.get(sessionId)),
      ]);
      return {
        outcome: sessionOutcome(messages),
        canEdit: session.canEdit,
        ownerId: session.ownerId,
      };
    },
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
    throwOnError: false,
  });
}

/** How a session's latest turn ended and whether the person may answer it. */
export function useSessionReviewQuery(
  sessionId: Accessor<string>,
  /** When the session last changed; a new one reads the outcome again. */
  revision: Accessor<string>
) {
  return useQuery(() => sessionReviewQueryOptions(sessionId(), revision()));
}

/** The server refuses a session the person has no grant on with a 401. */
export const isRefused = (error: unknown): boolean =>
  thrownResultErrorHasCode(error, 'UNAUTHORIZED') ||
  thrownResultErrorHasCode(error, 'FORBIDDEN');

export type SessionAnswer = {
  sessionId: string;
  /** The message the person read before answering. */
  messageKey: string;
  decision: 'approve' | 'request_change';
  prompt: string;
  /** Kept across retries of one answer, so a retry never prompts twice. */
  actionId: string;
};

/**
 * Sends the person's answer to a session's outcome as its next prompt. The
 * history is read again first: an answer to a message that is no longer the
 * latest one is not sent, and `moved_on` says so.
 */
export function useAnswerSession() {
  return useMutation(() => ({
    retry: false,
    mutationFn: (answer: SessionAnswer): Promise<'sent' | 'moved_on'> =>
      Telemetry.span('home_widgets.answer_session', async (span) => {
        span.setAttr('agent.session_id', answer.sessionId);
        span.setAttr('home_widgets.decision', answer.decision);
        // The trace context doesn't survive the wait for the history.
        const context = Telemetry.captureContext();
        const messages = await readHistory(answer.sessionId);
        // The first try arrived and only its response was lost.
        if (messages.some(({ requestId }) => requestId === answer.actionId)) {
          span.setAttr('home_widgets.answer', 'already_sent');
          return 'sent';
        }
        const now = sessionOutcome(messages);
        if (now.messageKey !== answer.messageKey || !canAnswer(now)) {
          span.setAttr('home_widgets.answer', 'moved_on');
          return 'moved_on';
        }
        const { status } = await throwOnErr(() =>
          context.run(() =>
            agentHarnessServiceClient.control(answer.sessionId, {
              type: 'prompt',
              prompt: answer.prompt,
              actionId: answer.actionId,
            })
          )
        );
        span.setAttr('home_widgets.answer', status);
        return 'sent';
      }),
    onSuccess: (_result, { sessionId }) =>
      queryClient.invalidateQueries({
        queryKey: agentSessionOutcomeKeys.session(sessionId).queryKey,
      }),
  }));
}

export type SessionAskAnswer = {
  sessionId: string;
  /** The request exactly as the person read it. */
  ask: SessionAsk;
  allow: boolean;
};

async function sendAskAnswer({ sessionId, ask, allow }: SessionAskAnswer) {
  const { target } = ask;
  if (target.kind === 'tool_approval') {
    const answered = await agentHarnessServiceClient.answerToolApproval(
      sessionId,
      target.approvalId,
      allow ? 'approve' : 'deny'
    );
    return answered.map(() => undefined);
  }
  const answered = await agentHarnessServiceClient.control(sessionId, {
    type: 'respondToPermission',
    requestId: target.requestId,
    answer: { kind: 'selected', optionId: allow ? target.allow : target.deny },
  });
  return answered.map(() => undefined);
}

/**
 * Answers one request for permission, once. The history is read again first:
 * unless the same request still waits there, word for word, nothing is sent
 * and `moved_on` says so.
 */
export function useAnswerSessionAsk() {
  return useMutation(() => ({
    retry: false,
    mutationFn: (answer: SessionAskAnswer): Promise<'sent' | 'moved_on'> =>
      Telemetry.span('home_widgets.answer_ask', async (span) => {
        span.setAttr('agent.session_id', answer.sessionId);
        span.setAttr('home_widgets.ask', answer.ask.target.kind);
        span.setAttr('home_widgets.decision', answer.allow ? 'allow' : 'deny');
        // The trace context doesn't survive the wait for the history.
        const context = Telemetry.captureContext();
        const now = sessionOutcome(await readHistory(answer.sessionId));
        if (now.ask?.key !== answer.ask.key) {
          span.setAttr('home_widgets.answer', 'moved_on');
          return 'moved_on';
        }
        const sent = await context.run(() => sendAskAnswer(answer));
        // Somebody answered between the reading and the sending.
        const late =
          sent.isErr() && sent.error.some(({ code }) => code === 'CONFLICT');
        if (!late) await throwOnErr(async () => sent);
        span.setAttr('home_widgets.answer', late ? 'moved_on' : 'sent');
        return late ? 'moved_on' : 'sent';
      }),
    onSettled: (_result, _error, { sessionId }) =>
      queryClient.invalidateQueries({
        queryKey: agentSessionOutcomeKeys.session(sessionId).queryKey,
      }),
  }));
}
