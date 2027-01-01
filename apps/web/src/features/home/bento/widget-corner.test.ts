import { expect, it } from 'vitest';
import { nearestSpan } from './WidgetCorner';

it('snaps a pulled corner to the nearest width', () => {
  expect([0, 0.35, 0.45, 0.6, 0.8, 0.9, 1.4].map(nearestSpan)).toEqual([
    '1/3',
    '1/3',
    '1/2',
    '2/3',
    '2/3',
    'full',
    'full',
  ]);
});
