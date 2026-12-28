import { pages } from 'virtual:macro-docs';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SDK_AGENT_PROMPT } from '../core/sdk-agent-prompt';
import {
  createPromptCopy,
  PromptNotice,
  SetupWithAgentButton,
} from './SetupWithAgent';

const writeText = vi.fn();
beforeEach(() => vi.stubGlobal('navigator', { clipboard: { writeText } }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  render(() => {
    const { outcome, copy } = createPromptCopy();
    return (
      <>
        <SetupWithAgentButton onPress={copy} />
        <PromptNotice outcome={outcome()} />
      </>
    );
  });
  const button = screen.getByRole('button', { name: /Настроить с помощью/ });
  fireEvent.click(button);
  return screen.getByRole('status');
}

it('copies the prompt, says so and takes the notice away', async () => {
  vi.useFakeTimers();
  writeText.mockResolvedValue(undefined);
  const notice = setup();
  await vi.advanceTimersByTimeAsync(0);
  expect(writeText).toHaveBeenCalledWith(SDK_AGENT_PROMPT);
  expect(notice.textContent).toBe(
    'Промпт успешно скопирован в буфер обмена, можете отправить его вашему агенту для автоматической настройки'
  );
  await vi.advanceTimersByTimeAsync(7000);
  expect(notice.textContent).toBe('');
});

it('never claims success when the browser refuses', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  writeText.mockRejectedValue(new Error('denied'));
  const notice = setup();
  await vi.advanceTimersByTimeAsync(0);
  expect(notice.textContent).toMatch(/^Не удалось скопировать промпт/);
});

it('links only to guides that exist and names no real key', () => {
  const links = SDK_AGENT_PROMPT.match(/https:\/\/rox\.one\/docs\/[\w/-]+/g);
  expect(links?.length).toBeGreaterThan(0);
  const guides = pages.map(({ href }) => `https://rox.one${href}`);
  expect(links?.filter((link) => !guides.includes(link))).toEqual([]);
  expect(SDK_AGENT_PROMPT).not.toMatch(/m(?:ak|bot)_\w/);
});
