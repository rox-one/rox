import { makePersistedState } from '@app/lib/persistence';
import { createAssertedContextProvider } from '@core/context/createContext';
import { createMemo, createSignal } from 'solid-js';
import { z } from 'zod';

const STORAGE_KEY = 'macro:sidebar:prefs';
const LEGACY_PINNED_KEY = 'macro:sidebar:pinned-items';

/**
 * Sections that started in the More menu before version 5. Saves from then
 * list them although nobody chose to hide them, so they are shown again.
 */
const FORMER_DEFAULT_HIDDEN_IDS: readonly string[] = [
  'calls',
  'reviews',
  'booking-links',
  'activity',
  'examples',
];

const positionSchema = z.enum(['left', 'top']);
const labelsSchema = z.enum(['none', 'below', 'beside']);
const densitySchema = z.enum(['A', 'B', 'C', 'D']);
const iconSetSchema = z.enum(['phosphor', 'rune', 'isometric']);
const isometricLookSchema = z.enum(['accent', 'glass', 'mono']);
const lookSchema = z.enum(['free', 'pills', 'capsule']);
const activeGlyphSchema = z.enum(['soft', 'outline', 'filled']);
const utilitiesSchema = z.enum(['edge', 'sections']);
const windowTabsSchema = z.enum(['above', 'below']);

export type SidebarPosition = z.infer<typeof positionSchema>;
/** Where a section's name stands: in the tooltip only, under or beside its icon. */
export type SidebarLabels = z.infer<typeof labelsSchema>;
/** Size preset, from A (spacious) to D (narrowest). */
export type SidebarDensity = z.infer<typeof densitySchema>;
export type SidebarIconSet = z.infer<typeof iconSetSchema>;
/** Surface treatment for the 3D isometric icon pack. */
export type SidebarIsometricLook = z.infer<typeof isometricLookSchema>;
/** Bare buttons, a pill around each, or one capsule around all of them. */
export type SidebarLook = z.infer<typeof lookSchema>;
/** How the open section's icon differs from the others. */
export type SidebarActiveGlyph = z.infer<typeof activeGlyphSchema>;
/** Help, Settings and the account: at the far edge, or right after the sections. */
export type SidebarUtilities = z.infer<typeof utilitiesSchema>;
/** The desktop app's window tabs, relative to a navigation bar at the top. */
export type SidebarWindowTabs = z.infer<typeof windowTabsSchema>;

/** Global icon style read by components rendered outside `<SidebarPrefsProvider>`. */
export type GlobalIconStyle = {
  iconSet: SidebarIconSet;
  isometricLook: SidebarIsometricLook;
};

/** How the navigation looks, apart from which sections it holds. */
export type SidebarStyle = {
  position: SidebarPosition;
  labels: SidebarLabels;
  density: SidebarDensity;
  iconSet: SidebarIconSet;
  isometricLook: SidebarIsometricLook;
  look: SidebarLook;
  activeGlyph: SidebarActiveGlyph;
  /** Whether every button always shows its shortcut, not only its tooltip. */
  showShortcuts: boolean;
  utilities: SidebarUtilities;
  windowTabs: SidebarWindowTabs;
};

export type SidebarPrefs = SidebarStyle & {
  /** Item ids hidden from the outer rail. */
  hidden: Set<string>;
  /** Custom rail order. Missing ids fall back to the default catalog order. */
  order: string[];
};

/** A narrow column of icons, for everyone who has not chosen another look. */
export const DEFAULT_SIDEBAR_STYLE: Readonly<SidebarStyle> = {
  position: 'left',
  labels: 'none',
  density: 'C',
  iconSet: 'phosphor',
  isometricLook: 'accent',
  look: 'free',
  activeGlyph: 'soft',
  showShortcuts: false,
  utilities: 'edge',
  windowTabs: 'above',
};

/** The bar at the top starts with a pill around each section. */
const DEFAULT_TOP_LOOK: SidebarLook = 'pills';

/**
 * What the person chose. Only chosen values are saved, so a later change of a
 * default reaches everyone who never touched that setting. A value this build
 * does not know reads as not chosen.
 */
const chosenPrefsSchema = z.object({
  hidden: z.array(z.string()).optional().catch(undefined),
  order: z.array(z.string()).optional().catch(undefined),
  position: positionSchema.optional().catch(undefined),
  labels: labelsSchema.optional().catch(undefined),
  density: densitySchema.optional().catch(undefined),
  iconSet: iconSetSchema.optional().catch(undefined),
  isometricLook: isometricLookSchema.optional().catch(undefined),
  look: lookSchema.optional().catch(undefined),
  activeGlyph: activeGlyphSchema.optional().catch(undefined),
  showShortcuts: z.boolean().optional().catch(undefined),
  utilities: utilitiesSchema.optional().catch(undefined),
  windowTabs: windowTabsSchema.optional().catch(undefined),
});

type ChosenPrefs = z.infer<typeof chosenPrefsSchema>;

/** Versions 1 to 4 saved every value, chosen or not, and had a fifth density. */
const formerPrefsSchema = z.object({
  hidden: z.array(z.string()).catch([]),
  order: z.array(z.string()).catch([]),
  position: positionSchema.catch('left'),
  density: z.enum(['A', 'B', 'C', 'D', 'E']).catch('C'),
  iconSet: iconSetSchema.catch('phosphor'),
});

type FormerPrefs = z.infer<typeof formerPrefsSchema>;

/** The former density as today's labels and size, looking as it did. */
function formerLook(
  former: FormerPrefs
): Pick<ChosenPrefs, 'labels' | 'density'> {
  const { position, density } = former;
  // The former default, so not a choice: it takes the new one.
  if (position === 'left' && density === 'C') return {};
  if (density === 'E') return { labels: 'none', density: 'C' };
  // The top bar's two smaller sizes had the name beside the icon.
  const beside = position === 'top' && (density === 'C' || density === 'D');
  return { labels: beside ? 'beside' : 'below', density };
}

function chosenFromFormer(former: FormerPrefs): ChosenPrefs {
  const hidden = former.hidden.filter(
    (id) => !FORMER_DEFAULT_HIDDEN_IDS.includes(id)
  );
  return {
    ...formerLook(former),
    ...(hidden.length > 0 && { hidden }),
    ...(former.order.length > 0 && { order: former.order }),
    ...(former.position === 'top' && { position: former.position }),
    ...(former.iconSet !== 'phosphor' && { iconSet: former.iconSet }),
  };
}

function readChosenPrefs(): ChosenPrefs {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return {};
    const saved: unknown = JSON.parse(stored);
    const { version } = z.object({ version: z.number().catch(0) }).parse(saved);
    return version >= 5
      ? chosenPrefsSchema.parse(saved)
      : chosenFromFormer(formerPrefsSchema.parse(saved));
  } catch {
    // Unreadable or blocked storage: nothing counts as chosen.
    return {};
  }
}

function saveChosenPrefs(chosen: ChosenPrefs): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 5, ...chosen })
    );
    localStorage.removeItem(LEGACY_PINNED_KEY);
  } catch {
    // Storage may be blocked or full. The choice still holds this session.
  }
}

function withDefaults(chosen: ChosenPrefs): SidebarPrefs {
  const { hidden, order, ...style } = chosen;
  const picked = Object.fromEntries(
    Object.entries(style).filter(([, value]) => value !== undefined)
  );
  return {
    ...DEFAULT_SIDEBAR_STYLE,
    ...(chosen.position === 'top' && { look: DEFAULT_TOP_LOOK }),
    ...picked,
    hidden: new Set(hidden),
    order: order ?? [],
  };
}

/**
 * The saved preferences, read from this device's storage. The app reads them
 * outside the sidebar too, to find the default page.
 */
export function loadSidebarPrefs(): SidebarPrefs {
  return withDefaults(readChosenPrefs());
}

function readGlobalIconStyle(): GlobalIconStyle {
  const prefs = loadSidebarPrefs();
  return {
    iconSet: prefs.iconSet,
    isometricLook: prefs.isometricLook,
  };
}

const [globalIconStyle, setGlobalIconStyle] = createSignal<GlobalIconStyle>(
  readGlobalIconStyle()
);

function syncGlobalIconStyle(
  prefs: Pick<SidebarPrefs, 'iconSet' | 'isometricLook'>
): void {
  const current = globalIconStyle();
  if (
    current.iconSet === prefs.iconSet &&
    current.isometricLook === prefs.isometricLook
  ) {
    return;
  }
  setGlobalIconStyle({
    iconSet: prefs.iconSet,
    isometricLook: prefs.isometricLook,
  });
}

/** Re-read `macro:sidebar:prefs` into the global icon style signal. */
export function refreshGlobalIconStyle(): void {
  syncGlobalIconStyle(loadSidebarPrefs());
}

if (
  typeof window !== 'undefined' &&
  typeof window.addEventListener === 'function'
) {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      refreshGlobalIconStyle();
    }
  });
}

/**
 * Reactive global icon style reader for components rendered outside
 * `<SidebarPrefsProvider>` (for example `<EntityIcon>` in portals or modals).
 */
export function currentGlobalIconStyle(): GlobalIconStyle {
  return globalIconStyle();
}

function createSidebarPrefsStore() {
  // Read before the first paint, so the navigation never shows the default
  // look and then jumps to the chosen one.
  const [chosen, setChosen] = makePersistedState(
    createSignal<ChosenPrefs>({}),
    { storages: { restore: readChosenPrefs, write: saveChosenPrefs } }
  );
  const prefs = createMemo(() => withDefaults(chosen()));
  syncGlobalIconStyle(prefs());

  const applyChosen = (next: ChosenPrefs) => {
    setChosen(next);
    syncGlobalIconStyle(withDefaults(next));
  };

  const choose = (change: ChosenPrefs) =>
    applyChosen({ ...chosen(), ...change });

  /** Toggle whether an item is visible on the outer rail. */
  function setSidebarItemVisible(itemId: string, visible: boolean): void {
    const hidden = new Set(prefs().hidden);
    if (visible) hidden.delete(itemId);
    else hidden.add(itemId);
    choose({ hidden: [...hidden] });
  }

  /** Hide an item from the outer rail. */
  function hideSidebarItem(itemId: string): void {
    setSidebarItemVisible(itemId, false);
  }

  /** Reorder items by moving the item at `fromIndex` to `toIndex`. */
  function reorderSidebarItems(
    fromIndex: number,
    toIndex: number,
    orderIds: readonly string[]
  ): void {
    if (fromIndex === toIndex) return;
    if (fromIndex < 0 || toIndex < 0) return;
    if (fromIndex >= orderIds.length || toIndex >= orderIds.length) return;

    const nextOrder = [...orderIds];
    const [removed] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, removed);

    choose({ order: nextOrder });
  }

  /** Change one or more looks of the navigation, keeping the rest. */
  function setSidebarStyle(change: Partial<SidebarStyle>): void {
    choose(change);
  }

  /** Back to the default look. Hidden sections and their order stay. */
  function resetSidebarStyle(): void {
    const { hidden, order } = chosen();
    applyChosen({ ...(hidden && { hidden }), ...(order && { order }) });
  }

  return {
    prefs,
    hideSidebarItem,
    setSidebarItemVisible,
    reorderSidebarItems,
    setSidebarStyle,
    resetSidebarStyle,
  };
}

export type SidebarPrefsContextValue = ReturnType<
  typeof createSidebarPrefsStore
>;

export const [SidebarPrefsProvider, useSidebarPrefs] =
  createAssertedContextProvider('SidebarPrefs', createSidebarPrefsStore);

/**
 * Returns the nearest `<SidebarPrefsProvider>` value, or creates a standalone
 * persisted store when rendered outside the provider (e.g. mobile settings
 * dialogs or isolated unit tests).
 */
export function useSidebarPrefsOrFallback(): SidebarPrefsContextValue {
  try {
    return useSidebarPrefs();
  } catch {
    return createSidebarPrefsStore();
  }
}
