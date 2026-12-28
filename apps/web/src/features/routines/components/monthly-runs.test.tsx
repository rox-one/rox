import { DEFAULT_LANGUAGE, setInterfaceLanguage } from '@app/lib/i18n';
import { cleanup, render, screen } from '@solidjs/testing-library';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { MonthlyRunsMeter } from './monthly-runs';

beforeAll(() => setInterfaceLanguage('en'));
afterAll(() => setInterfaceLanguage(DEFAULT_LANGUAGE));
afterEach(cleanup);

function show(used: number, limit: number | null) {
  render(() => (
    <MonthlyRunsMeter
      runs={{
        used,
        limit,
        freeRuns: 10_000,
        resetsAt: '2027-01-01T12:00:00Z',
      }}
    />
  ));
}

it('shows how many of the free runs a Free person has used', () => {
  show(1_234, 10_000);
  expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe(
    '1,234 of 10,000'
  );
  expect(
    screen.getByText('Free, with $1 of AI in each. Starts over on January 1.')
  ).toBeTruthy();
});

it('says when routines run again once the runs are used up', () => {
  show(10_000, 10_000);
  expect(screen.getByRole('status').textContent).toBe(
    'This month’s free runs are used up. Your routines run again from January 1, or right away on a paid plan.'
  );
});

it('counts on past the free runs on a plan without a limit', () => {
  show(12_400, null);
  expect(screen.getByText('12,400')).toBeTruthy();
  expect(screen.queryByRole('meter')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText(/^The first 10,000 are free/)).toBeTruthy();
});
