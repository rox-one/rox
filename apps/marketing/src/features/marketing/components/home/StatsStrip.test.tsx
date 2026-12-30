import { cleanup, render, screen } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatsStrip } from './StatsStrip';

vi.mock('../../primitives/motion', () => ({
  whenSeen: (_: Element, enter: () => void) => {
    enter();
    return () => {};
  },
}));

const data = (dataSource = 'live') => ({
  ok: true,
  json: async () => ({
    live: { onlineUsers: 4, totalRegistrations: 9 },
    tokensTotal: 20,
    dataSource,
  }),
});
const dot = () => document.querySelector('.rx-stats-dot');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('StatsStrip', () => {
  it('expires after two missed confirmations and recovers on a fresh response', async () => {
    vi.useFakeTimers();
    const unavailable = { ok: false, status: 503 };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(data())
        .mockResolvedValueOnce(unavailable)
        .mockResolvedValueOnce(unavailable)
        .mockResolvedValueOnce(data())
    );
    render(() => <StatsStrip />);
    await vi.advanceTimersByTimeAsync(0);
    expect(dot()).toBeTruthy();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(dot()).toBeTruthy();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(dot()).toBeNull();
    expect(screen.getByText('Обновлено 1 мин назад')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(dot()).toBeTruthy();
    expect(screen.queryByText(/мин назад/)).toBeNull();
  });

  it('keeps modelled figures labelled, even if refreshes fail', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(data('modelled'))
        .mockRejectedValue(new Error('offline'))
    );
    render(() => <StatsStrip />);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(dot()).toBeNull();
    expect(screen.getByText('Расчётные данные')).toBeTruthy();
    expect(screen.getByText('Обновлено 2 мин назад')).toBeTruthy();
  });
});
