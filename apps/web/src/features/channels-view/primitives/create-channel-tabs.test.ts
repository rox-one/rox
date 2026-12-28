import { createRoot } from 'solid-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHANNEL_TABS_PREFERENCE_KEY,
  type ChannelTabItem,
  ChannelTabRefusedError,
  type ChannelTabsApiAdapter,
} from '../core/channel-tabs';
import { type ChannelTabs, createChannelTabs } from './create-channel-tabs';

const PLAN: ChannelTabItem = {
  id: 'plan',
  kind: 'external_link',
  title: 'Plan',
  targetUrl: 'https://example.com/plan',
};
const BOARD: ChannelTabItem = { ...PLAN, id: 'board', title: 'Board' };

const saved = () =>
  JSON.parse(localStorage.getItem(CHANNEL_TABS_PREFERENCE_KEY) ?? '{}');
const titles = (tabs: ChannelTabs) => tabs.tabs().map((tab) => tab.title);

function withTabs(
  api: ChannelTabsApiAdapter | undefined,
  run: (tabs: ChannelTabs) => Promise<void>
) {
  return createRoot(async (dispose) => {
    try {
      await run(createChannelTabs({ channelId: () => 'ch-1', api }));
    } finally {
      dispose();
    }
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(
    CHANNEL_TABS_PREFERENCE_KEY,
    JSON.stringify({ 'ch-1': [PLAN, BOARD], 'ch-2': [BOARD] })
  );
});

describe('createChannelTabs', () => {
  it('shows what was already pinned on this device', () =>
    withTabs(undefined, async (tabs) => {
      expect(titles(tabs)).toEqual(['Plan', 'Board']);
    }));

  it('takes the pins the server has, without its built-in tabs', () =>
    withTabs(
      {
        listTabs: async () => [
          { id: 'files', kind: 'files', title: 'Files', builtin: true },
          { ...PLAN, title: 'Shared plan' },
        ],
      },
      async (tabs) => {
        await vi.waitFor(() => expect(titles(tabs)).toEqual(['Shared plan']));
        expect(saved()['ch-2']).toEqual([BOARD]);
      }
    ));

  it('pins with the ID the server gives', () =>
    withTabs(
      { createTab: async (pin) => ({ ...pin, id: 'from-server' }) },
      async (tabs) => {
        const { id: _, ...pin } = PLAN;
        expect(
          await tabs.add({
            kind: 'external_link',
            title: pin.title,
            targetUrl: pin.targetUrl,
          })
        ).toBe(true);
        expect(tabs.tabs().at(-1)?.id).toBe('from-server');
        expect(saved()['ch-1']).toHaveLength(3);
      }
    ));

  it('keeps a pin on this device when the server cannot be reached', () =>
    withTabs(
      { createTab: () => Promise.reject(new Error('offline')) },
      async (tabs) => {
        expect(await tabs.add({ kind: 'external_link', title: 'Wiki' })).toBe(
          true
        );
        expect(titles(tabs)).toEqual(['Plan', 'Board', 'Wiki']);
      }
    ));

  it('puts everything back when the server refuses', () => {
    const refuse = () => Promise.reject(new ChannelTabRefusedError());
    return withTabs(
      { createTab: refuse, deleteTab: refuse, reorderTabs: refuse },
      async (tabs) => {
        expect(await tabs.add({ kind: 'external_link', title: 'Wiki' })).toBe(
          false
        );
        expect(await tabs.remove('plan')).toBe(false);
        expect(await tabs.move('plan', 1)).toBe(false);
        expect(titles(tabs)).toEqual(['Plan', 'Board']);
      }
    );
  });

  it('reorders and unpins', () =>
    withTabs(undefined, async (tabs) => {
      await tabs.move('board', -1);
      expect(titles(tabs)).toEqual(['Board', 'Plan']);
      await tabs.move('board', -1);
      expect(titles(tabs)).toEqual(['Board', 'Plan']);
      await tabs.remove('board');
      expect(titles(tabs)).toEqual(['Plan']);
    }));
});
