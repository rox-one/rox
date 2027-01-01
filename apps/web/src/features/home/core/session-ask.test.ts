import type { FoldedMessage } from '@service-agent-fold/generated/types';
import { describe, expect, it } from 'vitest';
import { sessionAsk } from './session-ask';

type Part = FoldedMessage['parts'][number];

const message = (parts: Part[], key = '0:agent'): FoldedMessage => ({
  agentSessionId: 'session',
  key,
  turn: 0,
  author: { kind: 'agent' },
  requestId: null,
  parts,
  stop: null,
  pending: false,
  segments: [],
  phase: null,
  postedAt: null,
});

const call = (detail: object, id = 'call') =>
  ({
    kind: 'tool_use',
    id,
    name: { kind: 'native', name: 'Bash' },
    status: 'pending',
    detail,
  }) as Part;
const command = (text: string | null) =>
  call({ kind: 'terminal', command: text, output: null, exitCode: null });

const ONCE = [
  { id: 'yes', name: 'Allow', kind: 'allow_once' },
  { id: 'always', name: 'Always', kind: 'allow_always' },
  { id: 'no', name: 'Deny', kind: 'reject_once' },
] as const;
const permission = (changes: object = {}) =>
  ({
    kind: 'permission',
    requestId: 7,
    toolCall: 'call',
    options: [...ONCE],
    outcome: { kind: 'pending' },
    ...changes,
  }) as Part;
const held = (changes: object = {}) =>
  ({
    kind: 'tool_approval',
    approvalId: 'approval',
    serverSlug: 'mail',
    serverName: 'Mail',
    toolName: 'UpdateDraft',
    arguments: { draft: 'd1' },
    requestedBy: null,
    status: 'pending',
    ...changes,
  }) as Part;

describe('sessionAsk', () => {
  it('shows a command whole with the one-time answers to it', () => {
    expect(
      sessionAsk(message([command('npm test'), permission()]))
    ).toMatchObject({
      action: { kind: 'command' },
      text: 'npm test',
      target: { kind: 'permission', requestId: 7, allow: 'yes', deny: 'no' },
    });
  });

  it('shows a held call with its arguments', () => {
    expect(sessionAsk(message([held()]))).toMatchObject({
      action: { kind: 'held', tool: 'UpdateDraft' },
      text: '{\n  "draft": "d1"\n}',
      target: { kind: 'tool_approval', approvalId: 'approval' },
    });
    expect(sessionAsk(message([held({ arguments: {} })]))?.text).toBe('');
  });

  it.each([
    ['a command that is not known', [command(null), permission()]],
    ['a command too long to show', [command('x'.repeat(601)), permission()]],
    ['a command of too many lines', [command('a\n'.repeat(12)), permission()]],
    ['hidden characters', [command('rm a\u202eb'), permission()]],
    ['a carriage return', [command('rm -rf a\rls'), permission()]],
    ['a call that is not in the history', [permission()]],
    [
      'an edit, whose text is not shown',
      [call({ kind: 'edit', diffs: [{ path: 'a.ts' }] }), permission()],
    ],
    [
      'a move, whose direction is not known',
      [call({ kind: 'move', paths: ['a', 'b'] }), permission()],
    ],
    [
      'two one-time answers of a kind',
      [command('ls'), permission({ options: [...ONCE, ONCE[0]] })],
    ],
    ['arguments that are not known', [held({ arguments: null })]],
    ["a hold on the agent's permissions", [held({ serverSlug: 'macro-sdk' })]],
    ['a request already answered', [held({ status: 'approved' })]],
    [
      'a permission already given',
      [
        command('ls'),
        permission({ outcome: { kind: 'selected', optionId: 'yes' } }),
      ],
    ],
  ])('leaves to the session %s', (_what, parts) => {
    expect(sessionAsk(message(parts))).toBeUndefined();
  });

  it('tells apart two requests that carry one id', () => {
    const key = (text: string, messageKey?: string) =>
      sessionAsk(message([command(text), permission()], messageKey))?.key;
    expect(key('ls')).toBe(key('ls'));
    expect(key('ls')).not.toBe(key('rm -rf .'));
    expect(key('ls')).not.toBe(key('ls', '1:agent'));
  });
});
