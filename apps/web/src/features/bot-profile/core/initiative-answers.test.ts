import type { BroughtProposal } from '@service-scheduled-action/generated/schemas';
import { describe, expect, it } from 'vitest';
import {
  broughtIn,
  canTakeBack,
  shownTitle,
  withAnswered,
} from './initiative-answers';

const brought = (
  id: string,
  change: Partial<BroughtProposal> = {}
): BroughtProposal => ({
  id,
  messageId: 'message-1',
  kind: 'brief',
  title: id,
  state: 'open',
  ...change,
});

describe('broughtIn', () => {
  it('keeps only what this message brought, in its order', () => {
    const all = [
      brought('new', { messageId: 'message-2' }),
      brought('first'),
      brought('second'),
    ];
    expect(broughtIn(all, 'message-1').map(({ id }) => id)).toEqual([
      'first',
      'second',
    ]);
  });
});

describe('withAnswered', () => {
  it('replaces the answered one and leaves the rest', () => {
    const answered = brought('first', { state: 'accepted' });
    expect(
      withAnswered([brought('first'), brought('second')], answered)
    ).toEqual([answered, brought('second')]);
  });
});

describe('canTakeBack', () => {
  it('leaves a whole kind to the settings and a started one alone', () => {
    const can = (change: Partial<BroughtProposal>) =>
      canTakeBack(brought('one', change));
    expect(can({ state: 'postponed' })).toBe(true);
    expect(can({ state: 'declined', declined: 'this' })).toBe(true);
    expect(can({ state: 'declined', declined: 'similar' })).toBe(true);
    expect(can({ state: 'declined', declined: 'kind' })).toBe(false);
    expect(can({ state: 'accepted' })).toBe(false);
    expect(can({ state: 'open' })).toBe(false);
  });
});

describe('shownTitle', () => {
  it('reads like the message that shows it', () => {
    expect(shownTitle('Reply to acme\\.example \\[today\\]')).toBe(
      'Reply to acme.example [today]'
    );
    expect(shownTitle('A \\\\ B, 1.5 at 10:30')).toBe('A \\ B, 1.5 at 10:30');
  });
});
