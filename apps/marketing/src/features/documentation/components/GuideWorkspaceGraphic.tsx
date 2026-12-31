import Chat from '@icon/system/regular/chats-circle.svg';
import Email from '@icon/system/regular/envelope.svg';
import File from '@icon/system/regular/file.svg';
import Home from '@icon/system/regular/house.svg';
import Task from '@icon/system/regular/list-checks.svg';
import Search from '@icon/system/regular/magnifying-glass.svg';
import Agent from '@icon/system/regular/sparkle.svg';
import { For, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { DocMention } from '../../marketing/components/documents/DocMention';

const WORDS = {
  en: {
    home: 'Home',
    search: 'Search',
    all: 'All',
    unread: 'Unread',
    anywhere: 'Search your workspace',
    query: 'rollout',
    tag: 'Launch',
    tags: 'Tags: Launch',
    types: 'All types',
    any: 'Any',
    people: 'People',
    today: 'Today',
    results: 'Results',
    plan: 'Rollout plan',
    demo: 'Thursday demo',
    person: 'Austin Baker',
    planText:
      'Confirm the launch date with Austin Baker, then send the plan to the team.',
    mailText: 'Hi Jacob, can you send the rollout plan before Thursday?',
    inbox: [
      ['Thursday demo', 'Austin Baker · Can you send the rollout plan?'],
      ['Launch', 'Julia mentioned you in a thread'],
      ['Update the pricing page', 'Assigned to you · In progress'],
      ['Rollout plan', 'You edited this document'],
      ['Prepare for Thursday', 'Your meeting brief is ready'],
    ],
    found: [
      ['Rollout plan', 'Document · Updated today'],
      ['Thursday demo', 'Email · Austin Baker'],
      ['Confirm launch date', 'Task · Julia'],
      ['Launch', 'Channel · 5 members'],
    ],
  },
  ru: {
    home: 'Главная',
    search: 'Поиск',
    all: 'Все',
    unread: 'Непрочитанные',
    anywhere: 'Поиск по всему Rox',
    query: 'запуск',
    tag: 'Запуск',
    tags: 'Тег: Запуск',
    types: 'Все типы',
    any: 'Любые',
    people: 'Люди',
    today: 'Сегодня',
    results: 'Результаты',
    plan: 'План запуска',
    demo: 'Показ в четверг',
    person: 'Олег Титов',
    planText: 'Согласуйте дату запуска с Олегом и отправьте план команде.',
    mailText: 'Привет! Пришлёте план запуска до четверга?',
    inbox: [
      ['Показ в четверг', 'Олег Титов · Пришлёте план запуска?'],
      ['Запуск', 'Лена упомянула вас в ветке'],
      ['Обновить страницу цен', 'Поручено вам · В работе'],
      ['План запуска', 'Вы правили этот документ'],
      ['Подготовка к четвергу', 'Справка к встрече готова'],
    ],
    found: [
      ['План запуска', 'Документ · Изменён сегодня'],
      ['Показ в четверг', 'Письмо · Олег Титов'],
      ['Согласовать дату запуска', 'Задача · Лена'],
      ['Запуск', 'Канал · 5 участников'],
    ],
  },
} as const;
const INBOX_ICONS = [Email, Chat, Task, File, Agent];
const INBOX_TIMES = ['9:41', '9:32', '9:18', '9:05', '8:52'];
const FOUND_ICONS = [File, Email, Task, Chat];

/** Fictional work, composed with the feature pages' icons and live mention pills. */
export default function GuideWorkspaceGraphic(props: {
  kind: 'inbox' | 'search' | 'tags';
  label: string;
  lang: 'en' | 'ru';
}) {
  const words = () => WORDS[props.lang];
  const isInbox = () => props.kind === 'inbox';
  const isTags = () => props.kind === 'tags';
  const rows = () =>
    (isInbox() ? words().inbox : words().found).map(
      ([title, detail], index) => ({
        icon: (isInbox() ? INBOX_ICONS : FOUND_ICONS)[index],
        title,
        detail,
        time: isInbox() ? INBOX_TIMES[index] : '',
      })
    );
  return (
    <div class="guide-workspace" role="img" aria-label={props.label}>
      <div class="guide-workspace-back">
        <div class="guide-workspace-heading">
          <Show when={isInbox()} fallback={<Search />}>
            <Home />
          </Show>
          <span>{isInbox() ? words().home : words().search}</span>
        </div>
        <Show
          when={!isInbox()}
          fallback={
            <div class="guide-workspace-tabs">
              <span>{words().all}</span>
              <span>{words().unread}</span>
            </div>
          }
        >
          <div class="guide-workspace-query">
            <Search />
            {isTags() ? words().anywhere : words().query}
          </div>
          <div class="guide-workspace-tabs">
            <span>{isTags() ? words().tags : words().types}</span>
            <span>{isTags() ? words().any : words().people}</span>
          </div>
        </Show>
        <div class="guide-workspace-date">
          {isInbox() ? words().today : words().results}
        </div>
        <For each={rows()}>
          {(row, index) => (
            <div class="guide-workspace-row" data-selected={index() === 0}>
              <Dynamic component={row.icon} />
              <div>
                <b>{row.title}</b>
                <small>{row.detail}</small>
              </div>
              <Show when={isTags()} fallback={<time>{row.time}</time>}>
                <span class="guide-workspace-tag">{words().tag}</span>
              </Show>
            </div>
          )}
        </For>
      </div>
      <div class="guide-workspace-front">
        <Show
          when={isInbox()}
          fallback={
            <>
              <div class="guide-workspace-heading">
                <File />
                <span>{words().plan}</span>
              </div>
              <div class="guide-workspace-copy">{words().planText}</div>
              <div class="guide-workspace-reference">
                <DocMention item={{ kind: 'email', label: words().demo }} />
                <span class="guide-workspace-tag">{words().tag}</span>
              </div>
            </>
          }
        >
          <div class="guide-workspace-heading">
            <Email />
            <span>{words().demo}</span>
          </div>
          <div class="guide-workspace-copy">{words().mailText}</div>
          <div class="guide-workspace-reference">
            <DocMention item={{ kind: 'document', label: words().plan }} />
            <span>{words().person}</span>
          </div>
        </Show>
      </div>
    </div>
  );
}
