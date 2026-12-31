import Check from '@icon/system/regular/check.svg';
import Close from '@icon/system/regular/x.svg';
import {
  createEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
} from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import type { Tone } from '../../core/tones';
import { whenSeen } from '../../primitives/motion';
import { SiteIcon } from '../SiteIcon';

type Link = {
  icon: SiteIconName;
  tone: Tone;
  kind: string;
  title: string;
  /** What people do by hand while the objects do not know each other. */
  before: string;
  after: string;
};

export const LINKED_STORIES: readonly {
  title: string;
  links: readonly Link[];
}[] = [
  {
    title: 'Договор',
    links: [
      {
        icon: 'mail',
        tone: 'mail',
        kind: 'Письмо',
        title: 'Правки к договору',
        before: 'Переслать письмо коллеге и объяснить, что с ним делать',
        after: 'Задача создаётся прямо из письма, и само письмо лежит внутри',
      },
      {
        icon: 'task',
        tone: 'task',
        kind: 'Задача',
        title: 'Согласовать правки',
        before: 'Напоминать о сроке в чате и пересказывать переписку',
        after: 'Срок виден в календаре, а исполнитель сразу читает переписку',
      },
      {
        icon: 'call',
        tone: 'call',
        kind: 'Звонок',
        title: 'Разбор правок',
        before: 'Искать нужный файл, пока все ждут на звонке',
        after: 'Письмо, задача и договор открыты рядом со звонком',
      },
      {
        icon: 'doc',
        tone: 'doc',
        kind: 'Документ',
        title: 'Договор, версия 3',
        before: 'Вспоминать, кто попросил правку и почему',
        after: 'От правки один шаг до письма и звонка, где о ней договорились',
      },
      {
        icon: 'crm',
        tone: 'task',
        kind: 'Клиент',
        title: 'Компания «Север»',
        before: 'Собирать историю клиента по пяти программам',
        after: 'Письма, звонки, договор и сделка уже в карточке клиента',
      },
    ],
  },
  {
    title: 'Жалоба',
    links: [
      {
        icon: 'form',
        tone: 'call',
        kind: 'Форма',
        title: 'Не приходит счёт',
        before: 'Копировать ответы из формы в таблицу',
        after: 'Ответ сам становится записью в базе, с адресом клиента',
      },
      {
        icon: 'task',
        tone: 'task',
        kind: 'Задача',
        title: 'Починить отправку счёта',
        before: 'Заводить задачу и пересказывать жалобу своими словами',
        after: 'Задача создана из записи, слова клиента уже внутри',
      },
      {
        icon: 'agent',
        tone: 'doc',
        kind: 'Агент',
        title: 'Нашёл причину',
        before: 'Каждый раз объяснять ИИ, о чём речь',
        after: 'Агент видит форму, задачу и письма и сразу предлагает решение',
      },
      {
        icon: 'chat',
        tone: 'mail',
        kind: 'Канал',
        title: 'Поддержка',
        before: 'Спрашивать у всех, что там с ошибкой',
        after: 'Канал узнаёт, что задача готова, и открывает её из сообщения',
      },
      {
        icon: 'mail',
        tone: 'mail',
        kind: 'Письмо',
        title: 'Ответ клиенту',
        before: 'Вспоминать, кому обещали ответить',
        after: 'Черновик ждёт в той же переписке, осталось отправить',
      },
    ],
  },
  {
    title: 'Встреча',
    links: [
      {
        icon: 'calendar',
        tone: 'call',
        kind: 'Встреча',
        title: 'Планёрка в 11:00',
        before: 'Рассылать повестку и файлы отдельным письмом',
        after: 'Повестка и файлы приложены к самой встрече',
      },
      {
        icon: 'call',
        tone: 'call',
        kind: 'Звонок',
        title: 'Планёрка',
        before: 'Искать ссылку на звонок за минуту до начала',
        after: 'Звонок открывается из встречи, участники уже приглашены',
      },
      {
        icon: 'note',
        tone: 'doc',
        kind: 'Заметка',
        title: 'Итоги планёрки',
        before: 'Переписывать договорённости после звонка',
        after: 'Заметку ведут вместе во время звонка, и она остаётся у всех',
      },
      {
        icon: 'task',
        tone: 'task',
        kind: 'Задачи',
        title: 'Три дела на неделю',
        before: 'Разносить решения по исполнителям вручную',
        after: 'Строки заметки становятся задачами с исполнителями',
      },
      {
        icon: 'doc',
        tone: 'doc',
        kind: 'Документ',
        title: 'План на январь',
        before: 'Сводить отчёт из чужих статусов',
        after: 'План показывает живые статусы тех же самых задач',
      },
    ],
  },
];

/**
 * A chain of linked objects. Every step says what is done by hand without the
 * link and what happens with it. The steps follow one another by themselves
 * while the card is in view and nobody points at it.
 */
export function LinkedObjects() {
  let card!: HTMLDivElement;
  const [story, setStory] = createSignal(0);
  const [step, setStep] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const links = () => LINKED_STORIES[story()]!.links;
  const current = () => links()[step()]!;
  const open = (next: number) => {
    setStory(next % LINKED_STORIES.length);
    setStep(0);
  };
  const forward = () => {
    if (step() + 1 < links().length) setStep(step() + 1);
    else open(story() + 1);
  };
  // The two answers come in one after the other: by hand first, then in Rox.
  createEffect(
    on(
      current,
      () => {
        card
          .querySelectorAll('.rx-linked-change span')
          .forEach((line, order) => {
            line.animate?.(
              [
                { opacity: 0, transform: 'translateX(-8px)' },
                { opacity: 1, transform: 'none' },
              ],
              {
                duration: 420,
                delay: order * 140,
                easing: 'cubic-bezier(0.22, 0.7, 0.3, 1)',
                fill: 'backwards',
              }
            );
          });
      },
      { defer: true }
    )
  );
  onMount(() =>
    onCleanup(
      whenSeen(card, () => setPlaying(true), {
        leave: () => setPlaying(false),
      })
    )
  );
  return (
    <div ref={card} class="rx-linked" data-playing={playing()}>
      <fieldset class="rx-linked-stories">
        <legend class="rx-sr-only">Пример</legend>
        <For each={LINKED_STORIES}>
          {(item, index) => (
            <button
              type="button"
              aria-pressed={story() === index()}
              onClick={() => open(index())}
            >
              {item.title}
            </button>
          )}
        </For>
      </fieldset>
      <ol class="rx-linked-chain">
        <For each={links()}>
          {(link, index) => (
            <li
              data-tone={link.tone}
              data-state={
                index() === step() ? 'now' : index() < step() ? 'past' : 'next'
              }
              style={{ '--i': index() }}
            >
              <button
                type="button"
                class="rx-linked-item"
                aria-current={index() === step() ? 'step' : undefined}
                aria-label={`${link.kind}: ${link.title}`}
                onClick={() => setStep(index())}
              >
                <SiteIcon name={link.icon} size={18} />
                <span>
                  <small>{link.kind}</small>
                  {link.title}
                </span>
                {/* Its end moves the story on; under a pointer it waits. */}
                <i class="rx-linked-time" onAnimationEnd={forward} />
              </button>
            </li>
          )}
        </For>
      </ol>
      <p class="rx-linked-now" aria-hidden="true">
        <small>{current().kind}</small>
        {current().title}
      </p>
      <div class="rx-linked-change" data-tone={current().tone}>
        <p class="rx-linked-before">
          <small>Когда программы разные</small>
          <span>
            <Close width="16" height="16" aria-hidden="true" />
            {current().before}
          </span>
        </p>
        <p class="rx-linked-after">
          <small>В Rox</small>
          <span>
            <Check width="16" height="16" aria-hidden="true" />
            {current().after}
          </span>
        </p>
      </div>
    </div>
  );
}
