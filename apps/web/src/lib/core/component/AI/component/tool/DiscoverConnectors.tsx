import { t } from '@app/lib/i18n';
import CaretRight from '@icon/system/regular/caret-right.svg';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import { createSignal, For, Show } from 'solid-js';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

export const discoverConnectorsHandler = createToolRenderer({
  name: 'DiscoverConnectors',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const result = () => ctx.response?.data.result;
    const entries = () => {
      const response = result();
      if (!response) return [];
      return response.operation === 'search'
        ? response.apps.map((app) => ({
            name: app.name,
            description: app.description,
          }))
        : response.tools;
    };
    const summary = () => {
      const response = result();
      if (!response) return '';
      return response.operation === 'search'
        ? response.more_results
          ? t('chatTools.appsFoundMore', { count: response.apps.length })
          : t('chatTools.appsFound', { count: response.apps.length })
        : `${response.app.name}: ${response.connected ? t('chatTools.appConnected') : t('chatTools.appNotConnected')} · ${t('chatTools.appTools', { count: response.tools.length, shown: `${response.tools.length}${response.tools_truncated ? '+' : ''}` })}`;
    };
    return (
      <BaseTool
        icon={MagnifyingGlass}
        renderContext={ctx.renderContext}
        type="call"
        response={
          <Show when={expanded()}>
            <ul class="space-y-2 text-xs">
              <For each={entries()}>
                {(entry) => (
                  <li>
                    <span class="font-medium">{entry.name}</span>
                    <p class="text-ink-muted">{entry.description}</p>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        }
      >
        <span class="flex-1">{t('chatTools.discoverConnectors')}</span>
        <Show when={ctx.response}>
          <span class="text-ink-muted text-xs">{summary()}</span>
          <button
            type="button"
            aria-label={t('chatTools.showConnectors')}
            aria-expanded={expanded()}
            onClick={() => setExpanded((value) => !value)}
          >
            <CaretRight
              class="size-4"
              classList={{ 'rotate-90': expanded() }}
            />
          </button>
        </Show>
      </BaseTool>
    );
  },
});
