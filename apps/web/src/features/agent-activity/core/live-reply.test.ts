import { setInterfaceLanguage } from '@app/lib/i18n';
import type { SessionMetadata } from '@service-agent-fold/generated/types';
import { afterEach, describe, expect, it } from 'vitest';
import { pendingToolApprovals, waitingApprovalRow } from './live-reply';

afterEach(() => {
  setInterfaceLanguage('en');
});

function metadataWithApproval(
  turn: number,
  state: 'running' | 'blocked' = 'blocked'
): SessionMetadata {
  return {
    turn: state,
    pendingInteractions: [
      {
        kind: 'tool_approval',
        turn,
        approvalId: 'req-1',
        serverSlug: 'rox-api',
        serverName: 'Rox',
        toolName: 'channels.get_or_create_dm',
        requestedBy: null,
      },
      {
        kind: 'elicitation',
        turn,
        requestId: 'ask-1',
        toolCall: null,
        message: 'Which branch?',
        request: { kind: 'form', schema: {} },
      },
    ],
  } as unknown as SessionMetadata;
}

describe('pendingToolApprovals', () => {
  it('returns only tool_approval interactions matching the active turn', () => {
    const meta = metadataWithApproval(2);
    expect(
      pendingToolApprovals(meta, 2).map((item) => item.approvalId)
    ).toEqual(['req-1']);
    expect(pendingToolApprovals(meta, 1)).toEqual([]);
  });

  it('matches when the open reply has not arrived yet and the turn is blocked', () => {
    expect(
      pendingToolApprovals(metadataWithApproval(2, 'blocked'), undefined).map(
        (item) => item.approvalId
      )
    ).toEqual(['req-1']);
    expect(
      pendingToolApprovals(metadataWithApproval(2, 'running'), undefined)
    ).toEqual([]);
  });
});

describe('waitingApprovalRow', () => {
  it('tells the owner the bot is waiting for their approval in English and Russian', () => {
    setInterfaceLanguage('en');
    expect(waitingApprovalRow('Owner', true).label).toBe(
      'Waiting for your approval'
    );
    setInterfaceLanguage('ru');
    expect(waitingApprovalRow('Owner', true).label).toBe(
      'Ждёт вашего разрешения'
    );
  });

  it('names the owner for other viewers', () => {
    setInterfaceLanguage('en');
    expect(waitingApprovalRow('Ada', false).label).toBe(
      'Waiting for Ada to approve'
    );
    expect(waitingApprovalRow(undefined, false).label).toBe(
      'Waiting for the session owner to approve'
    );
  });
});
