/**
 * @vitest-environment jsdom
 */

import { DEFAULT_LANGUAGE, setInterfaceLanguage } from '@app/lib/i18n';
import type {
  AskedQuestion,
  QuestionAnswer,
} from '@service-scheduled-action/generated/schemas';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { QuestionCard } from './question-card';

beforeAll(() => setInterfaceLanguage('en'));
afterEach(cleanup);
afterAll(() => setInterfaceLanguage(DEFAULT_LANGUAGE));

function renderCard(state: AskedQuestion['state'] = 'open', said?: string) {
  const answers: QuestionAnswer[] = [];
  const [saving, setSaving] = createSignal(false);
  render(() => (
    <QuestionCard
      question={{
        id: 'question',
        messageId: 'message',
        topic: 'rhythm_hours',
        text: 'When do you plan?',
        options: ['Monday', 'Friday'],
        state,
      }}
      saving={saving()}
      said={said}
      onAnswer={(answer) => answers.push(answer)}
      onOpenProfile={() => {}}
    />
  ));
  return { answers, setSaving };
}

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>('button', { name });

describe('QuestionCard', () => {
  it('answers with an option', () => {
    const { answers } = renderCard();
    fireEvent.click(button('Friday'));
    expect(answers).toEqual([{ answer: 'tell', text: 'Friday' }]);
  });

  it('answers in the own words of the owner', () => {
    const { answers } = renderCard();
    fireEvent.click(button('Answer in your own words'));
    const field = screen.getByRole('textbox', { name: 'When do you plan?' });
    fireEvent.input(field, { target: { value: ' On Sunday ' } });
    fireEvent.click(button('Save'));
    expect(answers).toEqual([{ answer: 'tell', text: 'On Sunday' }]);
  });

  it('closes the topic', () => {
    const { answers } = renderCard();
    fireEvent.click(button("Don't ask about this"));
    expect(answers).toEqual([{ answer: 'close' }]);
  });

  it('takes one answer at a time', () => {
    const { answers, setSaving } = renderCard();
    setSaving(true);
    fireEvent.click(button('Friday'));
    expect(answers).toEqual([]);
  });

  it('shows what was said only where it was said', () => {
    renderCard('answered', 'Friday');
    expect(screen.getByRole('status').textContent).toBe('You answered: Friday');
    cleanup();
    renderCard('answered');
    expect(screen.getByRole('status').textContent).toBe('You answered this.');
    expect(screen.queryByRole('button', { name: 'Friday' })).toBeNull();
  });
});
