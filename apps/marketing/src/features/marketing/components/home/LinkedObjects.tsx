import ArrowRight from '@icon/system/regular/arrow-right.svg';
import Pause from '@icon/system/regular/pause.svg';
import Play from '@icon/system/regular/play.svg';
import Close from '@icon/system/regular/x.svg';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { type DemoCase, recordDemo } from '../../core/demoJourney';
import type { SiteIconName } from '../../core/site-links';
import { toneOf } from '../../core/tones';
import { whenSeen } from '../../primitives/motion';
import { createPlayback } from '../../primitives/playback';
import { SignupButton } from '../SignupButton';
import { SiteIcon } from '../SiteIcon';
import { type DemoPosition, readPosition } from '../scenes/demoLinks';
import { drawConnection, followSelection, showTime } from './animateHome';
import './linked-objects.css';

type Step = {
  icon: SiteIconName;
  kind: string;
  short?: string;
  title: string;
  text: string;
};

type Source = { step: 0 | 1 | 2 | 3; quote: string; original: string };
type Story = {
  id: DemoCase;
  title: string;
  steps: readonly [Step, Step, Step, Step, Step];
  sources: readonly Source[];
};

// Fictional examples. Sources point to the same objects as the steps.
const STORIES: readonly Story[] = [
  {
    id: 'support',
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
      {
        step: 0,
        original: 'на новый адрес бухгалтерии',
        quote: 'счёт на новый адрес',
      },
      {
        step: 1,
        original: 'Счёт № 184 ушёл на старый адрес 3 марта.',
        quote: 'Счёт за март ушёл на прежний адрес бухгалтерии.',
      },
    ],
  },
  {
    id: 'contract',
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
        title: 'Согласовала Мария, юрист клиента',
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
      {
        step: 0,
        original: 'с пяти до десяти рабочих дней',
        quote: 'в течение десяти рабочих дней',
      },
      {
        step: 1,
        original: 'с даты подписания акта',
        quote: 'с даты подписания акта',
      },
      { step: 2, original: 'Меняем только пункт 4.2', quote: 'Пункт 4.2' },
    ],
  },
  {
    id: 'meeting',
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
      {
        step: 0,
        original: 'В четверг в 11:00',
        quote: 'перед встречей в четверг',
      },
      {
        step: 1,
        original:
          'Проверить регистрацию и меню на телефоне. Приложить скриншоты к задаче. Ответственная — Анна.',
        quote: 'Анна, проверь регистрацию и меню на телефоне',
      },
      { step: 2, original: 'в среду до 18:00', quote: 'до среды, 18:00' },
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

function Facts(props: {
  text: string;
  sources: readonly Source[];
  active?: Source;
  inspect: (source: Source, button: HTMLButtonElement) => void;
}) {
  // Stable segments keep the same focused button when the inspector changes.
  const chunks = createMemo(() => {
    const text = props.text;
    const chunks: (string | Source)[] = [];
    let start = 0;
    for (const source of [...props.sources].sort(
      (a, b) => text.indexOf(a.quote) - text.indexOf(b.quote)
    )) {
      const at = text.indexOf(source.quote, start);
      if (at < 0) continue;
      chunks.push(text.slice(start, at), source);
      start = at + source.quote.length;
    }
    chunks.push(text.slice(start));
    return chunks;
  });
  return (
    <For each={chunks()}>
      {(part) =>
        typeof part === 'string' ? (
          part
        ) : (
          <button
            type="button"
            class="rx-story-fact"
            aria-expanded={props.active === part}
            aria-controls={
              props.active === part ? 'rx-story-source' : undefined
            }
            onClick={(event) => props.inspect(part, event.currentTarget)}
          >
            <Show when={props.active === part} fallback={part.quote}>
              <mark>{part.quote}</mark>
            </Show>
          </button>
        )
      }
    </For>
  );
}

export function LinkedObjects(props: {
  search?: string;
  state?: {
    demoPrevious?: DemoPosition;
    demoJump?: boolean;
    demoTop?: number;
  } | null;
  openDemo?: (next: DemoPosition, previous: DemoPosition) => void;
}) {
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
  const [withoutChat, setWithoutChat] = createSignal(false);
  const [revised, setRevised] = createSignal(false);
  const [review, setReview] = createSignal<'approved' | 'revise'>();
  const missingChat = () => story().id === 'meeting' && withoutChat();
  const sources = createMemo(() =>
    story().sources.filter((item) => !missingChat() || item.step !== 2)
  );
  const current = createMemo(() => {
    const entry = story().steps[step()];
    if (missingChat()) {
      if (step() === 2)
        return {
          ...entry,
          title: 'Чат исключён',
          text: 'Верните чат в источники, чтобы проверить точный срок.',
        };
      if (step() === 3)
        return {
          ...entry,
          text: 'В заметке есть исполнитель и список проверок. Срок нужно уточнить.',
        };
      if (step() === RESULT)
        return {
          ...entry,
          text: 'Анна, проверь регистрацию и меню на телефоне. Срок нужно уточнить. Приложи скриншоты к задаче перед встречей в четверг.',
        };
    }
    if (story().id === 'support' && step() === RESULT && revised()) {
      return {
        ...entry,
        text: entry.text + ' Подтвердите получение, пожалуйста.',
      };
    }
    return entry;
  });
  const position = () => ({ demo: story().id, step: step() + 1 });
  const choose = (next: number) => {
    pause();
    remaining = STEP_MS;
    ring?.setAttribute('stroke-dashoffset', '1');
    setSource(undefined);
    setStep(next);
  };
  const visit = (next: number, example = index()) => {
    const previous = position();
    setIndex(example);
    choose(next);
    recordDemo('case_selected', story().id);
    props.openDemo?.(position(), previous);
  };
  let initial = true;
  createEffect(
    on([() => props.search, () => props.state], ([search, state]) => {
      const first = initial;
      initial = false;
      const target = readPosition(search ?? '') ?? state?.demoPrevious;
      if (!target || target.step > RESULT + 1) return;
      const example = STORIES.findIndex((item) => item.id === target.demo);
      if (example < 0) return;
      if (
        !first &&
        !state?.demoJump &&
        index() === example &&
        step() === target.step - 1
      )
        return;
      setIndex(example);
      choose(target.step - 1);
      recordDemo('case_selected', story().id);
      if (
        (first || state?.demoJump !== false) &&
        state?.demoTop === undefined
      ) {
        const frame = requestAnimationFrame(() =>
          card.scrollIntoView({ block: 'start', behavior: 'instant' })
        );
        onCleanup(() => cancelAnimationFrame(frame));
      }
    })
  );
  const openStep = (next: number) => {
    visit(next);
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
    recordDemo('case_selected', story().id);
    recordDemo('source_opened', story().id);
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
        (next, previous) => {
          // A longer jump applies its final state immediately.
          if (previous === undefined || Math.abs(next - previous) !== 1) return;
          const path =
            card.querySelectorAll<SVGPathElement>('.rx-link-line path')[
              Math.min(previous, next)
            ];
          if (path) onCleanup(drawConnection(path, next < previous));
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
                  visit(RESULT, n());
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
                  onClick={() => visit(n())}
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
          <div>
            <div class="rx-story-meta">
              <SiteIcon name={current().icon} size={18} />
              {current().kind}
              <small>
                {step() + 1} / {story().steps.length}
              </small>
            </div>
            <h3>
              <Facts
                text={current().title}
                active={source()}
                sources={step() === RESULT ? sources() : []}
                inspect={inspect}
              />
            </h3>
            <p>
              <Facts
                text={current().text}
                active={source()}
                sources={step() === RESULT ? sources() : []}
                inspect={inspect}
              />
            </p>
            <Show when={sources().find((source) => source.step === step())}>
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
              <For each={sources()}>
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
                <p>{highlight(record().text, item().original)}</p>
                <Show when={story().id === 'contract' && item().step === 1}>
                  <div class="rx-versions">
                    <div>
                      Было · версия 2 · <del>5 рабочих дней</del>
                    </div>
                    <div>
                      Стало · версия 3 · <ins>10 рабочих дней</ins>
                    </div>
                    <div>Дата начала отсчёта не изменилась.</div>
                  </div>
                </Show>
              </section>
            );
          }}
        </Show>
      </div>
      <span class="rx-sr-only" role="status" aria-atomic="true">
        {source()
          ? source()?.quote + ' — ' + story().steps[source()?.step ?? 0].kind
          : playing()
            ? ''
            : current().title}
      </span>
      <div class="rx-story-actions">
        <Show when={story().id === 'meeting'}>
          <label>
            <input
              type="checkbox"
              checked={withoutChat()}
              onChange={(event) => {
                setWithoutChat(event.currentTarget.checked);
                if (step() !== RESULT) visit(RESULT);
                else setSource(undefined);
              }}
            />{' '}
            Без чата
          </label>
          <span role="status">
            {withoutChat() ? 'Срок нужно уточнить' : 'Срок из чата'}
          </span>
        </Show>
        <Show when={story().id === 'support' && step() === RESULT}>
          <div class="rx-draft-actions">
            <button
              type="button"
              aria-pressed={review() === 'approved'}
              onClick={() => {
                recordDemo('case_selected', 'support');
                setReview('approved');
                recordDemo('draft_approved', 'support');
              }}
            >
              Одобрить
            </button>
            <button
              type="button"
              aria-pressed={review() === 'revise'}
              onClick={() => {
                recordDemo('case_selected', 'support');
                setRevised(true);
                setReview('revise');
                recordDemo('revision_requested', 'support');
              }}
            >
              Попросить уточнить
            </button>
            <Show when={review()}>
              <button
                type="button"
                onClick={() => {
                  setReview(undefined);
                  setRevised(false);
                }}
              >
                Отменить
              </button>
            </Show>
            <span role="status">
              {review() === 'approved'
                ? 'Одобрено в демо · письмо не отправлено'
                : review() === 'revise'
                  ? 'Агент добавил просьбу подтвердить получение · письмо не отправлено'
                  : ''}
            </span>
          </div>
        </Show>
        <SignupButton event="story" demo={story().id} />
      </div>
    </div>
  );
}
