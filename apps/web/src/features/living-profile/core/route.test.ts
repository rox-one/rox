import { describe, expect, it } from 'vitest';
import { type ProfilePlace, profilePath, profilePlace } from './route';

const PLACES: ProfilePlace[] = [
  { kind: 'twin' },
  { kind: 'sign' },
  { kind: 'sources' },
  { kind: 'area', area: 'rhythm' },
  { kind: 'source', source: 'github' },
  { kind: 'fact', id: '0199-a' },
];

describe('profile addresses', () => {
  it.each(PLACES)('round-trips $kind', (place) => {
    const [, , section, item] = profilePath(place).split('/');
    expect(profilePlace(section, item)).toEqual(place);
  });

  it.each([
    ['unknown', undefined],
    ['area', 'health'],
    ['sources', 'slack'],
    ['fact', undefined],
  ])('names nothing for %s/%s', (section, item) => {
    expect(profilePlace(section, item)).toBeUndefined();
  });
});
