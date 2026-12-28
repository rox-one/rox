import { createMemo, createSignal, For, type JSX, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { RoxAppIcon } from '../RoxAppIcon';
import { SiteIcon } from '../SiteIcon';
import { createScene } from '../scenes/createScene';
import { AgentAvatar, Avatar, Fold, Tick } from '../scenes/parts';
import '../scenes/scenes.css';
import './hero-window.css';

const SECTIONS: readonly { icon: SiteIconName; title: string }[] = [
  { icon: 'mail', title: 'Почта' },
  { icon: 'chat', title: 'Чаты' },
  { icon: 'call', title: 'Звонки' },
  { icon: 'task', title: 'Задачи' },
  { icon: 'doc', title: 'Документы' },
  { icon: 'calendar', title: 'Календарь' },
  { icon: 'crm', title: 'CRM' },
];

function Linked(props: { icon: SiteIconName; title: string }) {
  return (
    <span class="rs-object">
      <SiteIcon name={props.icon} size={14} />
      {props.title}
    </span>
  );
}

function Letter() {
  return (
    <>
      <h3>Правки к договору</h3>
      <div class="rx-window-from">
        <Avatar person="mark" />
        Марк
        <time>сейчас</time>
      </div>
      <p>Привет! Посмотрел вторую версию, есть два пункта.</p>
      <p>
        В 3.2 <mark>нужен точный срок</mark>, а в 5.1{' '}
        <mark>порядок оплаты</mark>. Пришлёте новую версию сегодня?
      </p>
      <Linked icon="doc" title="Договор, версия 2" />
    </>
  );
}

function Task() {
  return (
    <>
      <h3>Согласовать правки к договору</h3>
      <ul>
        <For
          each={[
            'Прочитать правки',
            'Уточнить срок и оплату',
            'Отправить версию 3',
          ]}
        >
          {(part, index) => (
            <li data-done={index() === 0}>
              <span class="rs-round">
                <Tick on={index() === 0} />
              </span>
              {part}
            </li>
          )}
        </For>
      </ul>
      <div class="rx-window-row">
        <span class="rs-tag" data-tone="yellow">
          Сегодня
        </span>
        <span class="rs-tag" data-tone="blue">
          Анна и агент
        </span>
      </div>
      <Linked icon="mail" title="Письмо Марка" />
    </>
  );
}

function Contract() {
  return (
    <>
      <h3>Договор, версия 3</h3>
      <p>
        3.2. Работы завершаются <del>в разумный срок</del>{' '}
        <ins>до 28 февраля</ins>.
      </p>
      <p>
        5.1. Оплата двумя частями:{' '}
        <ins>половина при подписании, половина после приёмки</ins>.
      </p>
      <p class="rx-window-quiet">6.1. Стороны хранят условия в тайне.</p>
      <Linked icon="task" title="Согласовать правки" />
    </>
  );
}

function Reply(props: { onSend: () => void }) {
  const [sent, setSent] = createSignal(false);
  return (
    <>
      <h3>Ответ Марку</h3>
      <div class="rx-window-from">
        <Avatar person="anna" />
        Анна
        <small>{sent() ? 'отправлено' : 'черновик'}</small>
      </div>
      <p>
        Марк, спасибо! Внесли оба пункта: срок до 28 февраля, оплата двумя
        частями. Новая версия во вложении.
      </p>
      <Linked icon="doc" title="Договор, версия 3" />
      <button
        type="button"
        class="rx-window-send"
        onClick={() => {
          setSent((value) => !value);
          props.onSend();
        }}
      >
        {sent() ? 'Отправлено' : 'Отправить'}
      </button>
    </>
  );
}

/** One request on its way through the app: what is open, where it lives in the
    side menu, and what the agent has done by then. */
const STAGES: readonly {
  icon: SiteIconName;
  title: string;
  section: number;
  done: string;
  view: (props: { onSend: () => void }) => JSX.Element;
}[] = [
  {
    icon: 'mail',
    title: 'Письмо',
    section: 0,
    done: 'Прочитал письмо и версию 2',
    view: Letter,
  },
  {
    icon: 'task',
    title: 'Задача',
    section: 3,
    done: 'Завёл задачу и связал с письмом',
    view: Task,
  },
  {
    icon: 'doc',
    title: 'Документ',
    section: 4,
    done: 'Внёс два пункта в версию 3',
    view: Contract,
  },
  {
    icon: 'mail',
    title: 'Ответ',
    section: 0,
    done: 'Подготовил ответ',
    view: Reply,
  },
];

/** The step of the prerendered page: the changed contract. */
const REST = 2;

/** The app itself, under the opening of the home page. A letter becomes a task,
    a new version of a contract and a reply; the agent works beside it. */
export function HeroWindow() {
  const scene = createScene({
    steps: STAGES.length,
    rest: REST,
    interval: 3400,
  });
  // The first paint shows the finished step; its text is written in later ones.
  const moved = createMemo<boolean>(
    (before) => before || scene.step() !== REST,
    false
  );
  return (
    <section
      class="rx-section rx-opening"
      aria-label="Пример работы в Rox"
      ref={scene.ref}
    >
      <fieldset class="rx-chain">
        <legend class="rx-sr-only">Шаг примера</legend>
        <For each={STAGES}>
          {(stage, index) => (
            <>
              <Show when={index() > 0}>
                <i data-on={index() <= scene.step()} aria-hidden="true" />
              </Show>
              <button
                type="button"
                aria-pressed={scene.step() === index()}
                onClick={() => scene.go(index())}
              >
                <SiteIcon name={stage.icon} />
                {stage.title}
              </button>
            </>
          )}
        </For>
      </fieldset>
      <div class="rs-panel rx-window" data-moved={moved()}>
        <div class="rx-window-side" aria-hidden="true">
          <b>
            <RoxAppIcon size={20} />
            <span>Команда</span>
          </b>
          <div
            style={{ '--at': STAGES[scene.step()]?.section ?? 0 }}
            class="rx-window-menu"
          >
            <For each={SECTIONS}>
              {(section, index) => (
                <span data-on={STAGES[scene.step()]?.section === index()}>
                  <SiteIcon name={section.icon} />
                  <span>{section.title}</span>
                </span>
              )}
            </For>
          </div>
        </div>
        <div class="rx-window-main">
          <For each={STAGES}>
            {(stage, index) => (
              <div class="rx-window-view" data-on={scene.step() === index()}>
                <stage.view onSend={() => scene.go(index())} />
              </div>
            )}
          </For>
        </div>
        <div class="rx-window-agent">
          <div class="rx-window-from">
            <AgentAvatar />
            Агент
          </div>
          <p class="rs-bubble">Разбери правки Марка и подготовь ответ</p>
          <div>
            <For each={STAGES}>
              {(stage, index) => (
                <Fold open={scene.step() >= index()}>
                  <span class="rs-agent-step">
                    <Tick on={scene.step() >= index()} />
                    {stage.done}
                  </span>
                </Fold>
              )}
            </For>
          </div>
          <small>Проверьте письмо и отправьте сами</small>
        </div>
      </div>
    </section>
  );
}
