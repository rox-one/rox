import { createSignal, For, type JSX } from 'solid-js';
import { OPEN } from '../../../core/availability';
import type { SiteIconName } from '../../../core/site-links';
import { RoxAppIcon } from '../../RoxAppIcon';
import { SiteIcon } from '../../SiteIcon';
import { hint } from '../hint';
import { OWN, OWN_IDS, type OwnAgent, OwnLogo, OwnRow } from '../own-agents';
import { AgentAvatar, Avatar, Fold, type Person, Tick } from '../parts';
import { Bar, Say, Step, Story, Thing, Typed } from './kit';

type Worker = OwnAgent | 'rox';
const nameOf = (id: Worker) => (id === 'rox' ? 'Агент Rox' : OWN[id].name);

function Logo(props: { id: Worker }) {
  return (
    <>
      {props.id === 'rox' ? (
        <AgentAvatar doing="Модель Rox" />
      ) : (
        <OwnLogo id={props.id} size={16} />
      )}
    </>
  );
}

/** One request and a choice of who does it. */
export function ChooseStory() {
  const [picked, setPicked] = createSignal<Worker>('rox');
  const workers: readonly Worker[] = ['rox', 'claude', 'codex', 'cursor'];
  return (
    <Story beats={5} foot={<OwnRow />}>
      {(at) => (
        <>
          <fieldset class="rs-choose">
            <legend class="rx-sr-only">Кто выполнит запрос</legend>
            <For each={workers}>
              {(id) => (
                <button
                  type="button"
                  aria-pressed={picked() === id}
                  onClick={() => setPicked(id)}
                  ref={hint({
                    title: nameOf(id),
                    note:
                      id === 'rox' || OPEN.roxd
                        ? 'Поручить этому агенту'
                        : 'Можно будет поручить после подключения, скоро',
                  })}
                >
                  <Logo id={id} />
                  {nameOf(id)}
                </button>
              )}
            </For>
          </fieldset>
          <Say
            who="anna"
            mine
            text="Подготовь меня к созвону по запуску в 15:00"
          />
          <Step on={at(1)} done={at(2)}>
            Нашёл 4 письма и 2 задачи
          </Step>
          <Step on={at(2)} done={at(3)}>
            Прочитал прошлую переписку
          </Step>
          <Step on={at(3)} done={at(4)}>
            Собрал повестку
          </Step>
          <Fold open={at(5)}>
            <Thing icon="doc" title="Повестка: запуск" note="3 вопроса" />
          </Fold>
        </>
      )}
    </Story>
  );
}

/** A large task in three parts, each with its own agent. */
export function CrewStory() {
  const parts: readonly (readonly [Worker, string, readonly number[]])[] = [
    ['claude', 'Страница запуска', [0, 30, 65, 100, 100, 100]],
    ['codex', 'Проверка кода', [0, 10, 40, 75, 100, 100]],
    ['rox', 'Письмо клиентам', [0, 45, 100, 100, 100, 100]],
  ];
  return (
    <Story icon="task" title="Подготовить запуск" beats={5} foot={<OwnRow />}>
      {(at, beat) => (
        <>
          <Say who="agent" text="Разделил задачу на три части" />
          <For each={parts}>
            {([id, title, done]) => (
              <div
                class="rs-lane"
                ref={hint(() => ({
                  title: `${nameOf(id)}: ${title}`,
                  note: `Готово на ${done[beat()]} %`,
                }))}
              >
                <Logo id={id} />
                <b>{nameOf(id)}</b>
                <span>
                  <small>{title}</small>
                  <Bar value={done[beat()] ?? 100} />
                </span>
                <Tick on={done[beat()] === 100} />
              </div>
            )}
          </For>
          <Fold open={at(5)}>
            <Thing icon="doc" title="Запуск готов" note="три части собраны" />
          </Fold>
        </>
      )}
    </Story>
  );
}

/** Everyone who works at the moment, in one list. */
export function DeskStory() {
  const rows: readonly (readonly [Worker, string, readonly number[]])[] = [
    ['rox', 'Разбирает почту', [10, 35, 60, 85, 100]],
    ['claude', 'Правит страницу', [5, 20, 40, 55, 70]],
    ['codex', 'Ищет ошибку', [40, 55, 70, 90, 100]],
    ['cursor', 'Пишет тесты', [0, 10, 25, 40, 55]],
  ];
  return (
    <Story
      icon="agent"
      title="Сейчас работают"
      note="4 агента"
      beats={4}
      foot={<OwnRow />}
    >
      {(at, beat) => (
        <>
          <For each={rows}>
            {([id, doing, done]) => (
              <div
                class="rs-lane"
                ref={hint(() => ({
                  title: nameOf(id),
                  note: `${doing}, ${done[beat()]} %`,
                }))}
              >
                <Logo id={id} />
                <b>{nameOf(id)}</b>
                <span>
                  <small>{doing}</small>
                  <Bar
                    value={done[beat()] ?? 100}
                    tone={done[beat()] === 100 ? 'green' : 'blue'}
                  />
                </span>
                <Tick on={done[beat()] === 100} />
              </div>
            )}
          </For>
          <Fold open={at(4)}>
            <Thing icon="task" title="3 новые задачи" note="завёл агент Rox" />
          </Fold>
        </>
      )}
    </Story>
  );
}

/** The same question asked in a terminal. */
export function TerminalStory() {
  return (
    <Story beats={5} class="rs-terminal" foot={<OwnRow />}>
      {(at) => (
        <>
          <p>
            <s>$</s> <em>rox</em> «что мы обещали Северу?»{' '}
            <span class="rx-soon">Скоро</span>
          </p>
          <Fold open={at(1)}>
            <s>модель</s> бесплатная модель + harness Rox
          </Fold>
          <Fold open={at(2)}>
            <s>читаю</s> CRM, 14 писем, 2 звонка
          </Fold>
          <Fold open={at(3)}>
            <u>готово</u> выполнены 4 обещания из 5
          </Fold>
          <Fold open={at(4)}>
            <u>задача</u> Прислать расчёт, Олег, сегодня
          </Fold>
          <p>
            <s>$</s> <i class="rs-prompt" />
          </p>
        </>
      )}
    </Story>
  );
}

/** An answer whose every part names its source. */
export function SourcesStory() {
  const sources: readonly (readonly [SiteIconName, string, string, string])[] =
    [
      ['mail', 'Письмо Марка', 'правки до четверга,', 'запуск в 11:00'],
      ['chat', 'Канал «запуск»', 'решили, что', 'снимки выбирает Лена'],
      ['task', 'Задача Олега', 'до 15 января', 'обновить цены'],
    ];
  return (
    <Story beats={4} foot={<OwnRow />}>
      {(at) => (
        <>
          <For each={sources}>
            {([icon, from, text, found], index) => (
              <p
                class="rs-source"
                data-lit={at(index() + 1)}
                ref={hint({ icon, title: from, note: 'Источник ответа' })}
              >
                <SiteIcon name={icon} size={14} />
                <span>
                  <small>{from}</small> {text} <mark>{found}</mark>
                </span>
                <sup>{index() + 1}</sup>
              </p>
            )}
          </For>
          <div class="rs-answer">
            <AgentAvatar doing="Отвечает со ссылками" />
            <p>
              <b>Агент Rox</b>
              <Typed
                on={at(4)}
                text="Запуск в четверг в 11:00¹. Осталось выбрать снимки² и обновить цены³."
              />
            </p>
          </div>
        </>
      )}
    </Story>
  );
}

/** People and agents side by side; a task may go to any of them. */
export function TeamStory() {
  const team: readonly (readonly [Person | Worker, string])[] = [
    ['anna', 'план'],
    ['rox', 'письма и сводка'],
    ['lena', 'снимки'],
    ['claude', 'страница'],
    ['mark', 'договор'],
    ['codex', 'проверка'],
  ];
  const isPerson = (id: Person | Worker): id is Person =>
    id === 'anna' || id === 'lena' || id === 'mark' || id === 'oleg';
  const titles = { anna: 'Анна', lena: 'Лена', mark: 'Марк', oleg: 'Олег' };
  return (
    <Story
      icon="team"
      title="Подготовить запуск"
      note="кто что делает"
      beats={6}
      foot={<OwnRow />}
    >
      {(at) => (
        <div class="rs-members">
          <For each={team}>
            {([id, part], index) => {
              const name = isPerson(id) ? titles[id] : nameOf(id);
              return (
                <div
                  data-lit={at(index() + 1)}
                  ref={hint({ title: name, note: `Делает: ${part}` })}
                >
                  {isPerson(id) ? (
                    <Avatar person={id} doing={`делает: ${part}`} />
                  ) : (
                    <Logo id={id} />
                  )}
                  <b>{name}</b>
                  <small>{part}</small>
                </div>
              );
            }}
          </For>
        </div>
      )}
    </Story>
  );
}

/** The agent and harness overview. */
export function PassportStory() {
  const facts = [
    ['Видит', 'то, к чему у вас есть доступ'],
    ['Делает', 'документы, задачи, записи в CRM'],
    ['Экономит', '70%+ затрат на ИИ без потери качества'],
  ] as const;
  return (
    <Story beats={4} class="rs-passport" foot={<OwnRow />}>
      {(at) => (
        <>
          <div class="rs-passport-name">
            <p>
              <span>Агент Rox</span>
              <small>бесплатная модель · −70%+ harness</small>
            </p>
            <RoxAppIcon still size={84} />
          </div>
          <For each={facts}>
            {([name, value], index) => (
              <Fold open={at(index() + 1)}>
                <p
                  class="rs-fact"
                  ref={hint({ who: 'agent', title: name, note: value })}
                >
                  <small>{name}</small>
                  <span>{value}</span>
                </p>
              </Fold>
            )}
          </For>
        </>
      )}
    </Story>
  );
}

/** One request, two answers, and the visitor takes one. */
export function DuelStory() {
  const [mine, setMine] = createSignal<Worker>();
  const answers: readonly (readonly [Worker, string, string])[] = [
    [
      'rox',
      '«Запуск в четверг: что изменится для вас»',
      'дата взята из календаря',
    ],
    ['claude', '«Встречайте новую версию»', 'текст взят со страницы'],
  ];
  return (
    <Story beats={4} foot={<OwnRow />}>
      {(at) => {
        const best = () => mine() ?? (at(4) ? 'rox' : undefined);
        return (
          <>
            <Say who="anna" mine text="Придумай тему письма о запуске" />
            <div class="rs-duel">
              <For each={answers}>
                {([id, text, why], index) => (
                  <button
                    type="button"
                    aria-pressed={best() === id}
                    onClick={() => setMine(id)}
                    ref={hint({
                      title: `Ответ: ${nameOf(id)}`,
                      note: 'Нажмите, чтобы взять его',
                    })}
                  >
                    <span>
                      <Logo id={id} />
                      <b>{nameOf(id)}</b>
                    </span>
                    <Typed on={at(index() + 1)} text={text} />
                    <small>{why}</small>
                  </button>
                )}
              </For>
            </div>
            <Fold open={best() !== undefined}>
              <Thing
                icon="mail"
                title="Тема вставлена в письмо"
                note={nameOf(best() ?? 'rox')}
              />
            </Fold>
          </>
        );
      }}
    </Story>
  );
}

/** Data below, the model in the middle, agents above. */
export function LayersStory() {
  const layers: readonly {
    title: string;
    note: string;
    face: () => JSX.Element;
  }[] = [
    {
      title: 'Ваши агенты',
      note: 'те, к которым привыкли',
      face: () => (
        <For each={OWN_IDS}>{(id) => <OwnLogo id={id} size={22} />}</For>
      ),
    },
    {
      title: 'Harness и модель Rox',
      note: 'бесплатная модель · −70%+ к затратам',
      face: () => <>Rox AI</>,
    },
    {
      title: 'Ваши данные',
      note: 'почта, задачи, звонки',
      face: () => (
        <For each={['mail', 'task', 'doc', 'call', 'chat'] as const}>
          {(icon) => <SiteIcon name={icon} size={22} />}
        </For>
      ),
    },
  ];
  return (
    <Story beats={3} class="rs-layers" foot={<OwnRow />}>
      {(at) => (
        <For each={layers}>
          {(layer, index) => (
            <div
              class="rs-layer"
              style={{ '--i': index() }}
              data-on={at(3 - index())}
              ref={hint({ title: layer.title, note: layer.note })}
            >
              <span>{layer.face()}</span>
              <p>
                <b>{layer.title}</b>
                <small>{layer.note}</small>
              </p>
            </div>
          )}
        </For>
      )}
    </Story>
  );
}
