import { fetchWithToken } from '@core/util/fetchWithToken';
import { queryClient } from '@queries/client';
import { QueryClientProvider } from '@tanstack/solid-query';
import { ok } from 'neverthrow';
import { createComponent, createRoot } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BrowserSource } from '../context/bot-profile-context';
import { useComputerSource } from './computer';

vi.mock('@core/util/fetchWithToken', () => ({ fetchWithToken: vi.fn() }));

const fetched = vi.mocked(fetchWithToken);
const SECRET = 'secret-password';

let link: string;
let computer: BrowserSource;
let dispose: () => void;

function requests() {
  return fetched.mock.calls.map(
    ([url, init]) =>
      `${init?.method} ${String(url).replace(/^.*(?=\/bots\/)/, '')}${init?.body ? ` ${init.body}` : ''}`
  );
}

beforeEach(async () => {
  link = `wss://6080-abc.e2b.app/websockify#password=${SECRET}`;
  fetched.mockReset();
  fetched.mockImplementation(async (url, init) => {
    if (init?.method !== 'GET')
      return ok(String(url).endsWith('/screen') ? { url: link } : {});
    return ok({
      available: true,
      session: {
        id: 'c1',
        openedAt: '2026-12-21T09:59:00Z',
        closesAt: '2026-12-21T10:54:00Z',
        state: 'working',
      },
    });
  });
  dispose = createRoot((dispose) => {
    createComponent(QueryClientProvider, {
      client: queryClient,
      get children() {
        computer = useComputerSource(() => 'bot-1');
        return null;
      },
    });
    return dispose;
  });
  await vi.waitFor(() => expect(computer.browser.status()).toBe('ready'));
});

afterEach(() => {
  dispose();
  queryClient.clear();
});

it('asks for the screen’s link every time and keeps it nowhere', async () => {
  const before = requests().length;
  expect(await computer.openScreen('c1', 'view')).toEqual({
    ok: true,
    url: link,
  });
  await computer.openScreen('c1', 'control');
  expect(requests().slice(before)).toEqual([
    'POST /bots/bot-1/computer/sessions/c1/screen {"mode":"view"}',
    'POST /bots/bot-1/computer/sessions/c1/screen {"mode":"control"}',
  ]);
  const kept = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map(({ queryKey, state }) => ({ queryKey, state }))
  );
  expect(kept).toContain('2026-12-21T10:54:00Z');
  expect(kept).not.toContain(SECRET);
});

it('takes no link that is not the computer’s desktop', async () => {
  link = 'https://example.com/vnc.html';
  expect(await computer.openScreen('c1', 'view')).toEqual({ ok: false });
});

it('takes control, hands it back and turns off, reading the computer again each time', async () => {
  const before = requests().length;
  expect(await computer.take('c1')).toEqual({ ok: true });
  expect(await computer.handBack('c1', 'done')).toEqual({ ok: true });
  // Nothing on a computer waits for its owner to watch.
  await computer.watching('c1');
  expect(await computer.close('c1')).toEqual({ ok: true });
  const read = 'GET /bots/bot-1/computer';
  expect(requests().slice(before)).toEqual([
    'POST /bots/bot-1/computer/sessions/c1/takeover',
    read,
    'POST /bots/bot-1/computer/sessions/c1/handback',
    read,
    'DELETE /bots/bot-1/computer/sessions/c1',
    read,
  ]);
});
