import { parseInternalAppLink } from '@core/util/roxAppUrl';
import { validate as isUuid } from 'uuid';

export const CHANNEL_TABS_PREFERENCE_KEY = 'macro:channels:tabs:v1';
export const MAX_CHANNEL_TAB_TITLE_LENGTH = 64;

export type ChannelTabKind =
  | 'chat'
  | 'files'
  | 'tasks'
  | 'document'
  | 'database'
  | 'external_link';

/** What a person can pin; the other kinds are the server's built-in tabs. */
export type ChannelPinKind = Exclude<
  ChannelTabKind,
  'chat' | 'files' | 'tasks'
>;

export type ChannelTabItem = {
  id: string;
  kind: ChannelTabKind;
  title: string;
  targetEntityId?: string;
  targetUrl?: string;
  builtin?: boolean;
};

export type CreateChannelTabPayload = {
  channelId: string;
  kind: ChannelPinKind;
  title: string;
  targetEntityId?: string;
  targetUrl?: string;
};

/** The server refused a tab change because the viewer's role does not allow it. */
export class ChannelTabRefusedError extends Error {}

/** Server-backed persistence; without it pins stay on this device. */
export type ChannelTabsApiAdapter = {
  listTabs?: (channelId: string) => Promise<ChannelTabItem[] | undefined>;
  createTab?: (payload: CreateChannelTabPayload) => Promise<ChannelTabItem>;
  deleteTab?: (channelId: string, tabId: string) => Promise<void>;
  reorderTabs?: (channelId: string, orderedIds: string[]) => Promise<void>;
};

export function isSafeExternalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** The document or database ID in a pasted app link, or the ID itself. */
export function pinTargetId(raw: string): string | undefined {
  const text = raw.trim();
  if (isUuid(text)) return text;
  return parseInternalAppLink(text)
    ?.path.split('/')
    .findLast((part) => isUuid(part));
}

/** What the form's fields pin, or why they can't be pinned. */
export function readPinDraft(
  kind: ChannelPinKind,
  draft: { title: string; target: string }
):
  | { pin: Omit<CreateChannelTabPayload, 'channelId'> }
  | { invalid: 'title' | 'target' } {
  const title = draft.title.trim();
  const target =
    kind === 'external_link'
      ? isSafeExternalUrl(draft.target) && { targetUrl: draft.target.trim() }
      : pinTargetId(draft.target) && {
          targetEntityId: pinTargetId(draft.target),
        };
  if (!target) return { invalid: 'target' };
  if (!title || title.length > MAX_CHANNEL_TAB_TITLE_LENGTH)
    return { invalid: 'title' };
  return { pin: { kind, title, ...target } };
}
