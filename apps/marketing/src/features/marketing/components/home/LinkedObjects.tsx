import ArrowRight from '@icon/system/regular/arrow-right.svg';
import ArrowUpRight from '@icon/system/regular/arrow-up-right.svg';
import Pause from '@icon/system/regular/pause.svg';
import Play from '@icon/system/regular/play.svg';
import {
  createEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { toneOf } from '../../core/tones';
import { whenSeen } from '../../primitives/motion';
import { createPlayback } from '../../primitives/playback';
import { SiteIcon } from '../SiteIcon';
import { drawConnection, followSelection } from './animateHome';
import './linked-objects.css';

type Step = {
  icon: SiteIconName;
  kind: string;
  title: string;
  text: string;
};

type Story = {
  title: string;
  steps: readonly [Step, Step, Step, Step, Step];
  sources: readonly { step: 0 | 1 | 2 | 3; quote: string }[];
};

// Fictional examples. Opening a source jumps to the same object in the story.
const STORIES: readonly Story[] = [
  {
    title: 'Поддержка',
    steps: [
      {
        icon: 'mail',
        kind: 'Письмо',
        title: 'Не приходит счёт',
        text: 'Здравствуйте! Мы так и не получили счёт № 184 за март. Отправьте его, пожалуйста, на новый адрес бухгалтерии.',
      },
      {
        icon: 'crm',
        kind: 'Карточка клиента',
        title: 'Компания «Север»',
        text: 'Бухгалтерия сменила адрес 1 марта. Новый адрес подтверждён. Счёт № 184 ушёл на старый адрес 3 марта.',
      },
      {
        icon: 'task',
        kind: 'Задача',
        title: 'Проверить отправку',
        text: 'Сверить адрес со списком контактов и подготовить повторную отправку счёта. Перед отправкой показать письмо менеджеру.',
      },
      {
        icon: 'agent',
        kind: 'ИИ-агент',
        title: 'Нашёл причину',
        text: 'Счёт за март отправили на прежний адрес. Нашёл актуальный контакт в карточке клиента и подготовил ответ на проверку.',
      },
      {
        icon: 'mail',
        kind: 'Черновик · не отправлен',
        title: 'Счёт № 184 за март',
        text: 'Здравствуйте! Счёт за март ушёл на прежний адрес бухгалтерии. Извините за задержку. Повторно направляем счёт на новый адрес.',
      },
    ],
    sources: [
      { step: 0, quote: 'счёт на новый адрес' },
      { step: 1, quote: 'Счёт за март ушёл на прежний адрес бухгалтерии.' },
    ],
  },
  {
    title: 'Договор',
    steps: [
      {
        icon: 'mail',
        kind: 'Письмо',
        title: 'Правки к договору',
        text: 'Просим увеличить срок оплаты с пяти до десяти рабочих дней. Отсчёт оставим с даты подписания акта.',
      },
      {
        icon: 'doc',
        kind: 'Договор',
        title: 'Пункт 4.2, версия 2',
        text: 'Заказчик оплачивает услуги в течение пяти рабочих дней с даты подписания акта.',
      },
      {
        icon: 'chat',
        kind: 'Обсуждение',
        title: 'Условия согласованы',
        text: 'Десять рабочих дней нас устраивают. Меняем только пункт 4.2, остальные условия оставляем без изменений.',
      },
      {
        icon: 'agent',
        kind: 'ИИ-агент',
        title: 'Сравнил условия',
        text: 'Срок увеличился на пять рабочих дней. Дата начала отсчёта не изменилась. Предлагаю новую редакцию пункта 4.2.',
      },
      {
        icon: 'doc',
        kind: 'Предложенная правка',
        title: 'Пункт 4.2, версия 3',
        text: 'Заказчик оплачивает услуги в течение десяти рабочих дней с даты подписания акта.',
      },
    ],
    sources: [
      { step: 0, quote: 'в течение десяти рабочих дней' },
      { step: 1, quote: 'с даты подписания акта' },
      { step: 2, quote: 'Пункт 4.2' },
    ],
  },
  {
    title: 'Встреча',
    steps: [
      {
        icon: 'calendar',
        kind: 'Календарь',
        title: 'Запуск сайта',
        text: 'В четверг в 11:00 команда проверит мобильную версию сайта перед публикацией.',
      },
      {
        icon: 'note',
        kind: 'Заметка',
        title: 'Решение команды',
        text: 'Проверить регистрацию и меню на телефоне. Приложить скриншоты к задаче. Ответственная — Анна.',
      },
      {
        icon: 'chat',
        kind: 'Чат',
        title: 'Уточнили срок',
        text: 'Давайте закончим проверку в среду до 18:00. Тогда к встрече в четверг успеем исправить ошибки.',
      },
      {
        icon: 'agent',
        kind: 'ИИ-агент',
        title: 'Собрал договорённости',
        text: 'В заметке нашёл ответственного и список проверок. В чате команда уточнила срок. Подготовил задачу для Анны.',
      },
      {
        icon: 'task',
        kind: 'Проект задачи',
        title: 'Проверить сайт на телефоне',
        text: 'Анна, проверь регистрацию и меню на телефоне до среды, 18:00. Приложи скриншоты к задаче перед встречей в четверг.',
      },
    ],
    sources: [
      { step: 0, quote: 'перед встречей в четверг' },
      { step: 1, quote: 'Анна, проверь регистрацию и меню на телефоне' },
      { step: 2, quote: 'до среды, 18:00' },
    ],
  },
];

const RESULT = 4;
const STEP_MS = 5000;

export function LinkedObjects() {
  let card!: HTMLDivElement;
  let mark!: HTMLSpanElement;
  const [index, setIndex] = createSignal(0);
  const [step, setStep] = createSignal(RESULT);
  const [visible, setVisible] = createSignal(false);
  const { playing, play, pause, reduced } = createPlayback();
  const story = () => STORIES[index()];
  const current = () => story().steps[step()];
  const choose = (next: number) => {
    pause();
    setStep(next);
  };
  const openStep = (next: number) => {
    choose(next);
    // Source and return buttons leave the DOM when activated.
    card
      .querySelector<HTMLButtonElement>('[aria-current="step"]')
      ?.focus({ preventScroll: true });
  };
  const toggle = () => {
    if (playing()) return pause();
    if (step() === RESULT) setStep(0);
    play();
  };
  onMount(() => {
    if (typeof IntersectionObserver === 'undefined') setVisible(true);
    onCleanup(
      whenSeen(card, () => setVisible(true), {
        part: 0.2,
        leave: () => {
          setVisible(false);
          pause();
        },
      })
    );
  });
  createEffect(() => {
    if (!playing()) return;
    if (step() === RESULT) return pause();
    const timer = setTimeout(() => setStep((n) => n + 1), STEP_MS);
    onCleanup(() => clearTimeout(timer));
  });
  createEffect(() => {
    if (!visible() || reduced()) return;
    followSelection(mark, index);
    createEffect(
      on(
        step,
        (next) => {
          const path =
            card.querySelectorAll<SVGPathElement>('.rx-link-line path')[
              next - 1
            ];
          if (path) onCleanup(drawConnection(path));
        },
        { defer: true }
      )
    );
  });

  return (
    <div class="rx-linked" ref={card} data-playing={playing()}>
      <div class="rx-story-bar">
        <span class="rx-story-label">Демо Rox</span>
        <fieldset class="rx-linked-stories" onFocusIn={pause}>
          <legend class="rx-sr-only">Выберите пример</legend>
          <span
            ref={mark}
            class="rx-story-mark"
            style={{ '--index': index() }}
          />
          <For each={STORIES}>
            {(example, n) => (
              <button
                type="button"
                aria-pressed={index() === n()}
                onClick={() => {
                  setIndex(n());
                  choose(RESULT);
                }}
              >
                {example.title}
              </button>
            )}
          </For>
        </fieldset>
        <Show
          when={!reduced()}
          fallback={<span class="rx-manual">Выберите шаг</span>}
        >
          <button type="button" class="rx-story-play" onClick={toggle}>
            <Show
              when={playing()}
              fallback={<Play width={16} height={16} aria-hidden="true" />}
            >
              <Pause width={16} height={16} aria-hidden="true" />
            </Show>
            {playing()
              ? 'Пауза'
              : step() === RESULT
                ? 'По шагам'
                : 'Продолжить'}
          </button>
        </Show>
      </div>
      <div class="rx-story-work" onFocusIn={pause}>
        <ol class="rx-linked-chain" aria-label="Шаги примера">
          <For each={story().steps}>
            {(item, n) => (
              <li data-past={n() < step()}>
                <Show when={n() < RESULT}>
                  <svg
                    class="rx-link-line"
                    aria-hidden="true"
                    viewBox="0 0 2 2"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M1 0 V2"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-dasharray="1"
                      pathLength="1"
                    />
                  </svg>
                </Show>
                <button
                  type="button"
                  class="rx-linked-item"
                  aria-current={step() === n() ? 'step' : undefined}
                  aria-label={`${n() + 1}. ${item.kind}. ${item.title}`}
                  onClick={() => choose(n())}
                >
                  <span
                    class="rx-story-icon"
                    style={{ color: `var(--rx-${toneOf(item.icon)})` }}
                  >
                    <SiteIcon name={item.icon} size={19} />
                  </span>
                  <span>
                    <small>{item.kind}</small>
                    {item.title}
                  </span>
                </button>
              </li>
            )}
          </For>
        </ol>
        <div class="rx-story-paper">
          <div aria-live={playing() ? 'off' : 'polite'} aria-atomic="true">
            <div class="rx-story-meta">
              <SiteIcon name={current().icon} size={18} />
              {current().kind}
              <small>
                {step() + 1} / {story().steps.length}
              </small>
            </div>
            <h3>{current().title}</h3>
            <p>{current().text}</p>
            <Show
              when={story().sources.find((source) => source.step === step())}
            >
              {(source) => (
                <div class="rx-story-quote">
                  <small>В результате</small>
                  <mark>{source().quote}</mark>
                </div>
              )}
            </Show>
          </div>
          <Show
            when={step() === RESULT}
            fallback={
              <button
                type="button"
                class="rx-story-return"
                onClick={() => openStep(RESULT)}
              >
                К результату{' '}
                <ArrowRight width={16} height={16} aria-hidden="true" />
              </button>
            }
          >
            <div class="rx-story-sources">
              <small>Источники</small>
              <For each={story().sources}>
                {({ step: n }) => (
                  <button type="button" onClick={() => openStep(n)}>
                    <SiteIcon name={story().steps[n].icon} size={15} />
                    {story().steps[n].kind}
                    <ArrowUpRight width={14} height={14} aria-hidden="true" />
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
