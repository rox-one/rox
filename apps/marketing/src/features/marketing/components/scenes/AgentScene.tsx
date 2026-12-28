import { For, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { AgentAvatar, Fold, Pills, Tick } from './parts';

const JOBS: readonly {
  id: string;
  title: string;
  ask: string;
  steps: readonly string[];
  result: { icon: SiteIconName; title: string; note: string };
}[] = [
  {
    id: 'call',
    title: 'Подготовить созвон',
    ask: 'Подготовь меня к созвону по запуску в 15:00',
    steps: [
      'Нашёл 4 письма и 2 задачи по запуску',
      'Прочитал расшифровку прошлого звонка',
      'Собрал повестку в документ',
    ],
    result: { icon: 'doc', title: 'Повестка: запуск', note: '3 вопроса' },
  },
  {
    id: 'mail',
    title: 'Разобрать почту',
    ask: 'Что из писем за утро нельзя отложить?',
    steps: [
      'Просмотрел 27 новых писем',
      'Отложил рассылки и уведомления',
      'Завёл задачу по письму о договоре',
    ],
    result: {
      icon: 'task',
      title: 'Согласовать правки',
      note: 'сегодня, Марк',
    },
  },
  {
    id: 'deal',
    title: 'Проверить сделку',
    ask: 'Что мы обещали «Северу» и что уже сделали?',
    steps: [
      'Открыл карточку в CRM и переписку',
      'Сравнил обещания с задачами',
      'Отметил один открытый вопрос',
    ],
    result: { icon: 'crm', title: 'Север', note: '4 из 5 выполнено' },
  },
];
/** The question, three steps, the result, and a pause to read it. */
const PHASES = 6;

/** An agent takes a request, shows its steps and returns an object of Rox. */
export function AgentScene() {
  const scene = createScene({
    steps: JOBS.length * PHASES,
    rest: PHASES - 1,
    interval: 1100,
  });
  const job = () => JOBS[Math.floor(scene.step() / PHASES)] ?? JOBS[0]!;
  const phase = () => scene.step() % PHASES;
  return (
    <div class="rs-panel rs-agent" ref={scene.ref}>
      {/* Keyed, so every request plays its entrance again. */}
      <Show when={job()} keyed>
        {(current) => (
          <div class="rs-agent-talk">
            <p class="rs-bubble">{current.ask}</p>
            <div class="rs-agent-answer">
              <AgentAvatar />
              <div>
                <For each={current.steps}>
                  {(step, index) => (
                    <Fold open={phase() >= index()}>
                      <span class="rs-agent-step">
                        <Tick on={phase() > index()} />
                        {step}
                      </span>
                    </Fold>
                  )}
                </For>
                <Fold open={phase() >= 4}>
                  <span class="rs-object">
                    <SiteIcon name={current.result.icon} size={14} />
                    <b>{current.result.title}</b>
                    <small>{current.result.note}</small>
                  </span>
                </Fold>
              </div>
            </div>
          </div>
        )}
      </Show>
      <Pills
        label="Пример поручения агенту"
        options={JOBS}
        value={job().id}
        onPick={(id) =>
          scene.go(JOBS.findIndex((item) => item.id === id) * PHASES + 4)
        }
      />
    </div>
  );
}
