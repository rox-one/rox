import { describe, expect, it } from 'vitest';
import { boxWithin } from './selection-lens';

/** An element of that place on the page, `scale` times its layout width. */
function elementAt(x: number, y: number, width: number, scale = 1) {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    new DOMRect(x, y, width * scale, 30 * scale);
  Object.defineProperty(element, 'offsetWidth', { value: Math.round(width) });
  return element;
}

describe('the place of a chosen option in its group', () => {
  it('is measured from the group, also when that has scrolled', () => {
    const group = elementAt(100, 50, 240);
    group.scrollLeft = 12;
    expect(boxWithin(elementAt(260, 54, 80), group)).toEqual({
      x: 172,
      y: 4,
      width: 80,
      height: 30,
    });
  });

  it('is the final one while a menu still grows into place', () => {
    const scale = 0.95;
    const group = elementAt(106, 50, 240, scale);
    const box = boxWithin(elementAt(106 + 160 * scale, 50, 80, scale), group);
    expect(box.x).toBeCloseTo(160);
    expect(box.width).toBeCloseTo(80);
    expect(box.height).toBeCloseTo(30);
  });

  it('takes the rounding of a fractional width for no scale', () => {
    const group = elementAt(0, 0, 240.4);
    expect(boxWithin(elementAt(160.25, 0, 80.15), group).x).toBe(160.25);
  });
});
