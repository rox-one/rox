import { createEffect, createRoot } from 'solid-js';
import { afterEach, describe, expect, it } from 'vitest';
import {
  currentGlobalIconStyle,
  DEFAULT_SIDEBAR_STYLE,
  loadSidebarPrefs,
  refreshGlobalIconStyle,
  useSidebarPrefsOrFallback,
} from './use-sidebar-prefs';

const KEY = 'macro:sidebar:prefs';
const save = (value: unknown) =>
  localStorage.setItem(KEY, JSON.stringify(value));
const saved = () => JSON.parse(localStorage.getItem(KEY)!);
const createStore = () =>
  createRoot((dispose) => {
    const store = useSidebarPrefsOrFallback();
    dispose();
    return store;
  });

afterEach(() => {
  localStorage.clear();
  refreshGlobalIconStyle();
});

describe('a person who never changed the navigation', () => {
  it.each([
    ['nothing saved', undefined],
    ['the version 4 defaults', formerDefaults()],
    ['a save this build cannot read', 'not an object'],
  ])('gets the default look and every section: %s', (_, value) => {
    if (value !== undefined) save(value);
    expect(loadSidebarPrefs()).toEqual({
      ...DEFAULT_SIDEBAR_STYLE,
      hidden: new Set(),
      order: [],
    });
  });
});

describe('a choice saved by version 4', () => {
  it.each([
    [{ density: 'A' }, { labels: 'below', density: 'A' }],
    [{ density: 'E' }, { labels: 'none', density: 'C' }],
    [
      { position: 'top' },
      { position: 'top', labels: 'beside', density: 'C', look: 'pills' },
    ],
    [
      { position: 'top', density: 'B' },
      { position: 'top', labels: 'below', density: 'B', look: 'pills' },
    ],
    [{ iconSet: 'rune' }, { iconSet: 'rune', labels: 'none' }],
    [{ iconSet: 'isometric' }, { iconSet: 'isometric', labels: 'none' }],
  ])('keeps looking as it did: %o', (choice, look) => {
    save({ ...formerDefaults(), ...choice });
    expect(loadSidebarPrefs()).toMatchObject(look);
  });

  it('keeps the order and the sections the person hid', () => {
    save({ ...formerDefaults(), hidden: ['calls', 'mail'], order: ['tasks'] });
    expect(loadSidebarPrefs()).toMatchObject({
      hidden: new Set(['mail']),
      order: ['tasks'],
    });
  });
});

describe('saving', () => {
  it('writes only what the person chose, so later defaults still reach them', () => {
    createStore().setSidebarStyle({ look: 'pills' });
    expect(saved()).toEqual({ version: 5, look: 'pills' });
  });

  it('persists isometric iconSet and isometricLook choices and ignores unknown looks', () => {
    const store = createStore();
    store.setSidebarStyle({ iconSet: 'isometric', isometricLook: 'glass' });
    expect(saved()).toEqual({
      version: 5,
      iconSet: 'isometric',
      isometricLook: 'glass',
    });
    expect(loadSidebarPrefs()).toMatchObject({
      iconSet: 'isometric',
      isometricLook: 'glass',
    });

    save({ version: 5, iconSet: 'isometric', isometricLook: 'chrome' });
    expect(loadSidebarPrefs()).toMatchObject({
      iconSet: 'isometric',
      isometricLook: DEFAULT_SIDEBAR_STYLE.isometricLook,
    });
  });

  it('starts the top bar with pills until another look is chosen', () => {
    save({ version: 5, position: 'top' });
    expect(loadSidebarPrefs().look).toBe('pills');
    save({ version: 5, position: 'top', look: 'free' });
    expect(loadSidebarPrefs().look).toBe('free');
  });

  it('ignores a value from a newer build and keeps the rest', () => {
    save({ version: 6, look: 'hologram', labels: 'beside' });
    expect(loadSidebarPrefs()).toMatchObject({
      look: DEFAULT_SIDEBAR_STYLE.look,
      labels: 'beside',
    });
  });

  it('resets the look without showing hidden sections or losing the order', () => {
    save({ version: 5, look: 'pills', hidden: ['mail'], order: ['tasks'] });
    createStore().resetSidebarStyle();
    expect(saved()).toEqual({
      version: 5,
      hidden: ['mail'],
      order: ['tasks'],
    });
  });

  it('keeps currentGlobalIconStyle() reactively in sync across init, updates, and reset', () => {
    const seen: Array<{ iconSet: string; isometricLook: string }> = [];
    const dispose = createRoot((d) => {
      createEffect(() => {
        const style = currentGlobalIconStyle();
        seen.push({ ...style });
      });
      return d;
    });

    const store = createStore();
    store.setSidebarStyle({ iconSet: 'isometric', isometricLook: 'mono' });
    store.setSidebarStyle({ isometricLook: 'glass' });
    store.resetSidebarStyle();
    dispose();

    expect(seen).toEqual([
      { iconSet: 'phosphor', isometricLook: 'accent' },
      { iconSet: 'isometric', isometricLook: 'mono' },
      { iconSet: 'isometric', isometricLook: 'glass' },
      { iconSet: 'phosphor', isometricLook: 'accent' },
    ]);
  });
});

function formerDefaults() {
  return {
    version: 4,
    hidden: ['calls', 'reviews', 'booking-links', 'activity', 'examples'],
    order: [],
    position: 'left',
    density: 'C',
    iconSet: 'phosphor',
  };
}
