import { MemoryRouter, Route } from '@solidjs/router';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ChangelogPage from './ChangelogPage';

vi.mock('../../../app/utils/utilSeo', () => ({ setPageSeo: vi.fn() }));

let reachEnd: () => void;
let isNearEnd: boolean;

beforeEach(() => {
  isNearEnd = false;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
        reachEnd = () => notify([{ isIntersecting: true }]);
      }
      observe() {
        if (isNearEnd) queueMicrotask(reachEnd);
      }
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = () =>
  render(() => (
    <MemoryRouter>
      <Route path="*" component={ChangelogPage} />
    </MemoryRouter>
  ));
const dates = () =>
  [...document.querySelectorAll('time')].map((time) => time.dateTime);

it('adds the next month when the reader comes near the end', async () => {
  show();
  const before = dates();
  expect(before.some((date) => date < '2026-07')).toBe(false);

  reachEnd();
  await waitFor(() => expect(dates().at(-1)).toBe('2026-06-01'));
  expect(dates().slice(0, before.length)).toEqual(before);
});

it('goes on to the first date while the end stays in view', async () => {
  isNearEnd = true;
  show();
  await waitFor(() => expect(dates().at(-1)).toBe('2025-12-02'));
  expect(dates()).toEqual(dates().toSorted().reverse());
  expect(new Set(dates()).size).toBe(dates().length);
});

it('has no link to a separate page of earlier changes', () => {
  show();
  expect(screen.queryByText('Более ранние изменения')).toBeNull();
});

it('lists a date by area first and by kind inside it', () => {
  show();
  const day = document.querySelector('article');
  const areas = [...(day?.querySelectorAll('h3') ?? [])].map(
    (heading) => heading.textContent
  );
  expect(new Set(areas).size).toBe(areas.length);
  for (const area of day?.querySelectorAll('section') ?? []) {
    const kinds = [...area.querySelectorAll('h4')].map(
      (heading) => heading.textContent ?? ''
    );
    const order = ['Новое', 'Улучшено', 'Исправлено'];
    expect(kinds).toEqual(order.filter((kind) => kinds.includes(kind)));
  }
});
