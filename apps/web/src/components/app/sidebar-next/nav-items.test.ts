import { DEFAULT_LANGUAGE, setInterfaceLanguage } from '@app/lib/i18n';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leftNavSpec } from './density-config';
import {
  customizableNavItems,
  defaultNavItem,
  moreMenuItems,
  type NavItemGates,
  orderNavItems,
  SIDEBAR_NEXT_NAV_ITEMS,
  visibleNavItems,
} from './nav-items';
import {
  fitRailSections,
  RAIL_EXTENSION_LIMIT,
  railExtensionZone,
} from './rail-fit';
import { DEFAULT_SIDEBAR_STYLE, type SidebarPrefs } from './use-sidebar-prefs';

beforeAll(() => {
  setInterfaceLanguage('en');
});
afterAll(() => {
  setInterfaceLanguage(DEFAULT_LANGUAGE);
});

const defaultPrefs = (overrides: Partial<SidebarPrefs> = {}): SidebarPrefs => ({
  ...DEFAULT_SIDEBAR_STYLE,
  hidden: new Set(),
  order: [],
  ...overrides,
});

const defaultGates = (overrides: Partial<NavItemGates> = {}): NavItemGates => ({
  isHiddenForAll: () => false,
  showCustomers: true,
  showForYou: false,
  showCalls: true,
  showReviews: true,
  showActivity: true,
  showExternal: true,
  prefs: defaultPrefs(),
  ...overrides,
});

it('keeps reminders inside Email instead of offering a separate app', () => {
  const items = visibleNavItems(defaultGates());
  expect(items.some((item) => item.id === 'reminders')).toBe(false);
  expect(items.some((item) => item.id === 'mail')).toBe(true);
});

describe('sidebar visibility preferences', () => {
  it('shows every section the account has until the person hides one', () => {
    const gates = defaultGates();
    expect(visibleNavItems(gates)).toEqual(customizableNavItems(gates));
    expect(visibleNavItems(gates).map((item) => item.id)).toEqual(
      expect.arrayContaining([
        'calls',
        'reviews',
        'activity',
        'booking-links',
        'examples',
      ])
    );
    expect(moreMenuItems(gates)).toEqual([]);
  });

  it('keeps Activity absent when its flag is off', () => {
    const gates = defaultGates({ showActivity: false });
    for (const items of [
      customizableNavItems(gates),
      visibleNavItems(gates),
      moreMenuItems(gates),
    ]) {
      expect(items.some((item) => item.id === 'activity')).toBe(false);
    }
  });

  it('shows an item on the rail when it is not hidden', () => {
    const items = visibleNavItems(
      defaultGates({
        prefs: defaultPrefs({ hidden: new Set(['reviews']) }),
      })
    );

    expect(items.find((item) => item.id === 'calls')).toMatchObject({
      label: 'Calls',
      href: '/calls',
    });
    expect(items.some((item) => item.id === 'reviews')).toBe(false);
  });

  it('hides Home like any other item and offers it in More', () => {
    const gates = defaultGates({
      prefs: defaultPrefs({ hidden: new Set(['home', 'tasks']) }),
    });

    expect(visibleNavItems(gates).some((item) => item.id === 'home')).toBe(
      false
    );
    expect(moreMenuItems(gates).map((item) => item.id)).toEqual([
      'home',
      'tasks',
    ]);
  });

  it('lists shown and hidden items in the customize menu', () => {
    const items = customizableNavItems(defaultGates());

    expect(items.some((item) => item.id === 'home')).toBe(true);
    expect(items.some((item) => item.id === 'calls')).toBe(true);
    expect(items.some((item) => item.id === 'reviews')).toBe(true);
  });

  it('offers Scheduling for customization and moves it between More and the rail', () => {
    expect(
      customizableNavItems(defaultGates()).find(
        (item) => item.id === 'booking-links'
      )
    ).toMatchObject({
      label: 'Scheduling',
      href: '/scheduling',
    });
    const hidden = defaultGates({
      prefs: defaultPrefs({ hidden: new Set(['booking-links']) }),
    });
    expect(
      visibleNavItems(hidden).some((item) => item.id === 'booking-links')
    ).toBe(false);
    expect(moreMenuItems(hidden).map((item) => item.id)).toEqual([
      'booking-links',
    ]);
    const gates = defaultGates({
      prefs: defaultPrefs({
        hidden: new Set(['calls', 'reviews']),
        order: ['booking-links', 'tasks'],
      }),
    });
    expect(
      visibleNavItems(gates)
        .map((item) => item.id)
        .slice(0, 3)
    ).toEqual(['home', 'booking-links', 'tasks']);
    expect(
      moreMenuItems(gates).some((item) => item.id === 'booking-links')
    ).toBe(false);
  });
});

describe('External', () => {
  it('shows External on the rail when WhatsApp linking is enabled', () => {
    expect(
      visibleNavItems(defaultGates()).some((item) => item.id === 'external')
    ).toBe(true);
  });

  it('keeps External absent everywhere when its feature flag is off', () => {
    for (const hidden of [new Set<string>(), new Set(['external'])]) {
      const gates = defaultGates({
        showExternal: false,
        prefs: defaultPrefs({ hidden }),
      });
      for (const items of [
        customizableNavItems(gates),
        visibleNavItems(gates),
        moreMenuItems(gates),
      ]) {
        expect(items.some((item) => item.id === 'external')).toBe(false);
      }
    }
  });
});

describe('orderNavItems', () => {
  it('puts Home where the person put it, with For you under it', () => {
    const ordered = orderNavItems(SIDEBAR_NEXT_NAV_ITEMS, [
      'tasks',
      'mail',
      'home',
      'documents',
    ]);

    expect(ordered.map((item) => item.id).slice(0, 5)).toEqual([
      'tasks',
      'mail',
      'home',
      'for-you',
      'documents',
    ]);
  });

  it('keeps Home first in an order without it, and For you where the person put it', () => {
    const ordered = orderNavItems(SIDEBAR_NEXT_NAV_ITEMS, ['tasks', 'for-you']);

    expect(ordered.map((item) => item.id).slice(0, 3)).toEqual([
      'home',
      'tasks',
      'for-you',
    ]);
  });
});

it('lists For you only when suggestions are on', () => {
  const hidden = visibleNavItems(defaultGates());
  const shown = visibleNavItems(defaultGates({ showForYou: true }));

  expect(hidden.some((item) => item.id === 'for-you')).toBe(false);
  expect(shown.map((item) => item.id).slice(0, 2)).toEqual(['home', 'for-you']);
});

describe('Passwords on the rail', () => {
  it('sits between Calendar and Extensions in a new profile', () => {
    const ids = visibleNavItems(defaultGates()).map((item) => item.id);
    expect(
      ids.slice(ids.indexOf('calendar'), ids.indexOf('calendar') + 3)
    ).toEqual(['calendar', 'passwords', 'extensions']);
  });

  it('stays on the rail when every feature gate is off', () => {
    const ids = visibleNavItems(
      defaultGates({
        showForYou: false,
        showCalls: false,
        showReviews: false,
        showActivity: false,
        showExternal: false,
      })
    ).map((item) => item.id);
    expect(ids).toContain('passwords');
  });

  it('appears on the rail of a profile whose saved order predates it', () => {
    const gates = defaultGates({
      prefs: defaultPrefs({
        order: ['home', 'agents', 'mail', 'calendar', 'tasks', 'documents'],
      }),
    });
    expect(
      visibleNavItems(gates)
        .map((item) => item.id)
        .slice(0, 7)
    ).toEqual([
      'home',
      'agents',
      'mail',
      'calendar',
      'passwords',
      'tasks',
      'documents',
    ]);
  });

  it('follows the ordered items when a saved order has no Calendar', () => {
    const gates = defaultGates({
      prefs: defaultPrefs({ order: ['home', 'tasks', 'mail'] }),
    });
    const ids = visibleNavItems(gates).map((item) => item.id);
    expect(ids.slice(0, 3)).toEqual(['home', 'tasks', 'mail']);
    expect(ids).toContain('passwords');
  });

  it('stays off the rail once the user hid it, and stays in More and Customize', () => {
    const gates = defaultGates({
      prefs: defaultPrefs({
        hidden: new Set(['passwords']),
      }),
    });
    expect(visibleNavItems(gates).map((item) => item.id)).not.toContain(
      'passwords'
    );
    expect(moreMenuItems(gates)).toContainEqual(
      expect.objectContaining({ id: 'passwords', href: '/passwords' })
    );
    expect(customizableNavItems(gates).map((item) => item.id)).toContain(
      'passwords'
    );
  });

  it('joins a saved order right after Calendar and keeps every other position', () => {
    const order = ['home', 'agents', 'mail', 'calendar', 'tasks', 'documents'];
    const ids = orderNavItems(SIDEBAR_NEXT_NAV_ITEMS, order).map(
      (item) => item.id
    );
    // For you keeps its place under Home in an order saved before it existed.
    expect(ids.slice(0, 8)).toEqual([
      'home',
      'for-you',
      'agents',
      'mail',
      'calendar',
      'passwords',
      'tasks',
      'documents',
    ]);
  });

  it('keeps a saved position the user chose for it', () => {
    const order = ['home', 'passwords', 'mail', 'calendar', 'agents'];
    const ids = orderNavItems(SIDEBAR_NEXT_NAV_ITEMS, order).map(
      (item) => item.id
    );
    expect(ids.filter((id) => id !== 'for-you').slice(0, 5)).toEqual(order);
  });
});

it('omits CRM from the rail, More, and customization for a denied member', () => {
  for (const hidden of [new Set<string>(), new Set(['companies'])]) {
    const gates = defaultGates({
      showCustomers: false,
      prefs: defaultPrefs({ hidden }),
    });
    for (const items of [
      visibleNavItems(gates),
      moreMenuItems(gates),
      customizableNavItems(gates),
    ]) {
      expect(items.some((item) => item.id === 'companies')).toBe(false);
    }
  }
  expect(
    customizableNavItems(defaultGates()).some((item) => item.id === 'companies')
  ).toBe(true);
});

it('exposes Contacts on the rail even when CRM and every feature gate are off', () => {
  const soloGates = defaultGates({
    showCustomers: false,
    showForYou: false,
    showCalls: false,
    showReviews: false,
    showActivity: false,
    showExternal: false,
  });
  const contacts = visibleNavItems(soloGates).find(
    (item) => item.id === 'contacts'
  );
  expect(contacts).toMatchObject({
    id: 'contacts',
    label: 'Contacts',
    href: '/contacts',
  });
});

describe('fitRailSections', () => {
  const spec = leftNavSpec(DEFAULT_SIDEBAR_STYLE);

  it('keeps the full size while every section fits', () => {
    // 12px padding + 10 buttons (360px) + 9 gaps (18px) = 390px.
    expect(fitRailSections(390, 10, spec)).toEqual({ spec, count: 10 });
  });

  it('shrinks the buttons before it moves any section to More', () => {
    const fit = fitRailSections(389, 10, spec);
    expect(fit.count).toBe(10);
    expect(fit.spec.itemSize).toBe(35);
    expect(fit.spec.gap).toBe(spec.gap);
  });

  it('never goes below the least size, and shows whole buttons only', () => {
    // 12px padding + 9 buttons of 26px = 246px; a tenth would need 272px.
    const fit = fitRailSections(271, 20, spec);
    expect(fit.spec.itemSize).toBe(spec.minItemSize);
    expect(fit.count).toBe(9);
    expect(fitRailSections(272, 20, spec).count).toBe(10);
  });

  it('fits nothing when there is no room', () => {
    expect(fitRailSections(0, 5, spec).count).toBe(0);
    expect(fitRailSections(-40, 5, spec).count).toBe(0);
  });
});

describe('the default page', () => {
  const page = (
    prefs: Partial<SidebarPrefs>,
    gates: Partial<NavItemGates> = {}
  ) =>
    defaultNavItem(defaultGates({ ...gates, prefs: defaultPrefs(prefs) })).id;

  it('is Home until the person changes the sidebar', () => {
    expect(page({})).toBe('home');
  });

  it('is the top item shown on the rail', () => {
    expect(page({ order: ['mail', 'home'] })).toBe('mail');
    expect(
      page({ order: ['calls', 'mail', 'home'], hidden: new Set(['calls']) })
    ).toBe('mail');
    expect(page({ hidden: new Set(['home']) })).toBe('notifications');
  });

  it('skips an item the account does not have', () => {
    expect(
      page({ order: ['external', 'tasks', 'home'] }, { showExternal: false })
    ).toBe('tasks');
  });

  it('is Home when every item is hidden', () => {
    const everything = new Set(SIDEBAR_NEXT_NAV_ITEMS.map((item) => item.id));
    expect(page({ hidden: everything, order: ['mail'] })).toBe('home');
  });
});

describe('railExtensionZone', () => {
  const rows = (keys: string[]) => keys.map((key) => ({ key }));

  it('orders by key whatever the registration order', () => {
    const zone = railExtensionZone(rows(['rox.c/p', 'rox.a/p', 'rox.b/p']));
    expect(zone.rail.map((r) => r.key)).toEqual([
      'rox.a/p',
      'rox.b/p',
      'rox.c/p',
    ]);
    expect(zone.overflow).toEqual([]);
  });

  it('keeps four on the rail and moves the rest to the zone overflow', () => {
    const keys = Array.from(
      { length: 11 },
      (_, i) => `rox.p${String(i).padStart(2, '0')}/rail`
    );
    const zone = railExtensionZone(rows([...keys].reverse()));
    expect(RAIL_EXTENSION_LIMIT).toBe(4);
    expect(zone.rail.map((r) => r.key)).toEqual(keys.slice(0, 4));
    expect(zone.overflow.map((r) => r.key)).toEqual(keys.slice(4));
  });
});

describe('spaces the platform owner hid', () => {
  it('leave every menu, also for a person who pinned them', () => {
    const gates = defaultGates({
      isHiddenForAll: (id) => id === 'tasks',
      prefs: defaultPrefs({ order: ['tasks', 'home'] }),
    });
    for (const items of [
      customizableNavItems(gates),
      visibleNavItems(gates),
      moreMenuItems(gates),
    ]) {
      expect(items.some((item) => item.id === 'tasks')).toBe(false);
    }
    expect(visibleNavItems(gates).some((item) => item.id === 'home')).toBe(
      true
    );
  });
});
