import { useOptionalExtensionHost } from '@app/lib/extension-host/context/extension-host-context';
import type { ComponentProps } from '@app/lib/extension-host/core/types';
import { openExtensionPanel } from '@app/lib/extension-host/extension-host';
import { EXTENSION_MANIFESTS } from '@app/lib/extension-host/manifests.generated';
import type { ExtensionHost } from '@app/lib/extension-host/primitives/host';
import type { RegistryRow } from '@app/lib/extension-host/primitives/registries';
import { RAIL_PANEL_ICONS } from '@app/lib/extension-host/rail-icons.generated';
import { RenderedContribution } from '@app/lib/extension-host/views/rendered-contribution';
import { t } from '@app/lib/i18n';
import PuzzlePieceIcon from '@icon/system/regular/puzzle-piece.svg';
import { createMemo, Show } from 'solid-js';
import { WidgetCard } from './bento/HomeWidgetFrame';
import {
  type HomePlugin,
  type HomePlugins,
  pluginWidgetId,
} from './bento/plugin-widget';
import { useHomeNavigation } from './home-navigation';

type Panel = RegistryRow<'panel'>;

/** A panel that stands on its own: not beside an object, nor about one. */
const standsAlone = ({ contribution }: Panel) =>
  contribution.placement !== 'side-panel' && !contribution.objectTypes?.length;

function describe(host: ExtensionHost, row: Panel): HomePlugin {
  const name = EXTENSION_MANIFESTS.find(({ id }) => id === row.packageId)
    ?.display.nameKey;
  const { icon, titleKey } = row.contribution;
  return {
    id: pluginWidgetId(row.key),
    title: host.translate(row.key, titleKey),
    source: name ? host.translate(row.key, name) : row.packageId,
    icon: (icon && RAIL_PANEL_ICONS[icon]) || PuzzlePieceIcon,
  };
}

/** The panels of the plugins the person has switched on, as Home's widgets. */
export function useHomePlugins(): HomePlugins {
  const host = useOptionalExtensionHost();
  const navigation = useHomeNavigation();
  const panels = createMemo(() =>
    host
      ? host.registries
          .rows('panel')
          .filter(standsAlone)
          .map((row) => ({ row, plugin: describe(host, row) }))
      : []
  );
  return {
    list: () => panels().map(({ plugin }) => plugin),
    openCatalog: () => navigation.openSection('extensions'),
    render: (id) => (
      <Show when={host}>
        {(running) => (
          <Show when={panels().find(({ plugin }) => plugin.id === id)}>
            {(panel) => (
              <WidgetCard
                id={id}
                title={panel().plugin.title}
                hint={t('home.pluginHint', { name: panel().plugin.source })}
                icon={panel().plugin.icon}
                plane="work"
                color="cyan"
                actions={[
                  {
                    label: t('home.open'),
                    onClick: () =>
                      openExtensionPanel(
                        panel().row.packageId,
                        panel().row.contribution.id
                      ),
                  },
                ]}
              >
                <div class="h-96 min-w-0 overflow-auto rounded-xl bg-panel">
                  <RenderedContribution<ComponentProps>
                    host={running()}
                    contributionKey={panel().row.key}
                    props={{}}
                  />
                </div>
              </WidgetCard>
            )}
          </Show>
        )}
      </Show>
    ),
  };
}
