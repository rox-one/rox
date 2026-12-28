import { useFeatureFlag } from '@app/lib/analytics/posthog';
import { useOptionalExtensionHost } from '@app/lib/extension-host/context/extension-host-context';
import { openExtensionPanel } from '@app/lib/extension-host/extension-host';
import type { RegistryRow } from '@app/lib/extension-host/primitives/registries';
import { RAIL_PANEL_ICONS } from '@app/lib/extension-host/rail-icons.generated';
import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import { enableExtensionSurfacesV2 } from '@core/constant/featureFlags';
import DotsThreeIcon from '@icon/system/regular/dots-three.svg';
import PuzzlePieceIcon from '@icon/system/regular/puzzle-piece.svg';
import { Button, cn, Dropdown } from '@ui';
import { createMemo, For, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { scaled } from './density-config';
import {
  NavButtonContent,
  navButton,
  navMenuPlacement,
  navTooltipPlacement,
} from './nav-button';
import { type NavFrame, useNavFrame } from './nav-frame';
import type { NavIcon } from './nav-glyph';
import { railExtensionZone } from './rail-fit';

type RailPanelRow = RegistryRow<'panel'>;

function railExtensionIcon(name: string | undefined): NavIcon {
  return (name && RAIL_PANEL_ICONS[name]) || PuzzlePieceIcon;
}

function railPanelTitle(row: RailPanelRow): string {
  return t(
    `${row.namespace}.${row.contribution.titleKey}` as Parameters<typeof t>[0]
  );
}

function openRailPanel(row: RailPanelRow) {
  openExtensionPanel(row.packageId, row.contribution.id);
  globalSplitManager()?.returnFocus();
}

function isRailPanelActive(row: RailPanelRow): boolean {
  const active = globalSplitManager()?.activeSplit()?.content();
  return (
    active?.type === 'component' &&
    active.id === 'extension-view' &&
    active.params?.extension === row.packageId &&
    active.params?.view === row.contribution.id
  );
}

/** A row or square fills the rail; on the bar a button is as wide as its icon. */
const panelItemClass = (frame: NavFrame) =>
  cn('flex', frame.position === 'left' && 'w-full');

function ExtensionRailButton(props: { row: RailPanelRow }) {
  const frame = useNavFrame();
  const title = () => railPanelTitle(props.row);
  const iconSize = () =>
    frame.position === 'top' ? frame.top().icon : frame.left().icon;
  return (
    <li class={panelItemClass(frame)}>
      <Button
        aria-label={title()}
        {...navButton(frame, {
          active: isRailPanelActive(props.row),
          action: true,
        })}
        tooltip={{ content: title(), placement: navTooltipPlacement(frame) }}
        data-sidebar-extension-item={props.row.key}
        onClick={() => openRailPanel(props.row)}
      >
        <NavButtonContent
          frame={frame}
          action
          caption={title()}
          glyph={
            <Dynamic
              component={railExtensionIcon(props.row.contribution.icon)}
              aria-hidden="true"
              style={{
                width: scaled(iconSize()),
                height: scaled(iconSize()),
              }}
            />
          }
        />
      </Button>
    </li>
  );
}

/** Extension panels past the zone's limit, in a menu of its own. */
function ExtensionRailOverflow(props: { rows: readonly RailPanelRow[] }) {
  const frame = useNavFrame();
  return (
    <li class={panelItemClass(frame)}>
      <Dropdown placement={navMenuPlacement(frame, 'start')} gutter={6}>
        <Dropdown.Trigger
          aria-label={t('nav.moreOptions')}
          {...navButton(frame, { action: true })}
          tooltip={{
            content: t('nav.moreOptions'),
            placement: navTooltipPlacement(frame),
          }}
          data-sidebar-extension-overflow
        >
          <NavButtonContent
            frame={frame}
            action
            caption={t('nav.moreOptions')}
            glyph={<DotsThreeIcon class="size-5" />}
          />
        </Dropdown.Trigger>
        <Dropdown.Content class="min-w-[14rem]">
          <Dropdown.Group>
            <For each={props.rows}>
              {(row) => (
                <Dropdown.Item
                  class="gap-2"
                  data-sidebar-extension-item={row.key}
                  onSelect={() => openRailPanel(row)}
                >
                  <Dynamic
                    component={railExtensionIcon(row.contribution.icon)}
                    class="size-4 shrink-0 text-ink-muted"
                  />
                  <span class="flex-1 truncate text-ink">
                    {railPanelTitle(row)}
                  </span>
                </Dropdown.Item>
              )}
            </For>
          </Dropdown.Group>
        </Dropdown.Content>
      </Dropdown>
    </li>
  );
}

/** Buttons of the extension panels that ask for a place in the navigation. */
export function ExtensionPanels() {
  const frame = useNavFrame();
  const extensionHost = useOptionalExtensionHost();
  const surfacesFlag = useFeatureFlag(enableExtensionSurfacesV2);
  const panels = () =>
    (extensionHost?.registries.rows('panel') ?? []).filter(
      (row) => row.contribution.placement === 'rail'
    );
  // With surfaces v2 the host fixes the zone: order by key, at most four,
  // the rest in the zone's own menu so they never push nav items into More.
  const zone = createMemo(() =>
    surfacesFlag().enabled
      ? railExtensionZone(panels())
      : { rail: panels(), overflow: [] }
  );

  return (
    <Show when={panels().length > 0}>
      <ul
        class={cn(
          'flex shrink-0 items-center gap-1',
          frame.position === 'left' && 'w-full flex-col pt-1'
        )}
        data-sidebar-extension-rail
      >
        <For each={zone().rail}>
          {(row) => <ExtensionRailButton row={row} />}
        </For>
        <Show when={zone().overflow.length > 0}>
          <ExtensionRailOverflow rows={zone().overflow} />
        </Show>
      </ul>
    </Show>
  );
}
