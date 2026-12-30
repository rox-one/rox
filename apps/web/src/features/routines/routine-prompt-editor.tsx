import { t } from '@app/lib/i18n';
import { useMacroMentionLinkResolver } from '@components/app/split-layout/split-router/mention-links';
import { EditorConfigBuilder } from '@core/component/LexicalMarkdown/builder/MarkdownConfigBuilder';
import { MarkdownShell } from '@core/component/LexicalMarkdown/builder/MarkdownShell';
import { AgentContentProvider } from '@core/component/LexicalMarkdown/context/AgentContentContext';
import { useRoutinePromptMentionUsers } from './routine-prompt-mention-users';

export function RoutinePromptEditor(props: {
  initialValue: string;
  disabled?: boolean;
  onChange: (markdown: string) => void;
}) {
  const editor = new EditorConfigBuilder()
    .withAppLinkResolver(useMacroMentionLinkResolver())
    .namespace('routine-prompt')
    .withHistory()
    .withLinks()
    .withMentions({ users: useRoutinePromptMentionUsers() })
    .onChange(props.onChange);

  return (
    <div class="min-h-28 **:[[contenteditable]]:text-sm **:[[contenteditable]]:outline-none cursor-default">
      {/* The text does not record who wrote what, so all of it waits. */}
      <AgentContentProvider $writtenByAgent={() => true}>
        <MarkdownShell
          config={editor}
          initialValue={props.initialValue}
          disabled={props.disabled}
          placeholder={t('routinesUi.whatShouldThisRoutineDoTypeTo')}
          portalScope="local"
          class="min-h-28"
        />
      </AgentContentProvider>
    </div>
  );
}
