import { t } from '@app/lib/i18n';
import { Button, TextField } from '@ui';
import { createSignal, onMount } from 'solid-js';

/** What the server keeps of one fact. */
const LONGEST_ANSWER = 280;

/** One sentence of the person's own. */
export function AnswerForm(props: {
  label: string;
  initial?: string;
  saving: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = createSignal(props.initial ?? '');
  const ready = () =>
    text().trim().length > 0 && text().trim() !== props.initial?.trim();
  let field: HTMLTextAreaElement | undefined;
  onMount(() => field?.focus());
  const save = () => {
    if (ready() && !props.saving) props.onSave(text().trim());
  };
  return (
    <form
      class="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <TextField value={text()} onChange={setText}>
        <TextField.TextArea
          ref={field}
          rows={2}
          maxLength={LONGEST_ANSWER}
          aria-label={props.label}
          placeholder={t('livingProfile.answerPlaceholder')}
        />
      </TextField>
      <div class="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          class="touch:h-11"
          disabled={!ready() || props.saving}
        >
          {t('livingProfile.save')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="touch:h-11"
          onClick={() => props.onCancel()}
        >
          {t('livingProfile.cancel')}
        </Button>
      </div>
    </form>
  );
}
