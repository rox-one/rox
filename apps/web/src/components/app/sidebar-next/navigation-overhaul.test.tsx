import { render } from '@solidjs/testing-library';
import { describe, expect, it } from 'vitest';
import { applySharedSidebarOrder } from '../mobile/mobile-dock-order';
import {
  LEFT_NAV,
  leftNavSpec,
  TOP_NAV,
  topItemHeight,
  topNavSpec,
} from './density-config';
import { NavGlyph, type NavIcon } from './nav-glyph';
import { getRuneGlyph, RUNE_GLYPHS } from './rune-glyphs';
import {
  DEFAULT_SIDEBAR_STYLE,
  type SidebarDensity,
  type SidebarLabels,
} from './use-sidebar-prefs';

const DummyOutlineIcon: NavIcon = (props) => (
  <svg data-testid="phosphor-outline" viewBox="0 0 24 24" {...props} />
);
const DummyFillIcon: NavIcon = (props) => (
  <svg data-testid="phosphor-fill" viewBox="0 0 24 24" {...props} />
);

const EXPECTED_RUNE_SLOTS = [
  'create',
  'search',
  'home',
  'activity',
  'channels',
  'notifications',
  'calendar',
  'tasks',
  'mail',
  'documents',
  'databases',
  'agents',
  'calls',
  'companies',
  'contacts',
  'reviews',
  'passwords',
  'external',
  'settings',
] as const;

const LABELS: SidebarLabels[] = ['none', 'below', 'beside'];
const DENSITIES: SidebarDensity[] = ['A', 'B', 'C', 'D'];
const CHOICES = LABELS.flatMap((labels) =>
  DENSITIES.flatMap((density) =>
    [false, true].map((showShortcuts) => ({ labels, density, showShortcuts }))
  )
);
const LINE_HEIGHT = 1.25; // `leading-tight`

describe('navigation sizes', () => {
  it('starts as a narrow column of icons', () => {
    expect(DEFAULT_SIDEBAR_STYLE).toMatchObject({
      position: 'left',
      labels: 'none',
      density: 'C',
      activeGlyph: 'soft',
    });
    expect(leftNavSpec(DEFAULT_SIDEBAR_STYLE)).toMatchObject({
      width: 48,
      labelSize: 0,
    });
  });

  it.each(CHOICES)(
    'fits the icon, name and shortcut inside a rail button at its least size: %o',
    (choice) => {
      const spec = leftNavSpec(choice);
      const caption = spec.labelSize * LINE_HEIGHT;
      const shortcut = choice.showShortcuts ? 12 : 0;
      const content =
        choice.labels === 'beside'
          ? Math.max(spec.icon, caption)
          : spec.icon + caption + shortcut + (caption ? spec.labelGap : 0);
      expect(content).toBeLessThanOrEqual(spec.minItemSize);
      expect(spec.minItemSize).toBeLessThanOrEqual(spec.itemSize);
    }
  );

  it.each(CHOICES)('fits them inside a button of the top bar: %o', (choice) => {
    const spec = topNavSpec(choice);
    const caption = spec.labelSize * LINE_HEIGHT;
    const shortcut = choice.showShortcuts ? 12 : 0;
    const content =
      choice.labels === 'beside'
        ? Math.max(spec.icon, caption)
        : spec.icon + caption + shortcut + (caption ? spec.labelGap : 0);
    expect(content).toBeLessThanOrEqual(topItemHeight(spec));
  });

  it('gets smaller from A to D in every arrangement', () => {
    for (const labels of LABELS) {
      const widths = DENSITIES.map(
        (density) => LEFT_NAV[labels][density].width
      );
      const heights = DENSITIES.map(
        (density) => TOP_NAV[labels][density].height
      );
      expect(widths).toEqual([...widths].sort((a, b) => b - a));
      expect(heights).toEqual([...heights].sort((a, b) => b - a));
    }
  });
});

describe('the icon of the open section', () => {
  const layers = (activeStyle?: 'soft' | 'outline' | 'filled') => {
    const { getByTestId, unmount } = render(() => (
      <NavGlyph
        icon={DummyOutlineIcon}
        iconActive={DummyFillIcon}
        active
        activeStyle={activeStyle}
      />
    ));
    const classes = {
      outline: getByTestId('phosphor-outline').getAttribute('class'),
      fill: getByTestId('phosphor-fill').getAttribute('class'),
    };
    unmount();
    return classes;
  };

  it('keeps its outline over a light tint by default, never a solid shape', () => {
    expect(layers().outline).toContain('opacity-100');
    expect(layers().fill).toContain('opacity-10');
  });

  it('can stay an outline, or be filled for a person who chose that', () => {
    expect(layers('outline').fill).toContain('opacity-0');
    expect(layers('filled').outline).toContain('opacity-0');
    expect(layers('filled').fill).toContain('opacity-100');
  });
});

describe('Rune glyphs catalog and NavGlyph switching', () => {
  it('embeds real normal and fill SVG paths for all 19 Rox nav slots', () => {
    expect(Object.keys(RUNE_GLYPHS).sort()).toEqual(
      [...EXPECTED_RUNE_SLOTS].sort()
    );
    for (const slot of EXPECTED_RUNE_SLOTS) {
      const entry = getRuneGlyph(slot);
      expect(entry).toBeDefined();
      expect(entry?.normal.length).toBeGreaterThan(0);
      expect(entry?.fill.length).toBeGreaterThan(0);
      expect(entry?.normal[0].d.length).toBeGreaterThan(0);
      expect(entry?.fill[0].d.length).toBeGreaterThan(0);
    }
  });

  it('renders Rune SVG paths when iconSet is rune and falls back to Phosphor otherwise', () => {
    const runeView = render(() => (
      <NavGlyph
        icon={DummyOutlineIcon}
        iconActive={DummyFillIcon}
        itemId="home"
        iconSet="rune"
        active
        class="size-5"
      />
    ));
    const runeRoot = runeView.container.firstElementChild as HTMLElement;
    expect(runeRoot.getAttribute('data-icon-set')).toBe('rune');
    expect(runeRoot.querySelectorAll('svg').length).toBe(2);
    expect(runeRoot.querySelectorAll('path').length).toBeGreaterThanOrEqual(2);
    runeView.unmount();

    const phosphorView = render(() => (
      <NavGlyph
        icon={DummyOutlineIcon}
        iconActive={DummyFillIcon}
        itemId="home"
        iconSet="phosphor"
        class="size-5"
      />
    ));
    const phosphorRoot = phosphorView.container
      .firstElementChild as HTMLElement;
    expect(phosphorRoot.getAttribute('data-icon-set')).toBe('phosphor');
    expect(phosphorView.getByTestId('phosphor-outline')).toBeTruthy();
    phosphorView.unmount();
  });

  it('falls back to Phosphor when a slot has no Rune glyph', () => {
    const view = render(() => (
      <NavGlyph
        icon={DummyOutlineIcon}
        iconActive={DummyFillIcon}
        itemId="unknown-slot"
        iconSet="rune"
        class="size-5"
      />
    ));
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute('data-icon-set')).toBe('phosphor');
    view.unmount();
  });
});

describe('applySharedSidebarOrder', () => {
  const defaults = ['home', 'calendar', 'mail', 'tasks', 'reviews'];

  it('returns defaults when shared order is empty', () => {
    expect(applySharedSidebarOrder([], defaults)).toEqual(defaults);
  });

  it('pins home first, deduplicates, drops unknown ids, and appends missing defaults', () => {
    expect(
      applySharedSidebarOrder(
        ['tasks', 'unknown', 'home', 'tasks', 'mail'],
        defaults
      )
    ).toEqual(['home', 'tasks', 'mail', 'calendar', 'reviews']);
  });
});
