import type {
  SidebarDensity,
  SidebarLabels,
  SidebarStyle,
} from './use-sidebar-prefs';

/** Sizes in CSS px at 100% interface scale; draw them with {@link scaled}. */
export type LeftNavSpec = {
  readonly width: number;
  readonly icon: number;
  /** Caption font size; 0 when the name is only in the tooltip. */
  readonly labelSize: number;
  /** Button height. */
  readonly itemSize: number;
  /** Least height a button may shrink to so every section fits the window. */
  readonly minItemSize: number;
  /** Space between icon and caption. */
  readonly labelGap: number;
  /** Space between buttons. */
  readonly gap: number;
};

/** Sizes in CSS px at 100% interface scale; draw them with {@link scaled}. */
export type TopNavSpec = {
  /** Height of the whole bar. */
  readonly height: number;
  readonly icon: number;
  /** Caption font size; 0 when the name is only in the tooltip. */
  readonly labelSize: number;
  /** Horizontal padding inside a button. */
  readonly paddingX: number;
  /** Space between icon and caption. */
  readonly labelGap: number;
};

type NavSpecs<Spec> = Record<SidebarLabels, Record<SidebarDensity, Spec>>;

/** The rail's actions (create, search, help, downloads, settings): quieter than destinations. */
export const ACTION_GLYPH_SIZE = 16;

/** Font size of a shortcut that is always shown. */
export const SHORTCUT_SIZE = 10;

/** Room a shortcut takes under an icon or caption. */
const SHORTCUT_LINE = 12;

/** Room a shortcut takes at the end of a row. */
const SHORTCUT_COLUMN = 34;

export const LEFT_NAV: NavSpecs<LeftNavSpec> = {
  none: {
    A: {
      width: 60,
      icon: 22,
      labelSize: 0,
      itemSize: 44,
      minItemSize: 32,
      labelGap: 0,
      gap: 4,
    },
    B: {
      width: 54,
      icon: 20,
      labelSize: 0,
      itemSize: 40,
      minItemSize: 30,
      labelGap: 0,
      gap: 3,
    },
    C: {
      width: 48,
      icon: 18,
      labelSize: 0,
      itemSize: 36,
      minItemSize: 26,
      labelGap: 0,
      gap: 2,
    },
    D: {
      width: 42,
      icon: 16,
      labelSize: 0,
      itemSize: 32,
      minItemSize: 24,
      labelGap: 0,
      gap: 1,
    },
  },
  below: {
    A: {
      width: 88,
      icon: 20,
      labelSize: 11,
      itemSize: 48,
      minItemSize: 42,
      labelGap: 4,
      gap: 4,
    },
    B: {
      width: 84,
      icon: 18,
      labelSize: 10.5,
      itemSize: 44,
      minItemSize: 40,
      labelGap: 3,
      gap: 2,
    },
    C: {
      width: 80,
      icon: 17,
      labelSize: 10,
      itemSize: 40,
      minItemSize: 38,
      labelGap: 3,
      gap: 2,
    },
    D: {
      width: 76,
      icon: 16,
      labelSize: 9.5,
      itemSize: 36,
      minItemSize: 36,
      labelGap: 2,
      gap: 2,
    },
  },
  beside: {
    A: {
      width: 208,
      icon: 20,
      labelSize: 14,
      itemSize: 38,
      minItemSize: 30,
      labelGap: 10,
      gap: 2,
    },
    B: {
      width: 192,
      icon: 18,
      labelSize: 13,
      itemSize: 34,
      minItemSize: 28,
      labelGap: 9,
      gap: 2,
    },
    C: {
      width: 176,
      icon: 16,
      labelSize: 12.5,
      itemSize: 30,
      minItemSize: 26,
      labelGap: 8,
      gap: 1,
    },
    D: {
      width: 168,
      icon: 15,
      labelSize: 12,
      itemSize: 27,
      minItemSize: 24,
      labelGap: 7,
      gap: 1,
    },
  },
};

export const TOP_NAV: NavSpecs<TopNavSpec> = {
  none: {
    A: { height: 50, icon: 20, labelSize: 0, paddingX: 10, labelGap: 0 },
    B: { height: 46, icon: 18, labelSize: 0, paddingX: 9, labelGap: 0 },
    C: { height: 42, icon: 17, labelSize: 0, paddingX: 8, labelGap: 0 },
    D: { height: 38, icon: 15, labelSize: 0, paddingX: 7, labelGap: 0 },
  },
  below: {
    A: { height: 58, icon: 18, labelSize: 10, paddingX: 10, labelGap: 2 },
    B: { height: 50, icon: 16, labelSize: 9, paddingX: 8, labelGap: 2 },
    C: { height: 48, icon: 15, labelSize: 9, paddingX: 7, labelGap: 2 },
    D: { height: 46, icon: 14, labelSize: 9, paddingX: 5, labelGap: 1 },
  },
  beside: {
    A: { height: 50, icon: 17, labelSize: 13, paddingX: 12, labelGap: 7 },
    B: { height: 47, icon: 16, labelSize: 12, paddingX: 11, labelGap: 6 },
    C: { height: 44, icon: 15, labelSize: 11.5, paddingX: 10, labelGap: 6 },
    D: { height: 38, icon: 14, labelSize: 10.5, paddingX: 8, labelGap: 4 },
  },
};

type SpecChoice = Pick<SidebarStyle, 'labels' | 'density' | 'showShortcuts'>;

export function leftNavSpec(choice: SpecChoice): LeftNavSpec {
  const spec = LEFT_NAV[choice.labels][choice.density];
  if (!choice.showShortcuts) return spec;
  if (choice.labels === 'beside')
    return { ...spec, width: spec.width + SHORTCUT_COLUMN };
  return {
    ...spec,
    itemSize: spec.itemSize + SHORTCUT_LINE,
    // The icon and its shortcut need both lines however low the window is.
    minItemSize: spec.icon + SHORTCUT_LINE + captionHeight(spec) + 6,
  };
}

export function topNavSpec(choice: SpecChoice): TopNavSpec {
  const spec = TOP_NAV[choice.labels][choice.density];
  if (!choice.showShortcuts || choice.labels === 'beside') return spec;
  return { ...spec, height: spec.height + SHORTCUT_LINE };
}

function captionHeight(spec: LeftNavSpec): number {
  return spec.labelSize === 0 ? 0 : spec.labelGap + spec.labelSize * 1.25;
}

/** Height of a button on the bar at the top: the bar without its margins. */
export const topItemHeight = (spec: TopNavSpec): number =>
  Math.max(28, spec.height - 10);

/** A px size that follows the interface scale, which sets the root font size. */
export const scaled = (px: number): string => `${px / 16}rem`;
