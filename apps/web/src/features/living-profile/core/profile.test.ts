import { describe, expect, it } from 'vitest';
import {
  accuracyPercent,
  factsRestingOnlyOn,
  freshness,
  growthMoments,
  type ProfileFact,
  unjudged,
} from './profile';

const fact = (patch: Partial<ProfileFact>): ProfileFact => ({
  id: 'fact',
  topic: 'rhythmFocus',
  area: 'rhythm',
  text: 'Does demanding work in the morning',
  status: 'guess',
  confidence: 60,
  sources: ['calendar'],
  noticedAt: '2026-06-01T08:00:00Z',
  supportedAt: '2026-06-01T08:00:00Z',
  ...patch,
});

describe('accuracyPercent', () => {
  it('is unknown before anything was checked', () => {
    expect(accuracyPercent({ hits: 0, checked: 0 })).toBeUndefined();
    expect(accuracyPercent({ hits: 2, checked: 3 })).toBe(67);
  });
});

describe('unjudged', () => {
  it('lists only guesses, newest first', () => {
    const facts = [
      fact({ id: 'old', noticedAt: '2026-05-01T08:00:00Z' }),
      fact({ id: 'agreed', status: 'confirmed' }),
      fact({ id: 'new', noticedAt: '2026-07-01T08:00:00Z' }),
    ];
    expect(unjudged(facts).map(({ id }) => id)).toEqual(['new', 'old']);
  });
});

describe('factsRestingOnlyOn', () => {
  it('counts guesses with no other source and spares what was agreed', () => {
    const facts = [
      fact({}),
      fact({ sources: ['calendar', 'tasks'] }),
      fact({ status: 'confirmed' }),
      fact({ sources: ['tasks'] }),
    ];
    expect(factsRestingOnlyOn('calendar', facts)).toBe(1);
  });
});

describe('freshness', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  it('fades to nothing in ninety days and never below', () => {
    expect(freshness('2026-06-01T00:00:00Z', now)).toBe(1);
    expect(freshness('2026-04-17T00:00:00Z', now)).toBeCloseTo(0.5);
    expect(freshness('2025-06-01T00:00:00Z', now)).toBe(0);
  });
});

describe('growthMoments', () => {
  const now = new Date('2026-06-09T00:00:00Z');
  it('ends now and never shows more steps than days', () => {
    expect(growthMoments('2026-06-01T00:00:00Z', now, 4)).toEqual([
      new Date('2026-06-03T00:00:00Z'),
      new Date('2026-06-05T00:00:00Z'),
      new Date('2026-06-07T00:00:00Z'),
      now,
    ]);
    expect(growthMoments('2026-06-07T00:00:00Z', now, 4)).toHaveLength(2);
    expect(growthMoments('2026-06-08T12:00:00Z', now, 4)).toEqual([]);
  });
});
