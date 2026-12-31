import { t } from '@app/lib/i18n';
import { EmphasizedText } from '@core/component/EmphasizedText';
import { useChannelName } from '@core/context/channels';
import PaperPlaneTilt from '@icon/system/regular/paper-plane-tilt.svg';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

export const sendChannelMessageHandler = createToolRenderer({
  name: 'SendChannelMessage',
  render: (ctx) => {
    const name = useChannelName(ctx.tool.data.channel_id);
    const channelName = () => name() ?? t('chatTools.channel');

    const sentence = (channel: string) => {
      if (ctx.tool.data.thread_id)
        return ctx.response
          ? t('chatTools.sentToThread', { channel })
          : t('chatTools.sendToThread', { channel });
      return ctx.response
        ? t('chatTools.sentToChannel', { channel })
        : t('chatTools.sendToChannel', { channel });
    };
    return (
      <BaseTool
        type={ctx.response ? 'response' : 'call'}
        icon={PaperPlaneTilt}
        renderContext={ctx.renderContext}
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden">
          <span class="min-w-0 truncate">
            <EmphasizedText text={(em) => sentence(em(channelName()))} />
          </span>
        </div>
      </BaseTool>
    );
  },
});
