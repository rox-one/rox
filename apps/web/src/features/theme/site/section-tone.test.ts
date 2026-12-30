import { describe, expect, it } from 'vitest';
import { sectionTone } from './section-tone';

describe('sectionTone', () => {
  it('names a section by its id and an opened item by its kind', () => {
    expect(sectionTone({ type: 'component', id: 'tasks' })).toBe('task');
    expect(sectionTone({ type: 'email', id: 'thread-1' })).toBe('mail');
  });

  it('does not read the id of an item as a section', () => {
    expect(sectionTone({ type: 'chat', id: 'tasks' })).toBeUndefined();
  });

  it('leaves the rest to the accent of the theme', () => {
    expect(sectionTone({ type: 'component', id: 'agents' })).toBeUndefined();
    expect(
      sectionTone({ type: 'component', id: 'constructor' })
    ).toBeUndefined();
  });
});
