import { createMemoryHistory, MemoryRouter, Route } from '@solidjs/router';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ChangelogPage from './ChangelogPage';

vi.mock('../../../app/utils/utilSeo', () => ({ setPageSeo: vi.fn() }));

let reachEnd: () => void;
let isNearEnd: boolean;

beforeEach(() => {
  isNearEnd = false;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      // The end of the list looks ahead; the days watch only the screen.
      private readonly isEnd: boolean;
      constructor(
        notify: (entries: { isIntersecting: boolean }[]) => void,
        options?: IntersectionObserverInit
      ) {
        this.isEnd = options?.rootMargin !== undefined;
        if (this.isEnd) reachEnd = () => notify([{ isIntersecting: true }]);
      }
      observe() {
        if (this.isEnd && isNearEnd) queueMicrotask(reachEnd);
      }
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (address = '/changelog') => {
  const history = createMemoryHistory();
  history.set({ value: address });
  return render(() => (
    <MemoryRouter history={history}>
      <Route path="*" component={ChangelogPage} />
    </MemoryRouter>
  ));
};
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

it('loads the months up to the date in the link', async () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  show('/changelog#2026-05-28');
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
  expect(scrollIntoView.mock.contexts[0]).toHaveProperty('id', '2026-05-28');
  expect(dates().at(-1)?.slice(0, 7)).toBe('2026-05');
});

it('shows only the chosen area and says when nothing is left', async () => {
  isNearEnd = true;
  show('/changelog?area=Календарь');
  await waitFor(() => expect(dates().at(-1)).toBe('2026-04-24'));
  const areas = [...document.querySelectorAll('h3')];
  expect(new Set(areas.map((area) => area.textContent))).toEqual(
    new Set(['Календарь'])
  );
  const kinds = within(screen.getByRole('group', { name: 'Вид изменения' }));
  fireEvent.click(kinds.getByRole('button', { name: 'Исправлено' }));
  await screen.findByText('Таких изменений пока нет');
});

it('gives every change one link to its source on GitHub', async () => {
  isNearEnd = true;
  show();
  await waitFor(() => expect(dates().at(-1)).toBe('2025-12-02'));
  const rows = [...document.querySelectorAll('.changelog li')];
  const seen = new Set<string>();
  for (const row of rows) {
    const [link, ...others] = row.querySelectorAll('a');
    expect(others).toEqual([]);
    const [, kind, id] =
      link.href.match(
        /^https:\/\/github\.com\/rox-one\/rox\/(issues|pull|commit)\/(\w+)$/
      ) ?? [];
    seen.add(kind);
    // Numbers of older entries belong to another repository, so they show the
    // commit instead of a number that means something else in this one.
    const label = kind === 'commit' ? id.slice(0, 7) : `#${id}`;
    expect(link.textContent).toBe(label);
    expect(link.getAttribute('aria-label')).toContain(label);
  }
  expect([...seen].sort()).toEqual(['commit', 'issues', 'pull']);
});

it('lists a date by area first and by kind inside it', () => {
  show();
  const day = document.querySelector('article');
  const areas = [...(day?.querySelectorAll('h3') ?? [])].map(
    (heading) => heading.textContent
  );
  expect(new Set(areas).size).toBe(areas.length);
  expect(day?.querySelectorAll('h3 > svg[aria-hidden]')).toHaveLength(
    areas.length
  );
  for (const area of day?.querySelectorAll('section') ?? []) {
    const kinds = [...area.querySelectorAll('h4')].map(
      (heading) => heading.textContent ?? ''
    );
    const order = ['Новое', 'Улучшено', 'Исправлено'];
    expect(kinds).toEqual(order.filter((kind) => kinds.includes(kind)));
  }
});
