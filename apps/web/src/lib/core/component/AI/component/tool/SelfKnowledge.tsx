import { t } from '@app/lib/i18n';
import RoxGlyph from '@core/component/RoxGlyph';
import { BaseTool } from './BaseTool';
import { createToolRenderer } from './ToolRenderer';

/**
 * The model reflects on its own capabilities. Show the Rox mark and the
 * tool name without an expandable result.
 */
const handler = createToolRenderer({
  name: 'SelfKnowledge',
  render: (ctx) => (
    <BaseTool icon={RoxGlyph} renderContext={ctx.renderContext} type="call">
      {t('chatTools.selfKnowledge')}
    </BaseTool>
  ),
});

export const selfKnowledgeHandler = handler;
