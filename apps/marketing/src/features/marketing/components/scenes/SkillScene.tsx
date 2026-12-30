import { For, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Fold, Tick } from './parts';

const SKILLS = [
  {
    title: 'Проверка договора',
    ask: 'посмотри последнюю версию',
    rules: ['Сверил суммы и сроки', 'Нашёл пункт о штрафах', 'Написал вывод'],
  },
  {
    title: 'Отчёт за неделю',
    ask: 'собери по проекту «Запуск»',
    rules: [
      'Взял закрытые задачи',
      'Добавил решения звонков',
      'Уложил в 5 строк',
    ],
  },
  {
    title: 'Письмо клиенту',
    ask: 'ответь на вопрос о цене',
    rules: ['Нашёл прошлый ответ', 'Убрал сложные слова', 'Оставил черновик'],
  },
] as const;
/** The skill is picked, its three rules are followed, then a pause. */
const PHASES = 5;

/** One saved instruction, and the agent follows it point by point. */
export function SkillScene() {
  const scene = createScene({
    steps: SKILLS.length * PHASES,
    rest: PHASES - 1,
    interval: 1050,
  });
  const index = () => Math.floor(scene.step() / PHASES);
  const phase = () => scene.step() % PHASES;
  return (
    <div class="rs-panel rs-skill" ref={scene.ref}>
      <ul>
        <For each={SKILLS}>
          {(skill, place) => (
            <li>
              <button
                type="button"
                aria-pressed={index() === place()}
                onClick={() => scene.go(place() * PHASES + 4)}
                ref={hint({
                  icon: 'skill',
                  title: skill.title,
                  note: `Навык, правил: ${skill.rules.length}`,
                  rows: [
                    ['Автор', 'Анна'],
                    ['Вызов', `$${skill.title}`],
                  ],
                })}
              >
                <SiteIcon name="skill" size={14} />
                {skill.title}
              </button>
            </li>
          )}
        </For>
      </ul>
      <Show when={SKILLS[index()] ?? SKILLS[0]} keyed>
        {(skill) => (
          <div class="rs-agent-talk">
            <p
              class="rs-bubble"
              ref={hint({
                who: 'anna',
                title: 'Ваш запрос',
                note: `С навыком «${skill.title}», сегодня в 10:42`,
              })}
            >
              <span class="rs-tag" data-tone="blue">
                {'$'}
                {skill.title}
              </span>{' '}
              {skill.ask}
            </p>
            <div class="rs-agent-answer">
              <AgentAvatar doing="Работает по навыку" />
              <div>
                <For each={skill.rules}>
                  {(rule, place) => (
                    <Fold open={phase() >= place()}>
                      <span
                        class="rs-agent-step rs-text"
                        ref={hint(() => ({
                          title: `Правило ${place() + 1} из ${skill.rules.length}`,
                          note: phase() > place() ? 'Соблюдено' : 'Выполняется',
                        }))}
                      >
                        <Tick on={phase() > place()} />
                        {rule}
                      </span>
                    </Fold>
                  )}
                </For>
              </div>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
