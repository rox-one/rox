import { t } from '@app/lib/i18n';
import { ItemPreview } from '@core/component/ItemPreview';
import { SentenceWithParts } from '@core/component/SentenceWithParts';
import { idToDisplayName } from '@core/user';
import Hash from '@icon/system/regular/hash.svg';
import PencilSimple from '@icon/system/regular/pencil-simple.svg';
import ShareNetwork from '@icon/system/regular/share-network.svg';
import Users from '@icon/system/regular/users.svg';
import { Skeleton } from '@ui/components/Skeleton';
import { createSignal, For, Show, Suspense } from 'solid-js';
import { BaseTool } from './BaseTool';
import { Tool } from './Tool';
import { createToolRenderer } from './ToolRenderer';
import { entityTypeLabel } from './tool-labels';

type Detail = {
  label: string;
  value?: string | null;
};

function DetailPanel(props: { details: Detail[]; summary?: string }) {
  const details = () => props.details.filter((detail) => detail.value != null);

  return (
    <div class="rounded-lg border border-edge-muted bg-ink/[0.02] p-3">
      <Show when={props.summary}>
        <p class="mb-2 text-xs text-ink-muted">{props.summary}</p>
      </Show>
      <dl class="flex flex-col gap-2">
        <For each={details()}>
          {(detail) => (
            <div class="grid grid-cols-[7rem_minmax(0,1fr)] gap-2 text-xs">
              <dt class="text-ink-extra-muted">{detail.label}</dt>
              <dd class="min-w-0 break-all text-ink">{detail.value}</dd>
            </div>
          )}
        </For>
      </dl>
    </div>
  );
}

function ChannelPreview(props: { channelId: string }) {
  return (
    <Suspense fallback={<Skeleton.Chip label={t('documentLoading.preview')} />}>
      <ItemPreview
        class="inline-flex align-middle ring-0"
        id={props.channelId}
        type="channel"
      />
    </Suspense>
  );
}

function displayParticipant(id: string) {
  return id.startsWith('macro|') ? idToDisplayName(id) : id;
}

const createChannelHandler = createToolRenderer({
  name: 'CreateChannel',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const response = () => ctx.response?.data;
    const participants = () => response()?.participants ?? [];

    return (
      <BaseTool
        icon={Hash}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && response() ? (
            <div class="flex flex-col gap-2">
              <DetailPanel
                summary={response()!.summary}
                details={[
                  {
                    label: t('chatTools.type'),
                    value:
                      response()!.channelType === 'team'
                        ? t('chatTools.channelTeam')
                        : t('chatTools.channelPrivate'),
                  },
                  {
                    label: t('chatTools.memberNames'),
                    value:
                      participants().length > 0
                        ? participants().map(displayParticipant).join(', ')
                        : t('chatTools.ownerOnly'),
                  },
                ]}
              />
            </div>
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span class="min-w-0 truncate">
            {ctx.response
              ? t('chatTools.createdChannel')
              : t('chatTools.createChannel')}{' '}
            <Show
              when={response()}
              fallback={<span class="text-ink">{ctx.tool.data.name}</span>}
            >
              {(created) => <ChannelPreview channelId={created().channelId} />}
            </Show>
          </span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={!!response()}
            status={
              ctx.response
                ? ctx.tool.data.channelType === 'team'
                  ? t('chatTools.channelTeam')
                  : t('chatTools.channelPrivate')
                : undefined
            }
          />
        </div>
      </BaseTool>
    );
  },
});

const renameChannelHandler = createToolRenderer({
  name: 'RenameChannel',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const response = () => ctx.response?.data;

    return (
      <BaseTool
        icon={PencilSimple}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && response() ? (
            <DetailPanel
              summary={response()!.summary}
              details={[
                {
                  label: t('chatTools.previousName'),
                  value: response()!.previousName,
                },
                { label: t('chatTools.name'), value: response()!.name },
              ]}
            />
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span class="min-w-0 truncate">
            <SentenceWithParts
              text={(slot) =>
                ctx.response
                  ? t('chatTools.renamed', {
                      item: slot('item'),
                      name: slot('name'),
                    })
                  : t('chatTools.rename', {
                      item: slot('item'),
                      name: slot('name'),
                    })
              }
              parts={{
                item: () => (
                  <ChannelPreview channelId={ctx.tool.data.channelId} />
                ),
                name: () => <span class="text-ink">{ctx.tool.data.name}</span>,
              }}
            />
          </span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={!!response()}
            status={ctx.response ? t('chatTools.channelRenamed') : undefined}
          />
        </div>
      </BaseTool>
    );
  },
});

const manageChannelParticipantsHandler = createToolRenderer({
  name: 'ManageChannelParticipants',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const response = () => ctx.response?.data;
    const adding = () => ctx.tool.data.action === 'add';
    const participants = () =>
      response()?.participants ?? ctx.tool.data.participants;

    return (
      <BaseTool
        icon={Users}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && response() ? (
            <DetailPanel
              summary={response()!.summary}
              details={[
                {
                  label: adding()
                    ? t('chatTools.membersAdded')
                    : t('chatTools.membersRemoved'),
                  value: participants().map(displayParticipant).join(', '),
                },
              ]}
            />
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span class="min-w-0 truncate">
            {adding()
              ? t('chatTools.addMembers')
              : t('chatTools.removeMembers')}{' '}
            <ChannelPreview channelId={ctx.tool.data.channelId} />
          </span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={!!response()}
            status={
              ctx.response
                ? adding()
                  ? t('chatTools.membersAdded')
                  : t('chatTools.membersRemoved')
                : undefined
            }
          />
        </div>
      </BaseTool>
    );
  },
});

const shareWithChannelHandler = createToolRenderer({
  name: 'ShareWithChannel',
  render: (ctx) => {
    const [expanded, setExpanded] = createSignal(false);
    const response = () => ctx.response?.data;

    return (
      <BaseTool
        icon={ShareNetwork}
        renderContext={ctx.renderContext}
        type="call"
        response={
          expanded() && response() ? (
            <DetailPanel
              summary={response()!.summary}
              details={[
                {
                  label: t('chatTools.type'),
                  value: entityTypeLabel(response()!.entityType),
                },
                { label: t('chatTools.item'), value: response()!.entityId },
              ]}
            />
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
          <span class="min-w-0 truncate">
            {ctx.response
              ? t('chatTools.sharedWith')
              : t('chatTools.shareWith')}{' '}
            <ChannelPreview channelId={ctx.tool.data.channelId} />
          </span>
          <Tool.ResultToggle
            expanded={expanded()}
            onToggle={() => setExpanded((value) => !value)}
            showToggle={!!response()}
            status={ctx.response ? t('chatTools.shared') : undefined}
          />
        </div>
      </BaseTool>
    );
  },
});

export {
  createChannelHandler,
  manageChannelParticipantsHandler,
  renameChannelHandler,
  shareWithChannelHandler,
};
