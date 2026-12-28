import { usePreference } from '@app/lib/preferences/use-preference';
import { fireAndForget } from '@core/util/fireAndForget';
import { type Accessor, createEffect, createMemo, on } from 'solid-js';
import {
  CHANNEL_TABS_PREFERENCE_KEY,
  type ChannelTabItem,
  ChannelTabRefusedError,
  type ChannelTabsApiAdapter,
  type CreateChannelTabPayload,
} from '../core/channel-tabs';

export type ChannelTabs = ReturnType<typeof createChannelTabs>;

/** Built-in channel sections belong in the unified top bar, never as user pins. */
export function isUserChannelPin(tab: ChannelTabItem): boolean {
  return (
    !tab.builtin &&
    tab.kind !== 'chat' &&
    tab.kind !== 'files' &&
    tab.kind !== 'tasks'
  );
}

/**
 * What is pinned in a conversation. Changes show at once and stay on this
 * device when the server can't be reached; `false` means the server refused.
 */
export function createChannelTabs(options: {
  channelId: Accessor<string>;
  api?: ChannelTabsApiAdapter;
}) {
  const [tabsByChannel, setTabsByChannel] = usePreference<
    Record<string, ChannelTabItem[]>
  >(CHANNEL_TABS_PREFERENCE_KEY, { default: {} });
  const read = (channelId: string) =>
    (tabsByChannel()[channelId] ?? []).filter(isUserChannelPin);
  const write = (channelId: string, tabs: ChannelTabItem[]) =>
    setTabsByChannel((all) => ({ ...all, [channelId]: tabs }));
  const tabs = createMemo(() => read(options.channelId()));

  const load = async (channelId: string) => {
    const remote = await options.api?.listTabs?.(channelId);
    if (remote !== undefined) write(channelId, remote.filter(isUserChannelPin));
  };
  createEffect(
    on(options.channelId, (channelId) =>
      fireAndForget(load(channelId), 'channels-view.tabs')
    )
  );

  /** Keeps the shown change unless the server refuses it. */
  const change = async (
    channelId: string,
    next: ChannelTabItem[],
    save: () => Promise<void> | undefined
  ) => {
    const previous = read(channelId);
    write(channelId, next);
    try {
      await save();
    } catch (error) {
      if (error instanceof ChannelTabRefusedError) {
        write(channelId, previous);
        return false;
      }
    }
    return true;
  };

  return {
    tabs,
    add: async (pin: Omit<CreateChannelTabPayload, 'channelId'>) => {
      const channelId = options.channelId();
      let tab: ChannelTabItem = { ...pin, id: crypto.randomUUID() };
      try {
        tab = (await options.api?.createTab?.({ channelId, ...pin })) ?? tab;
      } catch (error) {
        if (error instanceof ChannelTabRefusedError) return false;
      }
      if (!isUserChannelPin(tab)) return false;
      write(channelId, [...read(channelId), tab]);
      return true;
    },
    remove: (tabId: string) => {
      const channelId = options.channelId();
      return change(
        channelId,
        read(channelId).filter((tab) => tab.id !== tabId),
        () => options.api?.deleteTab?.(channelId, tabId)
      );
    },
    move: async (tabId: string, step: -1 | 1) => {
      const channelId = options.channelId();
      const next = [...read(channelId)];
      const from = next.findIndex((tab) => tab.id === tabId);
      const to = from + step;
      if (from < 0 || to < 0 || to >= next.length) return true;
      next.splice(to, 0, ...next.splice(from, 1));
      return change(channelId, next, () =>
        options.api?.reorderTabs?.(
          channelId,
          next.map((tab) => tab.id)
        )
      );
    },
  };
}
