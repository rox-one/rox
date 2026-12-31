import { expect, it } from 'vitest';
import type { Property } from '../types';
import { formatPropertyValue } from './formatting';

const owner = { displayName: 'Owner', valueType: 'STRING' } as Property;

it('shows an owner by name, never by the address in their id', () => {
  expect(formatPropertyValue(owner, 'macro|sam@example.com')).toBe('sam');
});

it('leaves a typed owner as it is', () => {
  expect(formatPropertyValue(owner, 'Design team')).toBe('Design team');
});
