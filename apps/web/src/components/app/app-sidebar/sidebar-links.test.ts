import { GO_TO_LEADER_KEY } from '@app/constants/hotkeys';
import type { ValidHotkey } from '@core/hotkey/types';
import { describe, expect, it } from 'vitest';
import { SIDEBAR_NEXT_NAV_ITEMS } from '../sidebar-next/nav-items';
import { buildSidebarLinks, type SidebarItem } from './sidebar';

const linksOnKey = (links: SidebarItem[], key: ValidHotkey) =>
  links
    .filter((link) => [link.hotkey].flat().includes(key))
    .map((link) => link.id);

describe('buildSidebarLinks', () => {
  it('uses r as the global GoTo leader key', () => {
    expect(GO_TO_LEADER_KEY).toBe('r');
  });

  it('sends r i to Notifications and r h to Home', () => {
    const links = buildSidebarLinks(false, false, false, false, true, false);
    expect(linksOnKey(links, 'i')).toEqual(['notifications']);
    expect(linksOnKey(links, 'h')).toEqual(['home']);
  });

  it('gives every go-to key one destination, with Sent on r s, Projects on r j, Calendar on r r, and Feed on r 3', () => {
    // Keys claimed by rail utility buttons (`useGoToKey`) and list jump-to-top (`r g`).
    const reserved = new Set<ValidHotkey>(['2', '9', '0', '.', 'g']);
    for (const flag of [false, true]) {
      const links = buildSidebarLinks(flag, flag, flag, flag, flag, flag);
      const keys = links.flatMap((link) => [link.hotkey ?? []].flat());
      expect(keys).toEqual([...new Set(keys)]);
      for (const key of keys) {
        expect(reserved.has(key), `collision on reserved key "${key}"`).toBe(
          false
        );
      }
      expect(linksOnKey(links, 's')).toEqual(['mail']);
      expect(linksOnKey(links, 't')).toEqual(['tasks']);
      expect(linksOnKey(links, 'j')).toEqual(['tasks']);
      expect(linksOnKey(links, 'r')).toEqual(['calendar']);
      expect(linksOnKey(links, '3')).toEqual(['feed']);
      const projects = links.find((link) => [link.hotkey].flat().includes('j'));
      expect(projects?.search).toEqual({
        tasks: { tab: ['my-projects'] },
        projects: {},
      });
    }
  });
});

it('omits CRM navigation and its hotkey for a denied member', () => {
  const denied = buildSidebarLinks(false, false, false, false, false, false);
  expect(denied.some((link) => link.id === 'companies')).toBe(false);
  expect(linksOnKey(denied, 'o')).toEqual([]);
  const allowed = buildSidebarLinks(false, false, false, false, true, false);
  expect(linksOnKey(allowed, 'o')).toEqual(['companies']);
});

it('registers Go to Contacts on r b for solo users even when CRM is omitted', () => {
  const soloLinks = buildSidebarLinks(false, false, false, false, false, false);
  expect(soloLinks.find((link) => link.id === 'contacts')).toMatchObject({
    id: 'contacts',
    href: '/contacts',
    hotkey: 'b',
  });
  expect(linksOnKey(soloLinks, 'b')).toEqual(['contacts']);
});

it('gives every section of the navigation a go-to key, the same as its button shows', () => {
  const links = buildSidebarLinks(true, true, true, true, true, true);
  for (const item of SIDEBAR_NEXT_NAV_ITEMS) {
    expect(item.hotkeyToken, item.id).toBeTruthy();
    const link = links.find(
      (candidate) =>
        candidate.id === item.id && candidate.hotkeyToken === item.hotkeyToken
    );
    expect(link?.hotkey, item.id).toBeTruthy();
    expect(link?.hotkey, item.id).toBe(item.hotkey);
  }
});
