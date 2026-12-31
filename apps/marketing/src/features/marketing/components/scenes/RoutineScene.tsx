import Branch from '@icon/system/regular/git-branch.svg';
import { createSignal, For, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Pills, Tick } from './parts';

type Step = { icon: SiteIconName; title: string; text: string };
type Way = 'yes' | 'no';
type Routine = {
  id: string;
  title: string;
  about: string;
  start: Step;
  work: Step;
  /** The question that splits the run in two. */
  ask: string;
  asks: string;
  ways: Record<Way, readonly [Step, Step]>;
  /** What the runs before this one did: when, and which way they went. */
  past: readonly (readonly [string, Way])[];
  took: string;
};

const ROUTINES: readonly Routine[] = [
  {
    id: 'mail',
    title: 'Письмо',
    about: 'Запуск, когда приходит письмо',
    start: { icon: 'mail', title: 'Пришло письмо', text: 'По событию' },
    work: { icon: 'agent', title: 'Понять, о чём оно', text: 'Агент' },
    ask: 'Это клиент?',
    asks: 'Агент отвечает «да» или «нет» по тексту письма',
    ways: {
      yes: [
        { icon: 'crm', title: 'Обновить сделку', text: 'Карточка в CRM' },
        { icon: 'task', title: 'Завести задачу', text: 'Олегу, на сегодня' },
      ],
      no: [
        { icon: 'mail', title: 'Отложить письмо', text: 'До вечера' },
        { icon: 'chat', title: 'Добавить в сводку', text: 'Канал «запуск»' },
      ],
    },
    past: [
      ['10:41', 'yes'],
      ['10:12', 'no'],
      ['9:58', 'yes'],
      ['9:40', 'no'],
      ['9:15', 'no'],
    ],
    took: '6 с',
  },
  {
    id: 'morning',
    title: 'Утро',
    about: 'Запуск по расписанию',
    start: { icon: 'routine', title: 'Будни, 9:00', text: 'По расписанию' },
    work: { icon: 'task', title: 'Собрать задачи', text: 'Со сроком сегодня' },
    ask: 'Сроки сорваны?',
    asks: 'Сравнивает сроки задач с сегодняшней датой',
    ways: {
      yes: [
        { icon: 'agent', title: 'Сдвинуть сроки', text: 'Агент' },
        { icon: 'chat', title: 'Спросить людей', text: 'В личном чате' },
      ],
      no: [
        { icon: 'doc', title: 'Собрать план дня', text: 'Документ' },
        { icon: 'chat', title: 'Прислать сводку', text: 'Канал «запуск»' },
      ],
    },
    past: [
      ['сегодня', 'no'],
      ['вчера', 'yes'],
      ['пн', 'no'],
      ['пт', 'no'],
      ['чт', 'yes'],
    ],
    took: '14 с',
  },
  {
    id: 'call',
    title: 'Звонок',
    about: 'Запуск, когда завершён звонок',
    start: { icon: 'call', title: 'Звонок завершён', text: 'По событию' },
    work: { icon: 'agent', title: 'Прочитать запись', text: 'Агент' },
    ask: 'Есть обещания?',
    asks: 'Агент ищет в записи обещания и сроки',
    ways: {
      yes: [
        { icon: 'task', title: 'Завести задачи', text: 'Олегу и Лене' },
        { icon: 'calendar', title: 'Назначить встречу', text: 'Через неделю' },
      ],
      no: [
        { icon: 'doc', title: 'Сохранить запись', text: 'Документ' },
        { icon: 'chat', title: 'Прислать итоги', text: 'Участникам звонка' },
      ],
    },
    past: [
      ['вчера', 'yes'],
      ['вчера', 'no'],
      ['пн', 'yes'],
      ['пт', 'yes'],
      ['чт', 'no'],
    ],
    took: '21 с',
  },
];
const WAYS: readonly { id: Way; title: string }[] = [
  { id: 'yes', title: 'Да' },
  { id: 'no', title: 'Нет' },
];
/** Trigger, work, question, two steps of one way, and a pause to look. */
const PHASES = 7;
const DONE = 5;

/** A scenario with a question in it: one run takes one of the two ways. */
export function RoutineScene() {
  const scene = createScene({
    steps: ROUTINES.length * PHASES,
    rest: DONE,
    interval: 900,
  });
  const [on, setOn] = createSignal(true);
  const [chosen, setChosen] = createSignal<Way>();
  const index = () => Math.floor(scene.step() / PHASES);
  const routine = () => ROUTINES[index()] ?? ROUTINES[0]!;
  const phase = () => (on() ? scene.step() % PHASES : -1);
  /** The three examples go different ways, unless the visitor asks. */
  const way = (): Way => chosen() ?? (index() === 1 ? 'no' : 'yes');
  const stateOf = (place: number) =>
    phase() > place ? 'done' : phase() === place ? 'now' : 'next';

  function Node(props: { step: Step; place: number; off?: boolean }) {
    const state = () => (props.off ? 'next' : stateOf(props.place));
    return (
      <div
        class="rs-step"
        data-state={state()}
        ref={hint(() => ({
          icon: props.step.icon,
          title: props.step.title,
          note: !on()
            ? 'Автоматизация остановлена'
            : props.off
              ? 'В этот раз пропущен'
              : {
                  done: 'Выполнено',
                  now: 'Выполняется сейчас',
                  next: 'Ждёт предыдущий шаг',
                }[state()],
          rows: [
            ['Что делает', props.step.text],
            ['Прошлый раз', 'без ошибок'],
          ],
        }))}
      >
        <span class="rs-routine-icon">
          <SiteIcon name={props.step.icon} size={15} />
        </span>
        <b>{props.step.title}</b>
        <small>{props.step.text}</small>
        <Tick on={state() === 'done'} />
      </div>
    );
  }

  return (
    <div class="rs-panel rs-routine" ref={scene.ref}>
      <div class="rs-head">
        <Pills
          label="Пример автоматизации"
          options={ROUTINES}
          value={routine().id}
          onPick={(id) => {
            setOn(true);
            setChosen(undefined);
            scene.go(
              ROUTINES.findIndex((item) => item.id === id) * PHASES + DONE
            );
          }}
        />
        <button
          type="button"
          class="rs-switch"
          role="switch"
          aria-checked={on()}
          aria-label="Автоматизация включена"
          onClick={() => setOn(!on())}
          ref={hint(() =>
            on()
              ? 'Автоматизация включена. Нажмите, чтобы остановить'
              : 'Автоматизация остановлена. Нажмите, чтобы включить'
          )}
        >
          <i />
        </button>
      </div>
      <Show when={routine()} keyed>
        {(current) => (
          <div class="rs-flow" data-off={!on()} data-way={way()}>
            <Node step={current.start} place={0} />
            <Node step={current.work} place={1} />
            <div class="rs-step rs-ask" data-state={stateOf(2)}>
              <span class="rs-routine-icon">
                <Branch width="15" height="15" aria-hidden="true" />
              </span>
              <b
                ref={hint({
                  title: `Если: ${current.ask}`,
                  note: current.asks,
                })}
              >
                {current.ask}
              </b>
              <fieldset class="rs-ways">
                <legend class="rx-sr-only">
                  Каким путём пойдёт автоматизация
                </legend>
                <For each={WAYS}>
                  {(item) => (
                    <button
                      type="button"
                      aria-pressed={way() === item.id}
                      onClick={() => {
                        setOn(true);
                        setChosen(item.id);
                        scene.go(index() * PHASES + DONE);
                      }}
                      ref={hint(
                        `Показать, что будет, если ответ «${item.title.toLowerCase()}»`
                      )}
                    >
                      {item.title}
                    </button>
                  )}
                </For>
              </fieldset>
            </div>
            <For each={WAYS}>
              {(item) => (
                <div
                  class="rs-way"
                  data-way={item.id}
                  data-taken={way() === item.id}
                  data-reached={way() === item.id && phase() > 2}
                >
                  <For each={current.ways[item.id]}>
                    {(step, place) => (
                      <Node
                        step={step}
                        place={3 + place()}
                        off={way() !== item.id}
                      />
                    )}
                  </For>
                </div>
              )}
            </For>
          </div>
        )}
      </Show>
      <div class="rs-runs">
        <small>Прошлые запуски</small>
        <For each={routine().past}>
          {([when, went]) => (
            <span
              data-way={went}
              ref={hint({
                title: `Запуск: ${when}`,
                note: `Без ошибок, ответ «${went === 'yes' ? 'да' : 'нет'}»`,
                rows: [['Занял', routine().took]],
              })}
            >
              {when}
            </span>
          )}
        </For>
        <small>в среднем {routine().took}</small>
      </div>
    </div>
  );
}
