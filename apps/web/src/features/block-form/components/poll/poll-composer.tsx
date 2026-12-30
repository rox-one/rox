import { t } from '@app/lib/i18n';
import Plus from '@icon/system/regular/plus.svg';
import X from '@icon/system/regular/x.svg';
import { Button, Checkbox, Input, TextField } from '@ui';
import { createSignal, createUniqueId, Index, Show } from 'solid-js';

import { duplicatePollOptions } from '../../core/poll-options';

export type PollComposerDraft = {
  question: string;
  options: string[];
  multi: boolean;
  shareResponses: boolean;
  anonymous: boolean;
};

/**
 * The `/poll` composer: a question, two options to start with and Add
 * option, Multiple answers, Share responses with team, and Anonymous.
 */
export function PollComposer(props: {
  pending: boolean;
  error: string | undefined;
  onPost: (draft: PollComposerDraft) => void;
  onCancel: () => void;
}) {
  const [question, setQuestion] = createSignal('');
  const [options, setOptions] = createSignal(['', '']);
  const [multi, setMulti] = createSignal(false);
  const [shareResponses, setShareResponses] = createSignal(false);
  const [anonymous, setAnonymous] = createSignal(false);
  const optionInputs: HTMLInputElement[] = [];
  const focusOption = (index: number) =>
    queueMicrotask(() => optionInputs[index]?.focus());
  const duplicateErrorId = createUniqueId();
  const duplicates = () => duplicatePollOptions(options());
  const filled = () => options().filter((option) => option.trim()).length;
  const ready = () =>
    question().trim().length > 0 && filled() >= 2 && duplicates().size === 0;
  return (
    <form
      class="flex max-h-[75dvh] min-h-0 flex-col"
      aria-label={t('formEditor.newPoll')}
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready() || props.pending) return;
        props.onPost({
          question: question(),
          options: options(),
          multi: multi(),
          shareResponses: shareResponses(),
          anonymous: anonymous(),
        });
      }}
    >
      <fieldset
        disabled={props.pending}
        class="flex min-h-0 flex-col gap-5 overflow-y-auto px-5 pb-5"
      >
        <TextField value={question()} onChange={setQuestion}>
          <TextField.Label>{t('formEditor.question')}</TextField.Label>
          <TextField.Input
            placeholder={t('formEditor.pollQuestionPlaceholder')}
            maxlength={200}
            size="lg"
            class="h-11 bg-page text-sm"
          />
        </TextField>
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium text-ink">
            {t('formEditor.options')}
          </legend>
          <ul class="flex flex-col gap-2">
            <Index each={options()}>
              {(option, index) => (
                <li class="flex items-center gap-2">
                  <Input
                    ref={(element) => {
                      optionInputs[index] = element;
                    }}
                    aria-label={t('formEditor.optionNumber', {
                      number: index + 1,
                    })}
                    placeholder={t('formEditor.optionNumber', {
                      number: index + 1,
                    })}
                    value={option()}
                    aria-invalid={duplicates().has(index)}
                    aria-describedby={
                      duplicates().has(index) ? duplicateErrorId : undefined
                    }
                    maxlength={200}
                    size="lg"
                    class="h-11 flex-1 bg-page text-sm"
                    onInput={(event) => {
                      const value = event.currentTarget.value;
                      setOptions((current) =>
                        current.map((item, at) => (at === index ? value : item))
                      );
                    }}
                  />
                  <Show when={options().length > 2}>
                    <Button
                      aria-label={t('formEditor.removeOptionNumber', {
                        number: index + 1,
                      })}
                      tooltip={t('formEditor.removeOptionNumber', {
                        number: index + 1,
                      })}
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => {
                        setOptions((current) =>
                          current.filter((_, at) => at !== index)
                        );
                        focusOption(Math.min(index, options().length - 1));
                      }}
                    >
                      <X class="size-3.5 touch:size-6 shrink-0 pointer-events-none" />
                    </Button>
                  </Show>
                </li>
              )}
            </Index>
          </ul>
          <Show when={duplicates().size > 0}>
            <p
              id={duplicateErrorId}
              role="alert"
              class="text-xs text-failure-ink"
            >
              {t('formEditor.optionNamesDiffer')}
            </p>
          </Show>
          <Button
            type="button"
            variant="secondary"
            class="h-10 w-full justify-start border-dashed text-ink-muted"
            disabled={options().length >= 20}
            onClick={() => {
              setOptions((current) => [...current, '']);
              focusOption(options().length - 1);
            }}
          >
            <Plus class="size-4" />
            {t('formEditor.addOption')}
          </Button>
        </fieldset>
        <div class="flex flex-col gap-3 border-t border-edge-divider pt-4">
          <Checkbox checked={multi()} onChange={setMulti}>
            <Checkbox.Control />
            <Checkbox.Label class="text-sm">
              {t('formEditor.multipleAnswers')}
            </Checkbox.Label>
          </Checkbox>
          <div class="flex flex-col gap-1.5">
            <Checkbox checked={shareResponses()} onChange={setShareResponses}>
              <Checkbox.Control />
              <Checkbox.Label class="text-sm">
                {t('formEditor.shareWithTeam')}
              </Checkbox.Label>
            </Checkbox>
            <p class="pl-6 text-xs leading-5 text-ink-muted">
              {shareResponses()
                ? t('formEditor.votersSeeResponses')
                : t('formEditor.editorsSeeResponses')}
            </p>
          </div>
          <div class="flex flex-col gap-1.5">
            <Checkbox checked={anonymous()} onChange={setAnonymous}>
              <Checkbox.Control />
              <Checkbox.Label class="text-sm">
                {t('formEditor.anonymous')}
              </Checkbox.Label>
            </Checkbox>
            <p class="pl-6 text-xs leading-5 text-ink-muted">
              {anonymous()
                ? t('formEditor.anonymousPollHint')
                : t('formEditor.namedPollHint')}
            </p>
          </div>
        </div>
      </fieldset>
      <Show when={props.error}>
        <p role="alert" class="px-5 pb-3 text-sm text-failure-ink">
          {props.error}
        </p>
      </Show>
      <div class="flex shrink-0 justify-end gap-2 border-t border-edge-divider px-5 py-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={props.onCancel}
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!ready() || props.pending}
          aria-busy={props.pending}
        >
          {props.pending ? t('formEditor.posting') : t('formEditor.postPoll')}
        </Button>
      </div>
    </form>
  );
}
