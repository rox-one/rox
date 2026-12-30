import { expect, it } from 'vitest';
import { readPublicStatsRow } from './public-stats-row';

const answer = (profile: object) => ({
  rank: 4,
  updatedAt: '2026-12-28T09:00:00Z',
  profile,
});

it('reads the own row', () => {
  expect(
    readPublicStatsRow(
      'anna',
      answer({ isSelf: true, metrics: { tokensTotal: 1200 } })
    )
  ).toEqual({
    state: 'found',
    handle: 'anna',
    tokens: 1200,
    rank: 4,
    updatedAt: '2026-12-28T09:00:00Z',
  });
});

it('never takes a namesake for the reader', () => {
  expect(
    readPublicStatsRow(
      'anna',
      answer({ isSelf: false, metrics: { tokensTotal: 1200 } })
    )
  ).toEqual({ state: 'none' });
});

it('gives no number when the site answers with something else', () => {
  for (const odd of [
    null,
    'down',
    {},
    answer({ isSelf: true }),
    answer({ isSelf: true, metrics: { tokensTotal: '1200' } }),
  ]) {
    expect(readPublicStatsRow('anna', odd)).toEqual({ state: 'unreachable' });
  }
});
