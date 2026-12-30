import ArrowRight from '@icon/system/regular/arrow-right.svg';
import Pause from '@icon/system/regular/pause.svg';
import Play from '@icon/system/regular/play.svg';
import Close from '@icon/system/regular/x.svg';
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
import { drawConnection, followSelection, showTime } from './animateHome';
import './linked-objects.css';

type Step = {
  icon: SiteIconName;
  kind: string;
  short?: string;
  title: string;
  text: string;
};

type Story = {
  title: string;
  steps: readonly [Step, Step, Step, Step, Step];
  sources: readonly { step: 0 | 1 | 2 | 3; quote: string }[];
};

// Fictional examples. Sources point to the same objects as the steps.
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
        short: 'Клиент',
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
        short: 'Агент',
        title: 'Нашёл причину',
        text: 'Счёт за март отправили на прежний адрес. Нашёл актуальный контакт в карточке клиента и подготовил ответ на проверку.',
      },
      {
        icon: 'mail',
        kind: 'Черновик · не отправлен',
        short: 'Ответ',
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
        short: 'Чат',
        title: 'Условия согласованы',
        text: 'Десять рабочих дней нас устраивают. Меняем только пункт 4.2, остальные условия оставляем без изменений.',
      },
      {
        icon: 'agent',
        kind: 'ИИ-агент',
        short: 'Агент',
        title: 'Сравнил условия',
        text: 'Срок увеличился на пять рабочих дней. Дата начала отсчёта не изменилась. Предлагаю новую редакцию пункта 4.2.',
      },
      {
        icon: 'doc',
        kind: 'Предложенная правка',
        short: 'Правка',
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
        short: 'Встреча',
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
        short: 'Агент',
        title: 'Собрал договорённости',
        text: 'В заметке нашёл ответственного и список проверок. В чате команда уточнила срок. Подготовил задачу для Анны.',
      },
      {
        icon: 'task',
        kind: 'Проект задачи',
        short: 'Задача',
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

// Keep the original result readable even if an excerpt no longer matches.
function highlight(text: string, quote?: string) {
  if (!quote) return text;
  const index = text.indexOf(quote);
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark>{quote}</mark>
      {text.slice(index + quote.length)}
    </>
  );
}

// Keep the short touch label in the accessible name for voice commands.
function stepLabel(item: Step, number: number) {
  const name = `${item.kind}. ${item.title}`;
  return item.short && !name.toLowerCase().includes(item.short.toLowerCase())
    ? `${number}. ${item.short}. ${name}`
    : `${number}. ${name}`;
}

export function LinkedObjects() {
  let card!: HTMLDivElement;
  let mark!: HTMLSpanElement;
  let ring: SVGCircleElement | undefined;
  let sourceButton: HTMLButtonElement | undefined;
  let remaining = STEP_MS;
  const [source, setSource] = createSignal<Story['sources'][number]>();
  const [index, setIndex] = createSignal(0);
  const [step, setStep] = createSignal(RESULT);
  const [visible, setVisible] = createSignal(false);
  const { playing, play, pause, reduced } = createPlayback();
  const story = () => STORIES[index()];
  const current = () => story().steps[step()];
  const choose = (next: number) => {
    pause();
    remaining = STEP_MS;
    ring?.setAttribute('stroke-dashoffset', '1');
    setSource(undefined);
    setStep(next);
  };
  const openStep = (next: number) => {
    choose(next);
    // The return button leaves the DOM when activated.
    card
      .querySelector<HTMLButtonElement>('[aria-current="step"]')
      ?.focus({ preventScroll: true });
  };
  const move = (event: KeyboardEvent, from: number) => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)
      return;
    const next = new Map([
      ['ArrowRight', from + 1],
      ['ArrowDown', from + 1],
      ['ArrowLeft', from - 1],
      ['ArrowUp', from - 1],
      ['Home', 0],
      ['End', RESULT],
    ]).get(event.key);
    if (next === undefined) return;
    event.preventDefault();
    openStep(Math.min(RESULT, Math.max(0, next)));
  };
  const closeSource = () => {
    setSource(undefined);
    sourceButton?.focus({ preventScroll: true });
  };
  const inspect = (
    item: Story['sources'][number],
    button: HTMLButtonElement
  ) => {
    if (item === source()) return closeSource();
    sourceButton = button;
    setSource(item);
    // On a phone the source follows the result. Reveal only the missing part.
    card
      .querySelector('.rx-story-inspector')
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  const toggle = () => {
    if (playing()) return pause();
    if (step() === RESULT) choose(0);
    if (!visible())
      card.scrollIntoView({ block: 'center', behavior: 'instant' });
    play();
  };
  onMount(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !source()) return;
      event.preventDefault();
      closeSource();
    };
    card.addEventListener('keydown', closeOnEscape);
    onCleanup(() => card.removeEventListener('keydown', closeOnEscape));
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
    const deadline = performance.now() + remaining;
    const stop = ring && showTime(ring, deadline, STEP_MS);
    let advanced = false;
    const timer = setTimeout(() => {
      advanced = true;
      setStep((n) => n + 1);
    }, remaining);
    onCleanup(() => {
      clearTimeout(timer);
      stop?.();
      remaining = advanced
        ? STEP_MS
        : Math.max(0, deadline - performance.now());
      ring?.setAttribute('stroke-dashoffset', String(remaining / STEP_MS));
    });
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
          fallback={
            <span class="rx-manual">
              {source() ? 'Сверьте источник' : 'Выберите шаг'}
            </span>
          }
        >
          <button type="button" class="rx-story-play" onClick={toggle}>
            <span class="rx-play-icon" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                <circle
                  cx="13"
                  cy="13"
                  r="11"
                  stroke="currentColor"
                  opacity="0.18"
                  stroke-width="1.8"
                />
                <circle
                  ref={ring}
                  cx="13"
                  cy="13"
                  r="11"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  pathLength="1"
                  stroke-dasharray="1"
                  stroke-dashoffset="1"
                  transform="rotate(-90 13 13)"
                />
              </svg>
              <Show when={playing()} fallback={<Play width={13} height={13} />}>
                <Pause width={13} height={13} />
              </Show>
            </span>
            {playing()
              ? 'Пауза'
              : step() === RESULT
                ? 'По шагам'
                : 'Продолжить'}
          </button>
        </Show>
      </div>
      <div class="rx-story-work" data-inspecting={!!source()} onFocusIn={pause}>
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
                  aria-label={stepLabel(item, n() + 1)}
                  tabIndex={step() === n() ? 0 : -1}
                  onKeyDown={(event) => move(event, n())}
                  onClick={() => choose(n())}
                >
                  <span
                    class="rx-story-icon"
                    style={{ color: `var(--rx-${toneOf(item.icon)})` }}
                  >
                    <SiteIcon name={item.icon} size={19} />
                  </span>
                  <span class="rx-story-name">
                    <small>{item.kind}</small>
                    {item.title}
                  </span>
                  <span class="rx-story-short">{item.short ?? item.kind}</span>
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
            <h3>{highlight(current().title, source()?.quote)}</h3>
            <p>{highlight(current().text, source()?.quote)}</p>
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
                {(item) => (
                  <button
                    type="button"
                    aria-expanded={source() === item}
                    aria-controls={
                      source() === item ? 'rx-story-source' : undefined
                    }
                    onClick={(event) => inspect(item, event.currentTarget)}
                  >
                    <SiteIcon name={story().steps[item.step].icon} size={15} />
                    {story().steps[item.step].kind}
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
        <Show when={source()}>
          {(item) => {
            const record = () => story().steps[item().step];
            return (
              <section
                id="rx-story-source"
                class="rx-story-inspector"
                aria-label="Источник"
                aria-live="polite"
              >
                <div class="rx-story-meta">
                  <SiteIcon name={record().icon} size={18} />
                  {record().kind}
                  <button
                    type="button"
                    aria-label="Закрыть источник"
                    onClick={closeSource}
                  >
                    <Close width={18} height={18} aria-hidden="true" />
                  </button>
                </div>
                <h3>{record().title}</h3>
                <p>{record().text}</p>
              </section>
            );
          }}
        </Show>
      </div>
    </div>
  );
}
