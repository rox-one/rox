import { describe, expect, it } from 'vitest';
import { hoursBetween, looksChoices, toggledKind } from './initiative';

describe('toggledKind', () => {
  it('adds and takes away one kind in the order they are shown', () => {
    expect(toggledKind(['insight'], 'brief')).toEqual(['brief', 'insight']);
    expect(toggledKind(['brief', 'insight'], 'brief')).toEqual(['insight']);
  });
});

describe('looksChoices', () => {
  it('keeps a saved number that is not among the usual ones', () => {
    expect(looksChoices(3)).toEqual([1, 2, 3, 5, 10]);
    expect(looksChoices(4)).toEqual([1, 2, 3, 4, 5, 10]);
  });
});

describe('hoursBetween', () => {
  it('includes both ends', () => {
    expect(hoursBetween(22, 24)).toEqual([22, 23, 24]);
  });
});
