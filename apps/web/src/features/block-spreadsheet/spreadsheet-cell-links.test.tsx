import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@solidjs/testing-library';
import type { ParentProps } from 'solid-js';
import { afterEach, expect, it, vi } from 'vitest';

const open = vi.hoisted(() => vi.fn());
const unfurl = vi.hoisted(() => vi.fn((_url?: string) => [() => undefined]));
vi.mock('@core/util/url', async (original) => ({
  ...(await original<typeof import('@core/util/url')>()),
  openExternalUrl: open,
}));
vi.mock('@core/signal/unfurl', () => ({
  useUnfurl: unfurl,
}));
vi.mock('@core/component/ScopedPortal', () => ({
  ScopedPortal: (props: ParentProps) => props.children,
}));
vi.mock('@ui', () => ({
  cn: (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' '),
}));

import { SpreadsheetCellLinks } from './spreadsheet-cell-links';

const shownAddresses = () =>
  document.body.innerHTML.split('>https://www.linkedin.com/in/sridiptoghosh/<')
    .length - 1;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it('links URLs and email addresses in plain cell text and shows only the address on hover', async () => {
  const text =
    'See https://www.linkedin.com/in/sridiptoghosh/, then https://x.com/example. Email future@antimattr.one; support@antimattr.one';
  render(() => <SpreadsheetCellLinks value={text} />);
  const links = screen.getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual([
    'https://www.linkedin.com/in/sridiptoghosh/',
    'https://x.com/example',
    'mailto:future@antimattr.one',
    'mailto:support@antimattr.one',
  ]);
  expect(document.body.textContent).toBe(text);
  fireEvent.mouseEnter(links[0]);
  await waitFor(() => expect(shownAddresses()).toBe(2));
  expect(unfurl.mock.calls.filter(([url]) => url)).toEqual([]);
  fireEvent.mouseLeave(links[0]);
  await waitFor(() => expect(shownAddresses()).toBe(1));
  fireEvent.click(links[0]);
  expect(open).toHaveBeenCalledWith(
    'https://www.linkedin.com/in/sridiptoghosh/'
  );
  open.mockClear();
  fireEvent.click(links[0], { ctrlKey: true });
  expect(open).not.toHaveBeenCalled();
});
it('leaves other Markdown and unsafe protocols as literal text', () => {
  const text = '**hello** javascript:alert(1) data:text/html,hello';
  render(() => <SpreadsheetCellLinks value={text} />);
  expect(screen.queryByRole('link')).toBeNull();
  expect(document.body.textContent).toBe(text);
});
