import { cleanup, render } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { DrawnCheck } from './DrawnCheck';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  true,
  false,
])('shows the whole mark at rest and hides it from readers (justDone=%s)', (justDone) => {
  const { container } = render(() => (
    <DrawnCheck justDone={justDone} class="text-accent" />
  ));
  const svg = container.querySelector('svg');
  const stroke = container.querySelector('path');
  expect(svg?.getAttribute('aria-hidden')).toBe('true');
  expect(svg?.classList.contains('text-accent')).toBe(true);
  // One dash as long as the path: without an effect nothing is missing.
  expect(stroke?.getAttribute('stroke-dasharray')).toBe('1 2');
  expect(stroke?.style.strokeDashoffset ?? '').toBe('');
});
