import { describe, expect, it } from 'vitest';
import { panelTargetOf } from './panel-target';

describe('panelTargetOf', () => {
  it('gives the object with the title kept beside it', () => {
    expect(
      panelTargetOf({ type: 'task', id: 't1' }, { id: 't1', title: 'Report' })
    ).toEqual({ type: 'task', id: 't1', title: 'Report' });
  });

  it('drops a title that belongs to another object', () => {
    expect(
      panelTargetOf({ type: 'task', id: 't2' }, { id: 't1', title: 'Report' })
    ).toEqual({ type: 'task', id: 't2', title: 't2' });
  });

  it('is undefined without a whole reference', () => {
    expect(panelTargetOf({ type: 'task' }, undefined)).toBeUndefined();
    expect(panelTargetOf({ id: 't1' }, undefined)).toBeUndefined();
    expect(panelTargetOf({ type: 'none' }, undefined)).toBeUndefined();
  });
});
