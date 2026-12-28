import { createSignal, For, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { Pills, Tick } from './parts';

const ROUTINES: readonly {
  id: string;
  title: string;
  steps: readonly { icon: SiteIconName; title: string; text: string }[];
}[] = [
  {
    id: 'morning',
    title: 'Каждое утро',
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
    steps: [
      { icon: 'mail', title: 'Пришло письмо', text: 'По событию' },
      { icon: 'agent', title: 'Понять, о чём оно', text: 'Агент' },
      { icon: 'task', title: 'Завести задачу', text: 'С письмом внутри' },
      { icon: 'crm', title: 'Обновить клиента', text: 'Карточка в CRM' },
    ],
  },
  {
    id: 'form',
    title: 'Ответ в форме',
    steps: [
      { icon: 'form', title: 'Заполнили форму', text: 'По событию' },
      { icon: 'database', title: 'Добавить запись', text: 'База «Заявки»' },
      { icon: 'agent', title: 'Подготовить ответ', text: 'Агент' },
      { icon: 'call', title: 'Предложить встречу', text: 'Ссылка для записи' },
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
