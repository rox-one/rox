import { createRoot } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPageInUse } from './page-in-use';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const input = (type: string, buttons = 0) =>
  window.dispatchEvent(new MouseEvent(type, { buttons }));

it('is in use from an input until the hands rest', () => {
  createRoot((dispose) => {
    const inUse = createPageInUse();
    expect(inUse()).toBe(false);
    input('wheel');
    expect(inUse()).toBe(true);
    vi.advanceTimersByTime(600);
    input('keydown');
    vi.advanceTimersByTime(600);
    expect(inUse()).toBe(true);
    vi.advanceTimersByTime(600);
    expect(inUse()).toBe(false);
    dispose();
  });
});

it('stays in use while a button is held still', () => {
  createRoot((dispose) => {
    const inUse = createPageInUse();
    input('pointerdown', 1);
    vi.advanceTimersByTime(5_000);
    expect(inUse()).toBe(true);
    // The release happened outside the window: the next movement tells.
    input('pointermove');
    vi.advanceTimersByTime(1_000);
    expect(inUse()).toBe(false);
    dispose();
  });
});
