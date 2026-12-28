import { createSignal, For, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Pills, Tick } from './parts';

const ROUTINES: readonly {
  id: string;
  title: string;
  about: string;
  steps: readonly { icon: SiteIconName; title: string; text: string }[];
}[] = [
  {
    id: 'morning',
    title: 'Каждое утро',
    about: 'Запуск по расписанию',
    steps: [
      { icon: 'routine', title: 'Будни, 9:00', text: 'По расписанию' },
      { icon: 'mail', title: 'Прочитать почту', text: 'Новые письма' },
      { icon: 'agent', title: 'Выбрать главное', text: 'Агент' },
      { icon: 'chat', title: 'Прислать сводку', text: 'Канал «Запуск»' },
    ],
  },
  {
    id: 'mail',
    title: 'Новое письмо',
    about: 'Запуск, когда приходит письмо',
    steps: [
      { icon: 'mail', title: 'Пришло письмо', text: 'По событию' },
      { icon: 'agent', title: 'Понять, о чём оно', text: 'Агент' },
      { icon: 'task', title: 'Завести задачу', text: 'С письмом внутри' },
      { icon: 'crm', title: 'Обновить клиента', text: 'Карточка в CRM' },
    ],
  },
  {
    id: 'call',
    title: 'Конец звонка',
    about: 'Запуск, когда завершён звонок',
    steps: [
      { icon: 'call', title: 'Звонок завершён', text: 'По событию' },
      { icon: 'agent', title: 'Прочитать запись', text: 'Агент' },
      { icon: 'task', title: 'Завести задачи', text: 'С исполнителями' },
      { icon: 'chat', title: 'Прислать итоги', text: 'Канал «Запуск»' },
    ],
  },
];
/** Four steps light up one by one, then the finished run stays a while. */
const PHASES = 6;

/** A scenario runs from its trigger to its result. */
export function RoutineScene() {
  const scene = createScene({
    steps: ROUTINES.length * PHASES,
    rest: PHASES - 1,
    interval: 950,
  });
  const [on, setOn] = createSignal(true);
  const routine = () =>
    ROUTINES[Math.floor(scene.step() / PHASES)] ?? ROUTINES[0]!;
  const phase = () => (on() ? scene.step() % PHASES : -1);
  return (
    <div class="rs-panel rs-routine" ref={scene.ref}>
      <div class="rs-head">
        <Pills
          label="Пример сценария"
          options={ROUTINES}
          value={routine().id}
          onPick={(id) => {
            setOn(true);
            scene.go(ROUTINES.findIndex((item) => item.id === id) * PHASES + 4);
          }}
        />
        <button
          type="button"
          class="rs-switch"
          role="switch"
          aria-checked={on()}
          aria-label="Сценарий включён"
          onClick={() => setOn(!on())}
          ref={hint(() =>
            on()
              ? 'Сценарий включён. Нажмите, чтобы остановить'
              : 'Сценарий остановлен. Нажмите, чтобы включить'
          )}
        >
          <i />
        </button>
      </div>
      <Show when={routine()} keyed>
        {(current) => (
          <ol data-off={!on()}>
            <For each={current.steps}>
              {(step, index) => (
                <li
                  ref={hint(() => ({
                    icon: step.icon,
                    title: step.title,
                    note: !on()
                      ? 'Сценарий остановлен'
                      : phase() > index()
                        ? 'Выполнено'
                        : phase() === index()
                          ? 'Выполняется сейчас'
                          : 'Ждёт предыдущий шаг',
                    rows: [
                      [
                        index() ? 'Шаг' : 'Запуск',
                        index()
                          ? `${index() + 1} из ${current.steps.length}`
                          : step.text,
                      ],
                      ['Прошлый раз', 'вчера, без ошибок'],
                    ],
                  }))}
                  data-state={
                    phase() > index()
                      ? 'done'
                      : phase() === index()
                        ? 'now'
                        : 'next'
                  }
                >
                  <span class="rs-routine-icon">
                    <SiteIcon name={step.icon} size={15} />
                  </span>
                  <b>{step.title}</b>
                  <small>{step.text}</small>
                  <Tick on={phase() > index()} />
                </li>
              )}
            </For>
          </ol>
        )}
      </Show>
    </div>
  );
}
