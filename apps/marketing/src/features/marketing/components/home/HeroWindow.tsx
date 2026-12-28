import { createMemo, createSignal, For, type JSX, Show } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { RoxAppIcon } from '../RoxAppIcon';
import { SiteIcon } from '../SiteIcon';
import { createScene } from '../scenes/createScene';
import { hint } from '../scenes/hint';
import { AgentAvatar, Avatar, Fold, Tick } from '../scenes/parts';
import '../scenes/scenes.css';
import './hero-window.css';

const SECTIONS: readonly {
  icon: SiteIconName;
  title: string;
  about: string;
}[] = [
  { icon: 'mail', title: 'Почта', about: 'Одно новое письмо' },
  { icon: 'chat', title: 'Чаты', about: 'Каналы и личные сообщения' },
  { icon: 'call', title: 'Звонки', about: 'Сегодня в 15:00, «Запуск»' },
  { icon: 'task', title: 'Задачи', about: 'Одна задача на сегодня' },
  { icon: 'doc', title: 'Документы', about: 'Изменён «Договор, версия 3»' },
  { icon: 'calendar', title: 'Календарь', about: 'Сегодня две встречи' },
  { icon: 'crm', title: 'CRM', about: 'Четыре сделки в работе' },
];

function Linked(props: { icon: SiteIconName; title: string; note: string }) {
  return (
    <span
      class="rs-object"
      ref={hint(() => ({
        icon: props.icon,
        title: props.title,
        note: props.note,
      }))}
    >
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
        <Avatar person="mark" doing="ждёт ответа" />
        Марк
        <time ref={hint('Получено сегодня, 13 января, 9:58')}>9:58</time>
      </div>
      <p>Привет! Посмотрел вторую версию, есть два пункта.</p>
      <p>
        В 3.2{' '}
        <mark
          ref={hint({ title: 'Пункт 3.2', note: 'Агент отметил как правку' })}
        >
          нужен точный срок
        </mark>
        , а в 5.1{' '}
        <mark
          ref={hint({ title: 'Пункт 5.1', note: 'Агент отметил как правку' })}
        >
          порядок оплаты
        </mark>
        . Пришлёте новую версию сегодня?
      </p>
      <Linked
        icon="doc"
        title="Договор, версия 2"
        note="Вложение, 84 КБ, изменил Марк сегодня"
      />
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
            <li
              data-done={index() === 0}
              ref={hint({
                title: part,
                note: index() ? 'Пункт открыт' : 'Выполнил агент в 10:02',
              })}
            >
              <span class="rs-round">
                <Tick on={index() === 0} />
              </span>
              {part}
            </li>
          )}
        </For>
      </ul>
      <div class="rx-window-row">
        <span
          class="rs-tag"
          data-tone="yellow"
          ref={hint({ title: 'Срок: сегодня', note: 'До конца дня' })}
        >
          Сегодня
        </span>
        <span
          class="rs-tag"
          data-tone="blue"
          ref={hint({
            title: 'Исполнители',
            note: 'Анна отвечает, агент помогает',
          })}
        >
          Анна и агент
        </span>
      </div>
      <Linked
        icon="mail"
        title="Письмо Марка"
        note="Из этого письма создана задача"
      />
    </>
  );
}

function Contract() {
  return (
    <>
      <h3>Договор, версия 3</h3>
      <p>
        3.2. Работы завершаются{' '}
        <del
          ref={hint({
            who: 'agent',
            title: 'Агент',
            note: 'Удалил в версии 3',
          })}
        >
          в разумный срок
        </del>{' '}
        <ins
          ref={hint({
            who: 'agent',
            title: 'Агент',
            note: 'Добавил по письму Марка',
          })}
        >
          до 28 февраля
        </ins>
        .
      </p>
      <p>
        5.1. Оплата двумя частями:{' '}
        <ins
          ref={hint({
            who: 'agent',
            title: 'Агент',
            note: 'Добавил по письму Марка',
          })}
        >
          половина при подписании, половина после приёмки
        </ins>
        .
      </p>
      <p class="rx-window-quiet">6.1. Стороны хранят условия в тайне.</p>
      <Linked
        icon="task"
        title="Согласовать правки"
        note="Задача в работе, срок сегодня"
      />
    </>
  );
}

function Reply(props: { onSend: () => void }) {
  const [sent, setSent] = createSignal(false);
  return (
    <>
      <h3>Ответ Марку</h3>
      <div class="rx-window-from">
        <Avatar person="anna" doing="пишет ответ" />
        Анна
        <small>{sent() ? 'отправлено' : 'черновик'}</small>
      </div>
      <p>
        Марк, спасибо! Внесли оба пункта: срок до 28 февраля, оплата двумя
        частями. Новая версия во вложении.
      </p>
      <Linked
        icon="doc"
        title="Договор, версия 3"
        note="Вложение, 86 КБ, изменил агент только что"
      />
      <button
        type="button"
        class="rx-window-send"
        onClick={() => {
          setSent((value) => !value);
          props.onSend();
        }}
        ref={hint(() =>
          sent()
            ? 'Письмо отправлено'
            : 'Письмо уйдёт только после вашего нажатия'
        )}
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
                ref={hint({ title: stage.title, note: `Агент: ${stage.done}` })}
              >
                <SiteIcon name={stage.icon} />
                {stage.title}
              </button>
            </>
          )}
        </For>
      </fieldset>
      <div class="rs-panel rx-window" data-moved={moved()}>
        <div class="rx-window-side">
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
                <span
                  data-on={STAGES[scene.step()]?.section === index()}
                  ref={hint({
                    icon: section.icon,
                    title: section.title,
                    note: section.about,
                  })}
                >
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
            <AgentAvatar doing="Помогает с договором" />
            Агент
          </div>
          <p
            class="rs-bubble"
            ref={hint({
              who: 'anna',
              title: 'Поручение Анны',
              note: 'Отправлено сегодня в 10:01',
            })}
          >
            Разбери правки Марка и подготовь ответ
          </p>
          <div>
            <For each={STAGES}>
              {(stage, index) => (
                <Fold open={scene.step() >= index()}>
                  <span
                    class="rs-agent-step rs-text"
                    ref={hint({
                      title: `Шаг ${index() + 1} из ${STAGES.length}`,
                      note: `Готово сегодня в 10:0${index() + 2}`,
                    })}
                  >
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
