import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@solidjs/testing-library';
import type { Component } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as motion from '../../primitives/motion';
import { CONTRACT_MAIL, createContract } from './contract';
import { DocumentScene } from './DocumentScene';
import { MailScene } from './MailScene';
import { Avatar } from './parts';
import { DraftStory, GuestStory } from './stories/talk';
import { FromMailStory, WordsStory } from './stories/work';
import { TaskScene } from './TaskScene';
import { Turn } from './turn';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function example(Scene: Component, contract = createContract()) {
  const { container } = render(() => (
    <Turn.Provider
      value={{
        contract,
        playing: () => false,
        reduced: () => false,
        register() {},
        take() {},
        done() {},
        pause() {},
      }}
    >
      <Scene />
    </Turn.Provider>
  ));
  return within(container);
}

const mail = CONTRACT_MAIL;
const done = { name: `Готово: ${mail.task.title}` };

it('shares T-41 across four examples, keeps the original mail and restores focus at each return', () => {
  const anime = vi.spyOn(motion, 'withAnime');
  const contract = createContract();
  const inbox = example(MailScene, contract);
  const doc = example(DocumentScene, contract);
  const story = example(FromMailStory, contract);
  const tasks = example(TaskScene, contract);
  const create = inbox.getByRole('button', {
    name: `В задачу: письмо «${mail.title}»`,
  });
  fireEvent.click(create);
  const panel = within(inbox.getByRole('region', { name: /Задача из письма/ }));
  expect(panel.getByRole('heading').textContent).toBe(mail.task.title);
  expect(panel.getByText(mail.body)).toBeTruthy();
  expect(panel.getByText(mail.task.due)).toBeTruthy();
  expect(panel.getByText(`${mail.from} · ${mail.at}`)).toBeTruthy();
  expect(anime).not.toHaveBeenCalled();
  fireEvent.click(panel.getByRole('checkbox', done));
  expect(panel.getByRole('status').textContent).toContain('отметили');
  fireEvent.keyDown(panel.getByRole('button', { name: 'К письмам' }), {
    key: 'Escape',
  });
  expect(document.activeElement).toBe(create);
  expect(story.getByText('Готово')).toBeTruthy();
  const mention = doc.getByRole('button', {
    name: /Согласовать правки · Готово/,
  });
  fireEvent.click(mention);
  const open = doc.getByRole('button', { name: 'Открыть письмо' });
  fireEvent.click(open);
  expect(
    doc.getByRole('region', { name: `Письмо «${mail.title}»` }).textContent
  ).toContain(mail.body);
  fireEvent.click(doc.getByRole('button', { name: 'К задаче' }));
  expect(document.activeElement).toBe(open);
  fireEvent.click(doc.getByRole('button', { name: 'К документу' }));
  expect(document.activeElement).toBe(mention);
  const checkbox = tasks.getAllByRole('checkbox', done)[0]!;
  expect(checkbox.getAttribute('aria-checked')).toBe('true');
  fireEvent.click(checkbox);
  expect(mention.textContent).toContain('В работе');
  const original = tasks.getByRole('button', { name: mail.task.link });
  fireEvent.click(original);
  expect(tasks.getByText(mail.body)).toBeTruthy();
  fireEvent.click(tasks.getByRole('button', { name: 'К задаче' }));
  expect(document.activeElement).toBe(original);
  fireEvent.click(story.getByRole('button', { name: 'Открыть задачу' }));
  expect(story.getByRole('status').textContent).toContain('вернули задачу');
  expect(createContract().linked()).toBe(false);
  contract.reset();
  expect(story.queryByRole('region')).toBeNull();
  expect(story.getByRole('button', { name: 'В задачу' })).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});

it('cancels the one-time explanation immediately on close and keeps its labels without Anime', () => {
  const stop = vi.fn();
  vi.spyOn(motion, 'isCalm').mockReturnValue(false);
  const anime = vi.spyOn(motion, 'withAnime').mockReturnValue(stop);
  const story = example(FromMailStory);
  const button = story.getByRole('button', { name: 'В задачу' });
  fireEvent.click(button);
  const back = story.getByRole('button', { name: 'К примеру' });
  expect(document.activeElement).toBe(back);
  fireEvent.keyDown(back, { key: 'Escape' });
  expect(document.activeElement).toBe(button);
  expect(stop).toHaveBeenCalledOnce();
  fireEvent.click(button);
  expect(anime).toHaveBeenCalledOnce();
  expect(story.getByRole('heading').textContent).toBe(mail.task.title);
  expect(story.getByRole('button', { name: 'Открыть письмо' })).toBeTruthy();
});

it('does not invent a due date for an email without a deadline', () => {
  const inbox = example(MailScene);
  const action = inbox.getAllByRole('button', { name: /^В задачу:/ })[1]!;
  fireEvent.click(action);
  const panel = within(inbox.getByRole('region', { name: /Задача из письма/ }));
  expect(panel.queryByText('Срок')).toBeNull();
});

it('gives each story a reversible native button and keeps all actions local', () => {
  for (const [Story, start, end, feedback] of [
    [
      DraftStory,
      'Одобрить',
      'Вернуть в черновики',
      /Одобрено · письмо не отправлено/,
    ],
    [GuestStory, 'Войти', 'Выйти', /Ирина в демо-звонке/],
    [WordsStory, 'Включить', 'Выключить', /Демо включено/],
  ] as const) {
    const story = example(Story);
    const button = story.getByRole('button', { name: start });
    fireEvent.click(button);
    expect(story.getByText(feedback)).toBeTruthy();
    fireEvent.click(story.getByRole('button', { name: end }));
    expect(story.getByRole('button', { name: start })).toBe(button);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('opens a chat or call preview from a person without sending anything', async () => {
  const { container } = render(() => (
    <div class="rs-panel">
      <Avatar person="mark" />
    </div>
  ));
  await Promise.resolve();
  const avatar = container.querySelector<HTMLElement>('.rs-avatar')!;
  avatar.focus();
  fireEvent.keyDown(avatar, { key: 'Enter' });
  const chat = screen.getByRole('button', { name: 'Написать' });
  expect(document.activeElement).toBe(chat);
  fireEvent.click(chat);
  expect(screen.getByText('Демо чата')).toBeTruthy();
  const call = screen.getByRole('button', { name: 'Позвонить' });
  fireEvent.click(call);
  expect(screen.queryByText('Демо чата')).toBeNull();
  expect(screen.getByText('Демо звонка')).toBeTruthy();
  fireEvent.keyDown(call, { key: 'Escape' });
  expect(document.activeElement).toBe(avatar);
  expect(fetch).not.toHaveBeenCalled();
});

it('mounts mail details on first use and keeps assignment and row identity across filters', () => {
  const inbox = example(MailScene);
  const older = { name: 'В задачу: письмо «Договор на площадку»' };
  const team = { name: 'Командный' };
  const work = { name: 'Рабочий' };
  const picker = { name: 'Кто ответит на письмо «Заявка на показ»' };
  expect(inbox.queryByRole('button', older)).toBeNull();
  expect(inbox.queryByRole('group', picker)).toBeNull();

  fireEvent.click(inbox.getByRole('button', work));
  const row = inbox.getByRole('button', older);
  fireEvent.click(inbox.getByRole('button', team));
  const assign = inbox.getByRole('button', {
    name: 'Назначить: письмо «Заявка на показ»',
  });
  expect(inbox.queryByRole('group', picker)).toBeNull();
  fireEvent.click(assign);
  const choices = inbox.getByRole('group', picker);
  const mark = within(choices).getByRole('button', { name: 'Марк' });
  mark.focus();
  fireEvent.click(mark);
  expect(document.activeElement).toBe(assign);
  expect(assign.getAttribute('aria-expanded')).toBe('false');
  expect(choices.isConnected).toBe(true);

  fireEvent.click(inbox.getByRole('button', work));
  expect(inbox.getByRole('button', older)).toBe(row);
  fireEvent.click(inbox.getByRole('button', team));
  expect(
    inbox.getByRole('button', {
      name: 'Отвечает Марк: письмо «Заявка на показ»',
    })
  ).toBe(assign);
  fireEvent.click(assign);
  expect(inbox.getByRole('group', picker)).toBe(choices);
  expect(mark.getAttribute('aria-pressed')).toBe('true');
});
