import { t } from '@app/lib/i18n';
import Plug from '@phosphor-icons/core/regular/plug.svg';
import type { ConnectorStatus } from '@service-cognition/generated/tools/types';
import { createSignal } from 'solid-js';
import { match } from 'ts-pattern';
import { BaseTool } from './BaseTool';
import { DetailPanel } from './Bots';
import { Tool } from './Tool';
import { createToolRenderer } from './ToolRenderer';

function statusLabel(status: ConnectorStatus): string {
  return match(status)
    .with('connected', () => t('chatTools.mcpConnected'))
    .with('disabled', () => t('chatTools.mcpDisabled'))
    .with('needsReauth', () => t('chatTools.mcpNeedsReconnecting'))
    .with('notConnected', () => t('chatTools.mcpNotSignedIn'))
    .exhaustive(() => t('chatTools.mcpUnknown'));
}

export const connectMcpServerHandler = createToolRenderer({
  name: 'ConnectMcpServer',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const response = () => ctx.response?.data;

    return (
      <BaseTool
        icon={Plug}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && response() ? (
            <DetailPanel
              summary={response()!.summary}
              details={[
                { label: 'URL', value: response()!.url },
                {
                  label: t('chatTools.status'),
                  value: statusLabel(response()!.status),
                },
                {
                  label: t('chatTools.enabled'),
                  value: response()!.enabled
                    ? t('chatTools.yes')
                    : t('chatTools.no'),
                },
              ]}
            />
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span>
            {ctx.response ? t('chatTools.mcpDone') : t('chatTools.mcpConnect')}
          </span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={!!response()}
            status={response()?.serverName}
          />
        </div>
      </BaseTool>
    );
  },
});
