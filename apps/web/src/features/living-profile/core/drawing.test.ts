import { describe, expect, it } from 'vitest';
import { drawRivers, drawSign, drawTwin, smallSignLines } from './drawing';
import type { SourceProgress } from './profile';

describe('drawTwin', () => {
  it('draws no expected contour where nothing was checked', () => {
    const drawing = drawTwin(() => ({ hits: 0, checked: 0 }));
    expect(drawing.expectedEdge).toBe('');
    expect(drawing.misses).toEqual([]);
    expect(drawing.labels).toHaveLength(12);
  });

  it('lays both contours on each other when every guess came true', () => {
    const drawing = drawTwin(() => ({ hits: 4, checked: 4 }));
    expect(drawing.expectedEdge).toBe(drawing.actualEdge);
  });

  it('marks misses only near the area that had them', () => {
    const drawing = drawTwin((area) =>
      area === 'people' ? { hits: 1, checked: 4 } : { hits: 4, checked: 4 }
    );
    expect(drawing.misses.length).toBeGreaterThan(0);
    expect(drawing.misses.length).toBeLessThan(30);
  });
});

describe('drawSign', () => {
  it('has a petal per area and a line per fact', () => {
    const petals = drawSign((area) =>
      area === 'work' ? [{ length: 0.5, brightness: 1 }] : []
    );
    expect(petals).toHaveLength(12);
    expect(petals.flatMap((petal) => petal.lines)).toHaveLength(1);
  });

  it('shows a little of everything known where there is little room', () => {
    const progress = (facts: number) => ({
      area: 'work' as const,
      facts,
      confirmed: 0,
      confidence: 50,
      gaps: [],
      accuracy: { hits: 0, checked: 0 },
    });
    expect(smallSignLines(undefined)).toEqual([]);
    expect(smallSignLines(progress(0))).toEqual([]);
    expect(smallSignLines(progress(1))).toHaveLength(1);
    expect(smallSignLines(progress(300))).toHaveLength(7);
  });
});

describe('drawRivers', () => {
  const source = (patch: Partial<SourceProgress>): SourceProgress => ({
    source: 'tasks',
    enabled: true,
    areas: [],
    accuracy: { hits: 0, checked: 0 },
    ...patch,
  });

  it('keeps every node inside the drawing, also without any fact', () => {
    for (const sources of [
      [],
      [source({ areas: [{ area: 'work', facts: 40 }] })],
    ]) {
      const { height, sources: left, areas: right } = drawRivers(sources);
      for (const nodes of [left, right]) {
        const last = nodes[nodes.length - 1];
        expect(last.top + last.height).toBeLessThanOrEqual(height + 0.001);
      }
    }
  });

  it('draws a ribbon only for what was told', () => {
    const { ribbons } = drawRivers([
      source({
        areas: [
          { area: 'work', facts: 2 },
          { area: 'goals', facts: 0 },
        ],
      }),
    ]);
    expect(ribbons).toMatchObject([
      { source: 'tasks', area: 'work', facts: 2 },
    ]);
  });
});
