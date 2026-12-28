import { createRoot } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachSelectionLens, boxWithin } from './selection-lens';

vi.mock('./can-move', () => ({ canMove: () => true }));
vi.mock('./engines', () => ({
  motionEngines: () => undefined,
  warmUpMotion: () => {},
}));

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

  it('is the full one while the press still shrinks the option', () => {
    const scale = 0.94;
    const pressed = document.createElement('div');
    // Laid out at 160 and 4, 80 by 30, and drawn smaller around its middle.
    pressed.getBoundingClientRect = () =>
      new DOMRect(162.4, 4.9, 80 * scale, 30 * scale);
    Object.defineProperty(pressed, 'offsetWidth', { value: 80 });
    const box = boxWithin(pressed, elementAt(0, 0, 240));
    expect(box.x).toBeCloseTo(160);
    expect(box.y).toBeCloseTo(4);
    expect(box.width).toBeCloseTo(80);
    expect(box.height).toBeCloseTo(30);
  });

  it('takes the rounding of a fractional width for no scale', () => {
    const group = elementAt(0, 0, 240.4);
    expect(boxWithin(elementAt(160.25, 0, 80.15), group).x).toBe(160.25);
  });
});

describe('a trip of the lens', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ends in the right place also when a resize cuts it short', async () => {
    let report = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const group = elementAt(0, 0, 200);
    const lens = elementAt(0, 0, 200);
    Object.defineProperty(lens, 'offsetParent', { value: group });
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    Object.defineProperty(lens, 'animate', { value: animate });
    const first = elementAt(0, 0, 200);
    const second = elementAt(0, 40, 200);
    first.setAttribute('data-active', '');
    group.setAttribute('data-lens-group', '');
    group.append(lens, first, second);
    document.body.append(group);
    const dispose = createRoot((dispose) => {
      attachSelectionLens(group, lens, document.createElement('span'));
      return dispose;
    });
    report();
    expect(lens.style.transform).toBe('translate(0px, 0px)');

    first.removeAttribute('data-active');
    second.setAttribute('data-active', '');
    await Promise.resolve();
    report();
    expect(animate).toHaveBeenCalledOnce();
    // The goal is the resting style, whatever becomes of the animation.
    expect(lens.style.transform).toBe('translate(0px, 40px)');

    second.getBoundingClientRect = () => new DOMRect(0, 48, 200, 30);
    report();
    expect(cancel).toHaveBeenCalledOnce();
    expect(lens.style.transform).toBe('translate(0px, 48px)');
    dispose();
    group.remove();
  });
});

describe('the lens behind a chosen row', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is placed again when a row comes in above the choice', async () => {
    // As the browser does, reports a box once for each time it is observed.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly report: () => void) {}
        observe() {
          queueMicrotask(this.report);
        }
        unobserve() {}
        disconnect() {}
      }
    );
    const group = elementAt(0, 0, 200);
    group.dataset.lensGroup = '';
    const lens = document.createElement('span');
    Object.defineProperty(lens, 'offsetParent', { value: group });
    const row = elementAt(0, 0, 200);
    row.dataset.active = '';
    row.getBoundingClientRect = () =>
      new DOMRect(0, 30 * ([...group.children].indexOf(row) - 1), 200, 30);
    group.append(lens, row);
    document.body.append(group);

    const dispose = createRoot((disposeRoot) => {
      attachSelectionLens(group, lens, document.createElement('span'));
      return disposeRoot;
    });
    await vi.waitFor(() =>
      expect(getComputedStyle(lens).transform).toBe('translate(0px, 0px)')
    );
    row.before(document.createElement('div'));
    await vi.waitFor(() =>
      expect(getComputedStyle(lens).transform).toBe('translate(0px, 30px)')
    );
    dispose();
    group.remove();
  });
});
