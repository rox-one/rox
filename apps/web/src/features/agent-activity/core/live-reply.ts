import { type TranslationKey, t } from '@app/lib/i18n';
import type {
  ActivityRow,
  FoldedMessage,
  PendingInteraction,
  Segment,
  SessionMetadata,
  TurnPhase,
} from '@service-agent-fold/generated/types';

/** The reply an agent is still writing; the latest when there are several. */
export function openReply(
  messages: readonly FoldedMessage[]
): FoldedMessage | undefined {
  return messages.findLast(
    (message) => message.author.kind === 'agent' && message.stop === null
  );
}

/** The agent's reply to `turn`: the reply a posted message's steps belong to. */
export function replyToTurn(
  messages: readonly FoldedMessage[],
  turn: number
): FoldedMessage | undefined {
  return messages.find(
    (message) => message.author.kind === 'agent' && message.turn === turn
  );
}

/** The run of steps the agent is in the middle of, when it is in one. */
export function openRun(reply: FoldedMessage | undefined): Segment | undefined {
  const last = reply?.segments.at(-1);
  return last?.kind === 'activity' && !last.sealed ? last : undefined;
}

/** The live rows of one activity segment, by the index the server posted. */
export function segmentRows(
  reply: FoldedMessage,
  segment: number
): ActivityRow[] | undefined {
  const found = reply.segments.find((candidate) => candidate.index === segment);
  return found?.kind === 'activity' ? found.rows : undefined;
}

/** Held tool-approval requests waiting on the current turn. */
export function pendingToolApprovals(
  metadata: SessionMetadata | undefined,
  turn: number | undefined
): Extract<PendingInteraction, { kind: 'tool_approval' }>[] {
  const interactions = metadata?.pendingInteractions ?? [];
  return interactions.filter(
    (
      request
    ): request is Extract<PendingInteraction, { kind: 'tool_approval' }> =>
      request.kind === 'tool_approval' &&
      (turn !== undefined
        ? request.turn === turn
        : metadata?.turn === 'blocked')
  );
}

/** Status step shown while a bot's turn is held waiting for its owner's approval. */
export function waitingApprovalRow(
  ownerLabel: string | undefined,
  isOwner: boolean
): ActivityRow {
  return {
    id: 'waiting-approval',
    label: isOwner
      ? t('agentSession.waitingYourApproval')
      : t('agentSession.waitingOwner', {
          owner: ownerLabel ?? t('agentSession.sessionOwner'),
        }),
    detail: null,
    status: 'running',
  };
}

const PHASE_LINES = {
  thinking: 'agentSession.thinking',
  writing: 'agentSession.writing',
  working: 'agentSession.working',
  waiting: 'agentSession.waitingAnswer',
} as const satisfies Record<TurnPhase, TranslationKey>;

/**
 * What a turn is doing, as a step: all its typing tells a viewer who cannot
 * read the session, and what a typing row says between runs.
 */
export function phaseRow(phase: TurnPhase): ActivityRow {
  return {
    id: phase,
    label: t(PHASE_LINES[phase]),
    detail: null,
    status: 'running',
  };
}
