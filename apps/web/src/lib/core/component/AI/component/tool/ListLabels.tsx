import { t } from '@app/lib/i18n';
import TagSimple from '@icon/system/regular/tag-simple.svg';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

const handler = createToolRenderer({
  name: 'ListLabels',
  render: (ctx) => (
    <BaseTool icon={TagSimple} renderContext={ctx.renderContext} type="call">
      {t('chatTools.listLabels')}
    </BaseTool>
  ),
});

export const listLabelsHandler = handler;
