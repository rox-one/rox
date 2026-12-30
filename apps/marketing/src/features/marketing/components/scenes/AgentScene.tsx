import { For, Show } from 'solid-js';
import { OPEN } from '../../core/availability';
import type { SiteIconName } from '../../core/site-links';
import { RoxAppIcon } from '../RoxAppIcon';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { OWN_IDS, OwnName, OwnRow } from './own-agents';

/** What the model reads, and the object it returns for it. */
const JOBS: readonly {
  icon: SiteIconName;
  title: string;
  about: string;
  doing: string;
  result: { icon: SiteIconName; title: string; note: string };
}[] = [
  {
    icon: 'mail',
    title: 'Почта',
    about: 'Показать, как агент Rox разбирает письма',
    doing: 'Читает 27 новых писем',
    result: {
      icon: 'task',
      title: 'Согласовать правки',
      note: 'сегодня, Марк',
    },
  },
  {
    icon: 'task',
    title: 'Задачи',
    about: 'Показать, как агент Rox сверяет обещания',
    doing: 'Сверяет задачи с обещаниями',
    result: { icon: 'crm', title: 'Север', note: '4 из 5 выполнено' },
  },
  {
    icon: 'call',
    title: 'Звонки',
    about: 'Показать, как агент Rox готовит созвон',
    doing: 'Готовит созвон в 15:00',
    result: { icon: 'doc', title: 'Повестка: запуск', note: '3 вопроса' },
  },
];
/** A question goes in, the model works, the result is there. */
const PHASES = 3;
/** The middle of every row, in hundredths of the drawing. */
const ROWS = [16, 50, 84];
const way = (row: number, from: number) =>
  `M${from} ${ROWS[row]}C${(from + 50) / 2} ${ROWS[row]} ${(from + 50) / 2} 50 50 50`;

/** The agent harness in the middle: the work of Rox on one side, own agents on the
    other. What it reads flows in, and an object of Rox comes out. */
export function AgentScene() {
  const scene = createScene({
    steps: JOBS.length * PHASES,
    rest: PHASES - 1,
    interval: 1500,
  });
  const active = () => Math.floor(scene.step() / PHASES);
  const job = () => JOBS[active()] ?? JOBS[0]!;
  const phase = () => scene.step() % PHASES;
  const isBusy = () => phase() < PHASES - 1;
  return (
    <div class="rs-panel rs-agent" ref={scene.ref}>
      <div class="rs-core" data-busy={isBusy()}>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <For each={JOBS}>
            {(_, row) => (
              <path d={way(row(), 10)} data-on={active() === row()} />
            )}
          </For>
          <For each={JOBS}>
            {(_, row) => <path d={way(row(), 90)} data-open={OPEN.roxd} />}
          </For>
        </svg>
        <fieldset class="rs-core-side">
          <legend class="rx-sr-only">Что читает агент Rox</legend>
          <For each={JOBS}>
            {(item, index) => (
              <button
                type="button"
                class="rs-core-chip"
                aria-pressed={active() === index()}
                onClick={() => scene.go(index() * PHASES + PHASES - 1)}
                ref={hint(item.about)}
              >
                <SiteIcon name={item.icon} size={14} />
                {item.title}
              </button>
            )}
          </For>
        </fieldset>
        <div
          class="rs-core-mark"
          ref={hint(() => ({
            who: 'agent',
            title: 'Агент Rox',
            note: isBusy()
              ? job().doing
              : 'Бесплатная модель + harness (−70%+ к затратам)',
            rows: [
              ['Видит', 'то, к чему у вас есть доступ'],
              ['Отвечает', 'готовым документом, задачей или записью'],
            ],
          }))}
        >
          <RoxAppIcon still size={76} />
          <p>
            <b>Агент Rox</b>
            <small>бесплатная модель · −70%+</small>
          </p>
        </div>
        <div class="rs-core-side">
          <For each={OWN_IDS.slice(0, ROWS.length)}>
            {(id) => <OwnName id={id} class="rs-core-chip" />}
          </For>
        </div>
      </div>
      <div class="rs-core-result">
        <Show
          when={!isBusy() && job()}
          keyed
          fallback={<small>{job().doing}</small>}
        >
          {(current) => (
            <span
              class="rs-object"
              ref={hint({
                icon: current.result.icon,
                title: current.result.title,
                note: `Результат: ${current.result.note}`,
                rows: [
                  ['Подготовил', 'Агент Rox'],
                  ['Изменено', 'сегодня в 10:43'],
                ],
              })}
            >
              <SiteIcon name={current.result.icon} size={14} />
              <b>{current.result.title}</b>
              <small>{current.result.note}</small>
            </span>
          )}
        </Show>
      </div>
      <OwnRow />
    </div>
  );
}
