import { t } from '@app/lib/i18n';
import Robot from '@icon/system/regular/robot.svg';
import type { ToolName } from '@service-cognition/generated/tools/tool';
import { createSignal, For, Show, Suspense } from 'solid-js';
import {
  MagicChip,
  MagicChipSkeleton,
} from '../../../LexicalMarkdown/component/decorator/MagicChip';
import { BaseTool } from './BaseTool';
import { Tool } from './Tool';
import { createToolRenderer, useToolError } from './ToolRenderer';
import { accessLabel, linkScopeLabel } from './tool-labels';

type SharingTool = Extract<
  ToolName,
  'ReadAgentSessionSharing' | 'UpdateAgentSessionSharing'
>;
function sharingHandler<T extends SharingTool>(name: T, label: () => string) {
  return createToolRenderer({
    name,
    render: (ctx) => {
      const [expanded, setExpanded] = createSignal(false);
      const error = () => useToolError();
      return (
        <BaseTool
          icon={Robot}
          renderContext={ctx.renderContext}
          type="call"
          response={
            <Show when={expanded() && ctx.response?.data}>
              {(settings) => (
                <div class="space-y-2 p-3 text-xs">
                  <p>
                    {settings().linkScope === 'off'
                      ? t('chatTools.linkAccessOff')
                      : t('chatTools.linkAccessLine', {
                          who: linkScopeLabel(settings().linkScope),
                          access: accessLabel(settings().linkAccess ?? 'view'),
                        })}
                  </p>
                  <p>
                    {t('chatTools.teamAccessLine', {
                      access: accessLabel(settings().teamAccess),
                    })}
                  </p>
                  <For
                    each={settings().channels}
                    fallback={<p>{t('chatTools.noChannelGrants')}</p>}
                  >
                    {(grant) => (
                      <p class="break-words">
                        {t('chatTools.channelGrant', {
                          id: grant.channelId,
                          access: accessLabel(grant.access),
                        })}
                      </p>
                    )}
                  </For>
                </div>
              )}
            </Show>
          }
        >
          <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
            <span>{label()}</span>
            <Tool.ResultToggle
              expanded={expanded()}
              onToggle={() => setExpanded((value) => !value)}
              showToggle={!!ctx.response}
              status={
                error()
                  ? t('chatTools.notConfirmed')
                  : ctx.response
                    ? t('chatTools.complete')
                    : undefined
              }
            />
          </div>
        </BaseTool>
      );
    },
  });
}
export const createAgentSessionHandler = createToolRenderer({
  name: 'CreateAgentSession',
  render: (ctx) => {
    const error = () => useToolError();
    return (
      <Show
        when={ctx.response?.data}
        fallback={
          <p role="status" class="py-2 text-sm text-ink-muted">
            {error()
              ? t('chatTools.sessionNotConfirmed')
              : t('chatTools.startingSession')}
          </p>
        }
      >
        {(result) => (
          <Suspense fallback={<MagicChipSkeleton />}>
            <MagicChip
              agentSessionId={result().agent_session_id}
              promptedMessage={{ turn: 0, author: 'user' }}
              status="booting"
            />
          </Suspense>
        )}
      </Show>
    );
  },
});
export const manageAgentSessionHandler = createToolRenderer({
  name: 'ManageAgentSession',
  render: (ctx) => {
    const error = () => useToolError();
    const label = () => {
      switch (ctx.tool.data.action.type) {
        case 'rename':
          return t('chatTools.renameSession');
        case 'archive':
          return ctx.tool.data.action.archived
            ? t('chatTools.archiveSession')
            : t('chatTools.unarchiveSession');
        case 'delete':
          return t('chatTools.deleteSession');
        case 'prompt':
          return t('chatTools.promptAgent');
        case 'stop':
          return t('chatTools.stopAgent');
      }
    };
    const status = () => {
      if (error()) return t('chatTools.notConfirmed');
      const result = ctx.response?.data;
      if (!result) return undefined;
      if (result.status === 'queued') return t('chatTools.queued');
      if (result.status === 'sent') return t('chatTools.sent');
      return result.message;
    };
    return (
      <BaseTool icon={Robot} renderContext={ctx.renderContext} type="call">
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span>{label()}</span>
          <span class="text-ink-muted">{status()}</span>
        </div>
      </BaseTool>
    );
  },
});
export const readAgentSessionSharingHandler = sharingHandler(
  'ReadAgentSessionSharing',
  () => t('chatTools.readSessionSharing')
);
export const updateAgentSessionSharingHandler = sharingHandler(
  'UpdateAgentSessionSharing',
  () => t('chatTools.updateSessionSharing')
);
