import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import {
  OnboardingPendingView,
  SLOW_PENDING_MS,
} from './onboarding-pending-view';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('offers a fresh start only once the session takes long', () => {
  vi.useFakeTimers();
  const startAgain = vi.fn();
  render(() => <OnboardingPendingView onStartAgain={startAgain} />);

  vi.advanceTimersByTime(SLOW_PENDING_MS - 1);
  expect(screen.queryByRole('button')).toBeNull();

  vi.advanceTimersByTime(1);
  fireEvent.click(screen.getByRole('button'));
  expect(startAgain).toHaveBeenCalledOnce();
});
