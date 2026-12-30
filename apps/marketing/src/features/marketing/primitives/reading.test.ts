import { createRoot } from 'solid-js';
import { afterEach, expect, it, vi } from 'vitest';
import { followPointer } from './followPointer';
import { showProgress } from './motion';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('coalesces hover coordinates and cancels work on leave or cleanup', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const page = document.createElement('section');
  const card = page.appendChild(document.createElement('div'));
  card.className = 'rx-tile';
  document.body.appendChild(page);
  const geometry = vi.spyOn(card, 'getBoundingClientRect');
  const stop = createRoot((dispose) => {
    followPointer(page);
    return dispose;
  });
  const move = (clientX: number) =>
    card.dispatchEvent(
      new MouseEvent('pointermove', { clientX, bubbles: true })
    );
  for (let i = 0; i <= 50; i++) move(i);
  expect(geometry).not.toHaveBeenCalled();
  vi.advanceTimersByTime(30);
  expect(geometry).toHaveBeenCalledTimes(1);
  expect(card.style.getPropertyValue('--mx')).toBe('50px');
  move(120);
  card.dispatchEvent(new Event('pointerout', { bubbles: true }));
  vi.advanceTimersByTime(30);
  move(180);
  stop();
  vi.advanceTimersByTime(30);
  expect(geometry).toHaveBeenCalledTimes(1);
});

it('uses the actual scroll fraction without easing in the fallback', () => {
  vi.useFakeTimers();
  vi.stubGlobal('CSS', { supports: () => false });
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app-scroll-root';
  const line = root.appendChild(document.createElement('i'));
  Object.defineProperties(root, {
    clientHeight: { value: 500 },
    scrollHeight: { value: 1500 },
  });
  const stop = showProgress(line);
  root.scrollTop = 750;
  root.dispatchEvent(new Event('scroll'));
  vi.advanceTimersByTime(30);
  expect(line.style.transform).toBe('scaleX(0.75)');
  stop();
  expect(line.style.transform).toBe('');
});
