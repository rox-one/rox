import { t } from '@app/lib/i18n';
import Trash from '@icon/system/regular/trash.svg';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

const handler = createToolRenderer({
  name: 'DeleteTag',
  render: (ctx) => (
    <BaseTool icon={Trash} renderContext={ctx.renderContext} type="call">
      {ctx.response ? t('chatTools.deletedTag') : t('chatTools.deleteTag')}
    </BaseTool>
  ),
});

export const deleteTagHandler = handler;
