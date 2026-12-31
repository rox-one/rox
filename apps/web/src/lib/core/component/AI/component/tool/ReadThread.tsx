import { t } from '@app/lib/i18n';
import { EmphasizedText } from '@core/component/EmphasizedText';
import Newspaper from '@icon/system/regular/newspaper.svg';
import type { NamedTool } from '@service-cognition/generated/tools/tool';
import { match } from 'ts-pattern';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

function contentLabel({
  contentType,
  ids,
}: NamedTool<'ReadThread', 'call'>['data']): string {
  const count = ids.length;
  return match(contentType)
    .with('channel', () => t('chatTools.channelCount', { count }))
    .with('channel-message', 'chat-message', () =>
      t('chatTools.messages', { count })
    )
    .with('chat-thread', () => t('chatTools.chatCount', { count }))
    .with('project', () => t('chatTools.folderCount', { count }))
    .exhaustive(() => t('chatTools.items', { count }));
}

const handler = createToolRenderer({
  name: 'ReadThread',
  render: (ctx) => (
    <BaseTool type="call" icon={Newspaper} renderContext={ctx.renderContext}>
      <EmphasizedText
        text={(em) =>
          t('chatTools.readContents', { what: em(contentLabel(ctx.tool.data)) })
        }
      />
    </BaseTool>
  ),
});

export const readThreadHandler = handler;
