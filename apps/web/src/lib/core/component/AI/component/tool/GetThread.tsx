import { t } from '@app/lib/i18n';
import EnvelopeOpen from '@icon/system/regular/envelope-open.svg';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

const handler = createToolRenderer({
  name: 'GetThread',
  render: (ctx) => (
    <BaseTool icon={EnvelopeOpen} renderContext={ctx.renderContext} type="call">
      {t('chatTools.readThread')}
    </BaseTool>
  ),
});

export const getThreadHandler = handler;
