import { createEffect, For, on, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createKanban, type Lanes } from './createKanban';
import { createScene } from './createScene';
import { hint } from './hint';
import { Avatar, PEOPLE, type Person } from './parts';

const STAGES = ['Новые', 'Переговоры', 'Договор'] as const;
const DEALS: readonly {
  id: string;
  sum: number;
  who: Person;
  tone: string;
  /** The latest contact: what it was and when; a narrow card drops the day. */
  last: readonly [what: string, day: string];
  /** The latest contact and the next step, for the hint. */
  said: string;
  next: string;
  icon: 'mail' | 'call' | 'chat';
}[] = [
  {
    id: 'Север',
    sum: 240,
    who: 'mark',
    tone: 'blue',
    last: ['письмо', 'сегодня'],
    said: 'Письмо сегодня: «нужен расчёт на двадцать человек»',
    next: 'Отправить расчёт до 15 января',
    icon: 'mail',
  },
  {
    id: 'Маяк',
    sum: 120,
    who: 'lena',
    tone: 'orange',
    last: ['звонок', 'вчера'],
    said: 'Звонок вчера, 12 минут: обсудили сроки',
    next: 'Показать Rox команде в четверг',
    icon: 'call',
  },
  {
    id: 'Линия',
    sum: 380,
    who: 'anna',
    tone: 'violet',
    last: ['звонок', 'сегодня'],
    said: 'Звонок сегодня, 24 минуты: согласны на условия',
    next: 'Подготовить договор',
    icon: 'call',
  },
  {
    id: 'Берег',
    sum: 90,
    who: 'oleg',
    tone: 'green',
    last: ['чат', 'вчера'],
    said: 'Сообщение: «подписали, спасибо!»',
    next: 'Назначить встречу для запуска',
    icon: 'chat',
  },
];
/** The pipeline step by step; the scene starts and rests on the first one. */
const PLAY: readonly Lanes[] = [
  [['Север', 'Маяк'], ['Линия'], ['Берег']],
  [['Маяк'], ['Север', 'Линия'], ['Берег']],
  [['Маяк'], ['Север'], ['Линия', 'Берег']],
  [[], ['Север', 'Маяк'], ['Линия', 'Берег']],
];

/** Deals move along the pipeline; the visitor drags them. */
export function CrmScene() {
  const scene = createScene({ steps: 4, rest: 0, interval: 2300 });
  const board = createKanban({
    titles: STAGES,
    first: PLAY[0]!,
    height: 218,
    card: 64,
    step: 74,
    onTake: scene.take,
  });
  createEffect(
    on(scene.step, (step) => board.setLanes(PLAY[step] ?? PLAY[0]!), {
      defer: true,
    })
  );
  const sum = (stage: number) =>
    DEALS.filter((deal) => board.lane(deal.id) === stage).reduce(
      (total, deal) => total + deal.sum,
      0
    );
  return (
    <div class="rs-panel rs-crm" ref={scene.ref}>
      <div class="rs-crm-heads">
        <For each={STAGES}>
          {(title, stage) => (
            <p
              ref={hint(() => ({
                title: `Этап «${title}»`,
                note: `Сделок: ${DEALS.filter((deal) => board.lane(deal.id) === stage()).length}, на ${sum(stage())} тыс.`,
              }))}
            >
              {title}
              <small>{sum(stage())} тыс.</small>
            </p>
          )}
        </For>
      </div>
      <div class="rs-crm-board">
        <Show when={board.slot()}>
          {(slot) => <i class="rs-slot" style={slot()} />}
        </Show>
        <For each={DEALS}>
          {(deal) => (
            <button
              type="button"
              data-tone={deal.tone}
              class="rs-drag"
              data-held={board.held()?.id === deal.id}
              style={board.place(deal.id)}
              aria-label={`${deal.id}, этап «${STAGES[board.lane(deal.id)]}». Стрелки двигают сделку`}
              {...board.handlers(deal.id)}
              ref={hint(() => ({
                icon: 'crm',
                title: deal.id,
                note: `${deal.sum} тыс., этап «${STAGES[board.lane(deal.id)]}»`,
                rows: [
                  ['Ведёт', PEOPLE[deal.who].name],
                  ['Последнее', deal.said],
                  ['Дальше', deal.next],
                ],
              }))}
            >
              <span>
                <b>{deal.id}</b>
                <Avatar person={deal.who} doing="ведёт эту сделку" />
              </span>
              <small>
                <SiteIcon name={deal.icon} size={12} />
                {deal.last[0]} <i>{deal.last[1]}</i>
              </small>
            </button>
          )}
        </For>
      </div>
      <span class="rx-sr-only" role="status">
        {board.said()}
      </span>
    </div>
  );
}
