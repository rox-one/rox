import { t } from '@app/lib/i18n';
import HeadCircuit from '@icon/system/regular/head-circuit.svg';
import UserGear from '@icon/system/regular/user-gear.svg';
import type { NamedTool } from '@service-cognition/generated/tools/tool';
import type { AgentSummary } from '@service-cognition/generated/tools/types';
import { createSignal, For, Show } from 'solid-js';
import { BaseTool } from './BaseTool';
import { type Detail, DetailPanel, ownerLabel } from './Bots';
import { Tool } from './Tool';
import { createToolRenderer } from './ToolRenderer';

const HARNESS_NAMES: Record<string, string> = {
  'in-memory': 'Rox',
  cursor: 'Cursor',
  get macrod() {
    return t('chatTools.ownHarness');
  },
};

function harnessLabel(agent: AgentSummary): string {
  const name = HARNESS_NAMES[agent.harness] ?? agent.harness;
  return agent.harnessId ? `${name} · ${agent.harnessId}` : name;
}

function channelsLabel(agent: AgentSummary): string {
  if (agent.channelScope === 'all') return t('chatTools.allChannels');
  const count = agent.channelIds.length;
  return t('chatTools.selectedChannels', { count: count });
}

function appsLabel(agent: AgentSummary): string {
  if (agent.mcpScope === 'owner_connections')
    return t('chatTools.sessionOwnerApps');
  if (agent.mcpServers.length === 0) return t('chatTools.noApps');
  return agent.mcpServers.map((server) => server.serverName).join(', ');
}

function permissionsLabel(agent: AgentSummary): string {
  return agent.autoAcceptPermissions
    ? t('chatTools.approveAutomatically')
    : t('chatTools.askFirst');
}

function agentDetails(agent: AgentSummary): Detail[] {
  return [
    { label: t('chatTools.agentId'), value: agent.bot.botId, secret: true },
    { label: t('chatTools.handle'), value: `@${agent.bot.handle}` },
    { label: t('chatTools.owner'), value: ownerLabel(agent.bot.owner) },
    { label: t('chatTools.runsOn'), value: harnessLabel(agent) },
    { label: t('chatTools.model'), value: agent.defaultModel },
    { label: t('chatTools.channels'), value: channelsLabel(agent) },
    { label: t('chatTools.connectedApps'), value: appsLabel(agent) },
    { label: t('chatTools.permissions'), value: permissionsLabel(agent) },
    {
      label: t('chatTools.mode'),
      value: agent.isCoding
        ? t('chatTools.codingAgent')
        : t('chatTools.chatAgent'),
    },
  ];
}

function AgentInstructions(props: { instructions: string }) {
  return (
    <div class="rounded-lg border border-edge-muted bg-ink/[0.02] p-3">
      <p class="mb-2 text-xs text-ink-extra-muted">
        {t('chatTools.instructions')}
      </p>
      <Show
        when={props.instructions.trim().length > 0}
        fallback={
          <p class="text-xs text-ink-muted italic">
            {t('chatTools.noInstructions')}
          </p>
        }
      >
        <pre class="max-h-60 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs text-ink">
          {props.instructions}
        </pre>
      </Show>
    </div>
  );
}

function AgentPanel(props: { agent: AgentSummary; summary?: string }) {
  return (
    <div class="flex flex-col gap-2">
      <DetailPanel
        details={agentDetails(props.agent)}
        summary={props.summary}
      />
      <AgentInstructions instructions={props.agent.instructions} />
    </div>
  );
}

type ListedAgent = NamedTool<
  'ListAgents',
  'response'
>['data']['agents'][number];

function AgentList(props: { agents: ListedAgent[] }) {
  return (
    <Tool.List>
      <div class="max-h-60 overflow-y-auto overscroll-contain">
        <For each={props.agents}>
          {(agent) => (
            <Tool.ListItem icon={<HeadCircuit class="size-4" />}>
              <div class="flex min-w-0 items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="truncate text-ink">{agent.bot.name}</div>
                  <div class="truncate text-xxs text-ink-extra-muted">
                    @{agent.bot.handle} · {harnessLabel(agent)} ·{' '}
                    {agent.defaultModel}
                  </div>
                </div>
                <span class="max-w-44 shrink-0 truncate text-ink-extra-muted">
                  {agent.isCoding
                    ? t('chatTools.modeCoding')
                    : t('chatTools.modeChat')}{' '}
                  · {channelsLabel(agent)}
                </span>
              </div>
            </Tool.ListItem>
          )}
        </For>
      </div>
    </Tool.List>
  );
}

const listAgentsHandler = createToolRenderer({
  name: 'ListAgents',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const agents = () => ctx.response?.data.agents ?? [];
    const status = () => {
      if (!ctx.response) return undefined;
      return t('chatTools.agents', { count: agents().length });
    };

    return (
      <BaseTool
        icon={HeadCircuit}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && agents().length > 0 ? (
            <AgentList agents={agents()} />
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span>{t('chatTools.listAgents')}</span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={agents().length > 0}
            status={status()}
          />
        </div>
      </BaseTool>
    );
  },
});

const configureAgentHandler = createToolRenderer({
  name: 'ConfigureAgent',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const response = () => ctx.response?.data;

    return (
      <BaseTool
        icon={UserGear}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && response() ? (
            <AgentPanel
              agent={response()!.agent}
              summary={response()!.summary}
            />
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span>
            {ctx.response
              ? t('chatTools.configuredAgent')
              : t('chatTools.configureAgent')}
          </span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={!!response()}
            status={
              ctx.response
                ? `@${ctx.response.data.agent.bot.handle}`
                : undefined
            }
          />
        </div>
      </BaseTool>
    );
  },
});

export { configureAgentHandler, listAgentsHandler };
