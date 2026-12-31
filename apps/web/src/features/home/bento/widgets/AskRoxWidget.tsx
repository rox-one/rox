import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Dynamic } from 'solid-js/web';
import { useHomeWidgetParts } from '../../context/home-widget-parts';
import { HomeWidgetFrame } from '../HomeWidgetFrame';

/** The composer that starts a chat with Rox. The draft belongs to its owner. */
export function AskRoxWidget(props: {
  draft: string;
  onDraftChange: (draft: string) => void;
  onSubmit: (prompt: string) => void;
}) {
  const widgets = useHomeWidgetParts();
  const submit = (event: Event) => {
    event.preventDefault();
    const prompt = props.draft.trim();
    if (prompt) props.onSubmit(prompt);
  };

  return (
    <HomeWidgetFrame id="ask-rox">
      <form class="flex min-h-0 flex-1 flex-col gap-2" onSubmit={submit}>
        <textarea
          aria-label={t('home.askLabel')}
          placeholder={t('home.askPlaceholder')}
          value={props.draft}
          onInput={(event) => props.onDraftChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
              submit(event);
          }}
          class="min-h-24 flex-1 resize-none rounded-xl mercury:rounded-lg border border-edge-muted bg-input px-3 py-2 text-sm leading-normal text-ink placeholder:text-ink-placeholder outline-none focus-visible:border-edge-focus touch:text-base"
        />
        <div class="flex flex-wrap items-center justify-end gap-3">
          <Dynamic component={widgets().AskKeys} />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!props.draft.trim()}
          >
            {t('home.askSend')}
          </Button>
        </div>
      </form>
    </HomeWidgetFrame>
  );
}
