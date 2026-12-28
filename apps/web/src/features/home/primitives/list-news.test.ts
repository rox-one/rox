import type { EntityData } from '@entity';
import { describe, expect, it } from 'vitest';
import { compareLists } from './list-news';

const session = (id: string, turnState: string): EntityData => ({
  type: 'agent_session',
  id,
  name: id,
  ownerId: 'user',
  botId: 'bot',
  status: 'ready',
  turnState,
});

const newsAfter = (before: EntityData[], after: EntityData[]) => {
  const { news } = compareLists(compareLists(undefined, before).known, after);
  return { arrived: [...news.arrived], finished: [...news.finished] };
};

describe('compareLists', () => {
  it('has no news about a list it sees for the first time', () => {
    const { news } = compareLists(undefined, [session('a', 'idle')]);
    expect([news.arrived.size, news.finished.size]).toEqual([0, 0]);
  });

  it('tells an added session and one that has finished', () => {
    expect(
      newsAfter(
        [session('a', 'running'), session('b', 'idle')],
        [session('new', 'running'), session('a', 'idle'), session('b', 'idle')]
      )
    ).toEqual({ arrived: ['new'], finished: ['a'] });
  });

  it('does not call a failure finished', () => {
    expect(
      newsAfter([session('a', 'running')], [session('a', 'failed')]).finished
    ).toEqual([]);
  });

  it('takes many new rows for a refresh', () => {
    const many = ['x', 'y', 'z'].map((id) => session(id, 'idle'));
    expect(newsAfter([session('a', 'idle')], many).arrived).toEqual([]);
  });
});
