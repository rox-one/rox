import AmpLogo from '@assets/icons/agent-amp.svg';
import ClaudeCodeLogo from '@assets/icons/agent-claudecode.svg';
import CodexLogo from '@assets/icons/agent-codex.svg';
import CursorLogo from '@assets/icons/agent-cursor.svg';
import OpenCodeLogo from '@assets/icons/agent-opencode.svg';
import { For, Show } from 'solid-js';
import { OPEN } from '../../core/availability';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Fold, Pills, Tick } from './parts';

const JOBS: readonly {
  id: string;
  title: string;
  about: string;
  ask: string;
  steps: readonly string[];
  result: { icon: SiteIconName; title: string; note: string };
}[] = [
  {
    id: 'call',
    title: 'Подготовить созвон',
    about: 'Показать, как агент готовит созвон',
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
    about: 'Показать, как агент разбирает письма',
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
    about: 'Показать, как агент сверяет обещания',
    ask: 'Что мы обещали «Северу» и что уже сделали?',
    steps: [
      'Открыл карточку в CRM и переписку',
      'Сравнил обещания с задачами',
      'Отметил один открытый вопрос',
    ],
    result: { icon: 'crm', title: 'Север', note: '4 из 5 выполнено' },
  },
];
/** Agents a person already has. They work through RoxD on a computer. */
const OWN = [
  { name: 'Claude Code', Logo: ClaudeCodeLogo },
  { name: 'Codex', Logo: CodexLogo },
  { name: 'Cursor', Logo: CursorLogo },
  { name: 'Amp', Logo: AmpLogo },
  { name: 'OpenCode', Logo: OpenCodeLogo },
] as const;
const SECONDS = [4, 7, 5];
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
      <p class="rs-head rs-model">
        <AgentAvatar
          doing={phase() < 4 ? 'Выполняет поручение' : 'Закончил поручение'}
        />
        <span
          class="rs-text"
          ref={hint({
            who: 'agent',
            title: 'Rox R1 Max',
            note: 'Модель Rox, с которой работают агенты',
            rows: [
              ['Видит', 'то, к чему у вас есть доступ'],
              ['Отвечает', 'готовым документом, задачей или записью'],
            ],
          })}
        >
          <b>Rox R1 Max</b> <small>модель Rox для агентов</small>
        </span>
      </p>
      {/* Keyed, so every request plays its entrance again. */}
      <Show when={job()} keyed>
        {(current) => (
          <div class="rs-agent-talk">
            <p
              class="rs-bubble"
              ref={hint({
                who: 'anna',
                title: 'Ваш запрос',
                note: 'Отправлен сегодня в 10:42',
              })}
            >
              {current.ask}
            </p>
            <div class="rs-agent-answer">
              <div>
                <For each={current.steps}>
                  {(step, index) => (
                    <Fold open={phase() >= index()}>
                      <span
                        class="rs-agent-step rs-text"
                        ref={hint(() => ({
                          title: `Шаг ${index() + 1} из ${current.steps.length}`,
                          note:
                            phase() > index()
                              ? `Готово за ${SECONDS[index()]} с`
                              : 'Выполняется',
                        }))}
                      >
                        <Tick on={phase() > index()} />
                        {step}
                      </span>
                    </Fold>
                  )}
                </For>
                <Fold open={phase() >= 4}>
                  <span
                    class="rs-object"
                    ref={hint({
                      icon: current.result.icon,
                      title: current.result.title,
                      note: `Результат: ${current.result.note}`,
                      rows: [
                        ['Подготовил', 'агент'],
                        ['Изменено', 'сегодня в 10:43'],
                      ],
                    })}
                  >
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
      <div class="rs-note rs-own">
        <span>Подключайте и своих агентов:</span>
        <For each={OWN}>
          {({ name, Logo }) => (
            <span
              class="rs-own-agent"
              ref={hint({
                title: name,
                note: OPEN.roxd
                  ? 'Работает в Rox через RoxD на вашем компьютере'
                  : 'Подключение через RoxD на вашем компьютере, скоро',
              })}
            >
              <Logo width="13" height="13" aria-hidden="true" />
              {name}
            </span>
          )}
        </For>
        <span>и других</span>
        <Show when={!OPEN.roxd}>
          <span class="rx-soon">Скоро</span>
        </Show>
      </div>
    </div>
  );
}
