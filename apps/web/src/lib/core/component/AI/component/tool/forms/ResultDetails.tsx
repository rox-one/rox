import { t } from '@app/lib/i18n';
import { For, Show } from 'solid-js';
import type { FormMutation, SavedForm } from './types';

export function SavedFormDetails(props: { saved: SavedForm }) {
  return (
    <div class="space-y-2 text-sm">
      <p class="font-medium">{props.saved.form.name}</p>
      <p class="text-ink-muted">
        {props.saved.acceptingResponses
          ? t('chatTools.acceptingResponses')
          : t('chatTools.notAcceptingResponses')}{' '}
        ·{' '}
        {props.saved.form.audience === 'public'
          ? t('chatTools.linkPublic')
          : t('chatTools.peopleWithAccess')}
      </p>
      <Show when={!props.saved.projected}>
        <p class="text-ink-muted">{t('chatTools.draftNotProjected')}</p>
      </Show>
      <div class="flex flex-wrap gap-3">
        <a class="text-accent hover:underline" href={props.saved.editorUrl}>
          {t('chatTools.openBuilder')}
        </a>
        <a class="text-accent hover:underline" href={props.saved.respondentUrl}>
          {t('chatTools.respondentLink')}
        </a>
      </div>
      <For each={props.saved.layout.sections}>
        {(section) => (
          <div class="border-t border-edge-muted pt-2">
            <p>
              {section.title ||
                (section.kind === 'questions'
                  ? t('chatTools.formQuestions')
                  : section.kind === 'gate'
                    ? t('chatTools.formGate')
                    : t('chatTools.formBooking'))}
            </p>
            <Show when={section.kind === 'questions' && section}>
              {(questions) => (
                <ul class="mt-1 list-inside list-disc text-ink-muted">
                  <For each={questions().questions}>
                    {(question) => (
                      <li>
                        {props.saved.columns.find(
                          (column) => column.id === question.column
                        )?.name ?? t('chatTools.unavailableQuestion')}
                        {question.required
                          ? ` (${t('chatTools.required')})`
                          : ''}
                        <Show when={question.helpText}>
                          {' '}
                          — {question.helpText}
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
              )}
            </Show>
            <Show when={section.kind === 'gate' && section}>
              {(gate) => (
                <p class="text-ink-muted">
                  {t('chatTools.gateMessage', { message: gate().message })}
                </p>
              )}
            </Show>
            <Show when={section.kind === 'booking'}>
              <p class="text-ink-muted">{t('chatTools.bookingRevealed')}</p>
            </Show>
          </div>
        )}
      </For>
    </div>
  );
}
export function MutationDetails(props: { result: FormMutation }) {
  return (
    <div class="space-y-3">
      <Show when={props.result.saved}>
        {(saved) => <SavedFormDetails saved={saved()} />}
      </Show>
      <For each={props.result.diagnostics}>
        {(diagnostic) => (
          <p role="status" class="text-sm text-ink-muted">
            {diagnostic.message}
          </p>
        )}
      </For>
      <Show when={props.result.state === 'partiallyApplied'}>
        <p class="text-sm text-ink-muted">{t('chatTools.partlySavedHint')}</p>
      </Show>
    </div>
  );
}
