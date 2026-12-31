import { t } from '@app/lib/i18n';
import TagSimple from '@icon/system/regular/tag-simple.svg';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

const handler = createToolRenderer({
  name: 'UpdateThreadLabels',
  render: (ctx) => (
    <BaseTool icon={TagSimple} renderContext={ctx.renderContext} type="call">
      {ctx.tool.data.add
        ? t('chatTools.addThreadLabel')
        : t('chatTools.removeThreadLabel')}
    </BaseTool>
  ),
});

export const updateThreadLabelsHandler = handler;
