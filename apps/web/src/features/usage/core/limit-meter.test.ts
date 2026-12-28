import { describe, expect, it } from 'vitest';
import { limitLevel, limitPercent, litSegments } from './limit-meter';

describe('limit meter', () => {
  it('keeps the share between nothing and the whole limit', () => {
    expect(limitPercent(12_500_000, 50_000_000)).toBe(25);
    expect(limitPercent(60_000_000, 50_000_000)).toBe(100);
    expect(limitPercent(-1, 50_000_000)).toBe(0);
  });

  it('reads a zero limit as reached', () => {
    expect(limitPercent(0, 0)).toBe(100);
  });

  it('changes level at the warning and at the limit', () => {
    expect(limitLevel(79.9, 80)).toBe('calm');
    expect(limitLevel(80, 80)).toBe('near');
    expect(limitLevel(100, 80)).toBe('reached');
  });

  it('never shows a small spend as nothing or an unreached limit as full', () => {
    expect(litSegments(0, 40)).toBe(0);
    expect(litSegments(0.01, 40)).toBe(1);
    expect(litSegments(50, 40)).toBe(20);
    expect(litSegments(99.9, 40)).toBe(39);
    expect(litSegments(100, 40)).toBe(40);
  });
});
