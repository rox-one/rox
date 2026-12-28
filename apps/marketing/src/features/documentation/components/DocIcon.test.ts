import { pages } from 'virtual:macro-docs';
import { expect, it } from 'vitest';
import { DOC_ICONS } from './DocIcon';

it('has a drawing for the icon of every guide', () => {
  expect(
    pages.filter(({ icon }) => !(icon in DOC_ICONS)).map(({ slug }) => slug)
  ).toEqual([]);
});
