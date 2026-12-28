import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createGraphicsEditor, type Point } from '../src/core';
import { attachPresencePointer } from '../src/loro/solid/pointer';

const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame'],
  });
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

function setup() {
  const editor = createGraphicsEditor();
  const surface = document.createElement('div');
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 800, 600)
  );
  const cursors: (Point | null)[] = [];
  const detach = attachPresencePointer(surface, editor, {
    setCursor: (point: Point | null) => cursors.push(point),
  });
  cleanups.push(() => {
    detach();
    editor.dispose();
  });
  const pointer = (type: string, x: number, y: number) =>
    surface.dispatchEvent(
      new MouseEvent(type, { clientX: x, clientY: y, bubbles: true })
    );
  return { editor, surface, cursors, pointer };
}

it('reports the last place of the pointer once a frame', () => {
  const { surface, cursors, pointer } = setup();
  pointer('pointermove', 10, 20);
  pointer('pointermove', 30, 40);
  expect(cursors).toEqual([]);

  vi.advanceTimersToNextFrame();

  expect(cursors).toEqual([{ x: 30, y: 40 }]);
  expect(surface.getBoundingClientRect).toHaveBeenCalledTimes(1);
});

it('follows the scene under a pointer that stays where it is', () => {
  const { editor, cursors, pointer } = setup();
  pointer('pointermove', 30, 40);
  vi.advanceTimersToNextFrame();

  editor.panBy({ x: 10, y: 0 });
  vi.advanceTimersToNextFrame();

  expect(cursors).toEqual([
    { x: 30, y: 40 },
    { x: 20, y: 40 },
  ]);
});

it('does not bring the cursor back after the pointer left', () => {
  const { cursors, pointer } = setup();
  pointer('pointermove', 30, 40);
  pointer('pointerleave', 30, 40);

  vi.advanceTimersToNextFrame();

  expect(cursors).toEqual([null]);
});
