import { t } from '@app/lib/i18n';
import { globalTabManager } from '@app/signal/tabLayout';
import { NavShortcut } from '@components/app/sidebar-next/nav-button';
import { NavGlyph } from '@components/app/sidebar-next/nav-glyph';
import {
  customizableNavItems,
  SIDEBAR_NEXT_NAV_ITEMS,
} from '@components/app/sidebar-next/nav-items';
import { useNavItemGates } from '@components/app/sidebar-next/use-nav-item-gates';
import {
  type SidebarDensity,
  type SidebarPrefsContextValue,
  type SidebarStyle,
  useSidebarPrefsOrFallback,
} from '@components/app/sidebar-next/use-sidebar-prefs';
import { TOKENS } from '@core/hotkey/tokens';
import ArrowCounterClockwiseIcon from '@icon/system/regular/arrow-counter-clockwise.svg';
import ArrowDownIcon from '@icon/system/regular/arrow-down.svg';
import ArrowUpIcon from '@icon/system/regular/arrow-up.svg';
import {
  canZoomInterface,
  interfaceZoom,
  setInterfaceZoom,
  zoomChoices,
} from '@macro/tauri/zoom';
import { Button, cn, OptionSelect, Tabs, ToggleSwitch } from '@ui';
import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import { SettingsCard, SettingsRow } from '../primitives';
import { NavigationPreview } from './navigation-preview';

type Preset = {
  id: string;
  label: () => string;
  style: Pick<SidebarStyle, 'position' | 'labels' | 'density' | 'look'>;
};

/** Ready looks to start from; every part of them can be changed below. */
const PRESETS: readonly Preset[] = [
  {
    id: 'narrow',
    label: () => t('settingsNavigation.presetNarrow'),
    style: { position: 'left', labels: 'none', density: 'C', look: 'free' },
  },
  {
    id: 'list',
    label: () => t('settingsNavigation.presetList'),
    style: { position: 'left', labels: 'beside', density: 'C', look: 'free' },
  },
  {
    id: 'captions',
    label: () => t('settingsNavigation.presetCaptions'),
    style: { position: 'left', labels: 'below', density: 'C', look: 'free' },
  },
  {
    id: 'top-pills',
    label: () => t('settingsNavigation.presetTopPills'),
    style: {
      position: 'top',
      labels: 'beside',
      density: 'C',
      look: 'pills',
    },
  },
  {
    id: 'top-free',
    label: () => t('settingsNavigation.presetTopFree'),
    style: {
      position: 'top',
      labels: 'beside',
      density: 'C',
      look: 'free',
    },
  },
  {
    id: 'top-icons',
    label: () => t('settingsNavigation.presetTopIcons'),
    style: {
      position: 'top',
      labels: 'none',
      density: 'C',
      look: 'capsule',
    },
  },
];

const matches = (style: SidebarStyle, preset: Preset): boolean =>
  Object.entries(preset.style).every(
    ([key, value]) => style[key as keyof SidebarStyle] === value
  );

const DENSITIES: readonly SidebarDensity[] = ['A', 'B', 'C', 'D'];

/** Sections whose glyphs show what each icon set looks like. */
const SAMPLE_ITEMS = SIDEBAR_NEXT_NAV_ITEMS.filter((item) =>
  ['home', 'mail', 'tasks', 'calendar'].includes(item.id)
);

function PresetPicker(props: { sidebar: SidebarPrefsContextValue }) {
  const { prefs, setSidebarStyle } = props.sidebar;
  const name = createUniqueId();
  return (
    <fieldset class="min-w-0">
      <legend class="mb-2 text-base text-ink">
        {t('settingsNavigation.presets')}
      </legend>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
        <For each={PRESETS}>
          {(preset) => (
            <label class="relative flex min-w-0 flex-col gap-2 rounded-xl border border-edge-muted p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink has-checked:border-accent/50 has-checked:bg-selected has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent motion-reduce:transition-none">
              <input
                type="radio"
                name={name}
                value={preset.id}
                checked={matches(prefs(), preset)}
                data-nav-preset={preset.id}
                class="sr-only"
                onChange={() => setSidebarStyle(preset.style)}
              />
              <NavigationPreview style={{ ...prefs(), ...preset.style }} />
              <span class="text-center text-xs">{preset.label()}</span>
            </label>
          )}
        </For>
      </div>
    </fieldset>
  );
}

function StyleRows(props: { sidebar: SidebarPrefsContextValue }) {
  const { prefs, setSidebarStyle } = props.sidebar;
  const isTop = () => prefs().position === 'top';
  const densityLabel = (density: SidebarDensity) =>
    t(`settingsNavigation.density${density}`);
  const percent = (zoom: number) => `${Math.round(zoom * 100)}%`;

  return (
    <SettingsCard>
      <SettingsRow label={t('settingsNavigation.position')}>
        <Tabs
          aria-label={t('settingsNavigation.positionLabel')}
          options={[
            { value: 'left', label: t('settingsNavigation.left') },
            { value: 'top', label: t('settingsNavigation.top') },
          ]}
          value={prefs().position}
          // Each place starts with the look made for it.
          onChange={(position) =>
            setSidebarStyle({ position, look: undefined })
          }
        />
      </SettingsRow>
      <SettingsRow label={t('settingsNavigation.labels')}>
        <Tabs
          aria-label={t('settingsNavigation.labels')}
          options={[
            { value: 'none', label: t('settingsNavigation.labelsNone') },
            { value: 'beside', label: t('settingsNavigation.labelsBeside') },
            { value: 'below', label: t('settingsNavigation.labelsBelow') },
          ]}
          value={prefs().labels}
          onChange={(labels) => setSidebarStyle({ labels })}
        />
      </SettingsRow>
      <SettingsRow label={t('settingsNavigation.density')}>
        <OptionSelect
          label={t('settingsNavigation.density')}
          size="row"
          options={DENSITIES.map((density) => ({
            value: density,
            label: densityLabel(density),
          }))}
          value={prefs().density}
          onChange={(density) => setSidebarStyle({ density })}
          testId="nav-density"
        />
      </SettingsRow>
      <SettingsRow label={t('settingsNavigation.look')}>
        <Tabs
          aria-label={t('settingsNavigation.look')}
          options={[
            { value: 'free', label: t('settingsNavigation.lookFree') },
            { value: 'pills', label: t('settingsNavigation.lookPills') },
            { value: 'capsule', label: t('settingsNavigation.lookCapsule') },
          ]}
          value={prefs().look}
          onChange={(look) => setSidebarStyle({ look })}
        />
      </SettingsRow>
      <SettingsRow
        label={t('settingsNavigation.utilities')}
        description={t('settingsNavigation.utilitiesHint')}
      >
        <Tabs
          aria-label={t('settingsNavigation.utilities')}
          options={[
            { value: 'edge', label: t('settingsNavigation.utilitiesEdge') },
            {
              value: 'sections',
              label: t('settingsNavigation.utilitiesSections'),
            },
          ]}
          value={prefs().utilities}
          onChange={(utilities) => setSidebarStyle({ utilities })}
        />
      </SettingsRow>
      <Show when={isTop() && globalTabManager()}>
        <SettingsRow
          label={t('settingsNavigation.windowTabs')}
          description={t('settingsNavigation.windowTabsHint')}
        >
          <Tabs
            aria-label={t('settingsNavigation.windowTabs')}
            options={[
              {
                value: 'above',
                label: t('settingsNavigation.windowTabsAbove'),
              },
              {
                value: 'below',
                label: t('settingsNavigation.windowTabsBelow'),
              },
            ]}
            value={prefs().windowTabs}
            onChange={(windowTabs) => setSidebarStyle({ windowTabs })}
          />
        </SettingsRow>
      </Show>
      <SettingsRow
        label={t('settingsNavigation.showShortcuts')}
        description={t('settingsNavigation.showShortcutsHint')}
      >
        <ToggleSwitch
          checked={prefs().showShortcuts}
          aria-label={t('settingsNavigation.showShortcuts')}
          onChange={(showShortcuts) => setSidebarStyle({ showShortcuts })}
        />
      </SettingsRow>
      <SettingsRow
        label={t('settingsNavigation.icons')}
        description={
          <span class="flex flex-wrap gap-3 pt-1 text-ink-muted">
            <For each={SAMPLE_ITEMS}>
              {(item, index) => (
                <NavGlyph
                  icon={item.icon}
                  iconActive={item.iconActive}
                  active={index() === 0}
                  activeStyle={prefs().activeGlyph}
                  itemId={item.id}
                  iconSet={prefs().iconSet}
                  isometricLook={prefs().isometricLook}
                  class="size-5"
                />
              )}
            </For>
          </span>
        }
      >
        <Tabs
          aria-label={t('settingsNavigation.iconsLabel')}
          options={[
            { value: 'phosphor', label: t('settingsNavigation.iconsRox') },
            { value: 'rune', label: t('settingsNavigation.iconsRune') },
            {
              value: 'isometric',
              label: t('settingsNavigation.iconsIsometric'),
            },
          ]}
          value={prefs().iconSet}
          onChange={(iconSet) => setSidebarStyle({ iconSet })}
        />
      </SettingsRow>
      <Show when={prefs().iconSet === 'isometric'}>
        <SettingsRow label={t('settingsNavigation.isometricLook')}>
          <Tabs
            aria-label={t('settingsNavigation.isometricLookLabel')}
            options={[
              {
                value: 'accent',
                label: t('settingsNavigation.isometricAccent'),
              },
              {
                value: 'glass',
                label: t('settingsNavigation.isometricGlass'),
              },
              { value: 'mono', label: t('settingsNavigation.isometricMono') },
            ]}
            value={prefs().isometricLook}
            onChange={(isometricLook) => setSidebarStyle({ isometricLook })}
          />
        </SettingsRow>
      </Show>
      <SettingsRow label={t('settingsNavigation.activeGlyph')}>
        <Tabs
          aria-label={t('settingsNavigation.activeGlyph')}
          options={[
            { value: 'soft', label: t('settingsNavigation.activeGlyphSoft') },
            {
              value: 'outline',
              label: t('settingsNavigation.activeGlyphOutline'),
            },
            {
              value: 'filled',
              label: t('settingsNavigation.activeGlyphFilled'),
            },
          ]}
          value={prefs().activeGlyph}
          onChange={(activeGlyph) => setSidebarStyle({ activeGlyph })}
        />
      </SettingsRow>
      <Show when={canZoomInterface()}>
        <SettingsRow
          label={t('settingsNavigation.zoom')}
          description={t('settingsNavigation.zoomHint')}
        >
          <OptionSelect
            label={t('settingsNavigation.zoom')}
            size="row"
            options={zoomChoices().map((zoom) => ({
              value: String(zoom),
              label: percent(zoom),
            }))}
            value={String(interfaceZoom())}
            placeholder={percent(interfaceZoom())}
            onChange={(zoom) => setInterfaceZoom(Number(zoom))}
            testId="interface-zoom"
          />
        </SettingsRow>
      </Show>
    </SettingsCard>
  );
}

function SectionOrder(props: { sidebar: SidebarPrefsContextValue }) {
  const { prefs, setSidebarItemVisible, reorderSidebarItems } = props.sidebar;
  const gates = useNavItemGates(prefs);
  const [dragIndex, setDragIndex] = createSignal<number | null>(null);
  const items = createMemo(() => customizableNavItems(gates()));
  const [announcement, setAnnouncement] = createSignal('');
  let list: HTMLUListElement | undefined;

  const moveItem = (from: number, to: number) => {
    const count = items().length;
    if (from < 0 || to < 0 || to >= count) return;
    const item = items()[from];
    reorderSidebarItems(
      from,
      to,
      items().map(({ id }) => id)
    );
    setAnnouncement(
      t('settingsNavigation.moved', {
        section: item.label,
        position: to + 1,
        count,
      })
    );
  };

  /** Moves with the keyboard and keeps focus on the section that moved. */
  const moveFromButton = (id: string, from: number, step: 1 | -1) => {
    moveItem(from, from + step);
    // Moving the row in the page drops focus, and at either end the pressed
    // button turns off: take the other one then.
    queueMicrotask(() => {
      const row = list?.querySelector(`[data-nav-order-item="${id}"]`);
      const buttons = Array.from(
        row?.querySelectorAll<HTMLButtonElement>('button[data-nav-move]') ?? []
      );
      const same = buttons.find(
        (button) => button.dataset.navMove === String(step)
      );
      const target = same?.disabled
        ? buttons.find((button) => !button.disabled)
        : same;
      target?.focus();
    });
  };

  return (
    <div class="flex flex-col gap-2">
      <div class="flex flex-col gap-0.5">
        <span class="text-base text-ink">{t('settingsNavigation.order')}</span>
        <span class="text-sm text-ink-muted">
          {t('settingsNavigation.orderHint')}
        </span>
      </div>
      <ul
        ref={list}
        aria-label={t('settingsNavigation.order')}
        class="flex flex-col divide-y divide-edge-muted rounded-xl border border-card-line bg-card-fill"
      >
        <For each={items()}>
          {(item, index) => {
            const isVisible = () => !prefs().hidden.has(item.id);
            return (
              <li
                draggable
                data-nav-order-item={item.id}
                class={cn(
                  'flex cursor-grab items-center justify-between gap-2 px-3 py-1.5 text-sm',
                  dragIndex() === index() && 'opacity-50'
                )}
                onDragStart={() => setDragIndex(index())}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  const from = dragIndex();
                  setDragIndex(null);
                  if (from !== null && from !== index()) {
                    moveItem(from, index());
                  }
                }}
                onDragEnd={() => setDragIndex(null)}
              >
                <div class="flex min-w-0 items-center gap-2.5">
                  <span class="w-5 shrink-0 text-right text-xs text-ink-muted tabular-nums">
                    {index() + 1}
                  </span>
                  <NavGlyph
                    icon={item.icon}
                    itemId={item.id}
                    iconSet={prefs().iconSet}
                    isometricLook={prefs().isometricLook}
                    class={cn(
                      'size-4 text-ink-muted',
                      !isVisible() && 'opacity-50'
                    )}
                  />
                  <span
                    class={cn(
                      'min-w-0 break-words',
                      isVisible() ? 'text-ink' : 'text-ink-muted'
                    )}
                  >
                    {item.label}
                  </span>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <NavShortcut
                    tokens={[TOKENS.sidebar.goToLeader, item.hotkeyToken]}
                    class="mr-1.5"
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    data-nav-move="-1"
                    aria-label={t('settingsNavigation.moveUp', {
                      section: item.label,
                    })}
                    disabled={index() === 0}
                    onClick={() => moveFromButton(item.id, index(), -1)}
                  >
                    <ArrowUpIcon class="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    data-nav-move="1"
                    aria-label={t('settingsNavigation.moveDown', {
                      section: item.label,
                    })}
                    disabled={index() >= items().length - 1}
                    onClick={() => moveFromButton(item.id, index(), 1)}
                  >
                    <ArrowDownIcon class="size-3.5" />
                  </Button>
                  <ToggleSwitch
                    checked={isVisible()}
                    aria-label={t('settingsNavigation.showSection', {
                      section: item.label,
                    })}
                    onChange={(visible) =>
                      setSidebarItemVisible(item.id, visible)
                    }
                  />
                </div>
              </li>
            );
          }}
        </For>
      </ul>
      <span class="sr-only" aria-live="assertive">
        {announcement()}
      </span>
    </div>
  );
}

/**
 * How the app navigation looks and what it holds: ready looks to start from,
 * each part of a look on its own, the interface scale, and the sections with
 * a switch and an order.
 */
export const NavigationAppearanceSection = () => {
  // One store for the whole section: outside the sidebar's provider each call
  // makes its own, and their saves would undo each other.
  const sidebar = useSidebarPrefsOrFallback();
  return (
    <div
      data-settings-section="navigation-appearance"
      class="flex flex-col gap-6"
    >
      <PresetPicker sidebar={sidebar} />
      <StyleRows sidebar={sidebar} />
      <Button
        variant="secondary"
        size="sm"
        class="self-start"
        onClick={sidebar.resetSidebarStyle}
      >
        <ArrowCounterClockwiseIcon class="size-3.5" />
        {t('settingsNavigation.resetStyle')}
      </Button>
      <SectionOrder sidebar={sidebar} />
    </div>
  );
};
