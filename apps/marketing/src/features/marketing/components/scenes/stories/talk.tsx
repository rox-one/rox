import { createSignal, For, Show } from 'solid-js';
import { SiteIcon } from '../../SiteIcon';
import { CONTRACT_MAIL } from '../contract';
import { hint } from '../hint';
import { Avatar, Fold, PEOPLE, type Person, Tick } from '../parts';
import {
  Bar,
  Face,
  Line,
  nameOf,
  Press,
  Say,
  Step,
  Story,
  Tag,
  Thing,
  Typed,
} from './kit';

/* ---- Mail ---- */

/** One phrase becomes a letter; the person sends it. */
export function DraftStory() {
  return (
    <Story icon="mail" title="Ответ «Северу»" note="демо" beats={4} rest={3}>
      {(at, _beat, go) => (
        <>
          <Line
            icon="mail"
            title="Сколько стоит внедрение?"
            note="Север, 9:51"
          />
          <Say who="anna" mine text="Скажи, что расчёт пришлю до пятницы" />
          <div class="rs-letter">
            <Typed
              on={at(1)}
              text="Здравствуйте! Спасибо за вопрос. Расчёт на двадцать человек пришлю до пятницы."
            />
            <Typed
              on={at(2)}
              text="Если нужно раньше, напишите, и я потороплюсь. Анна"
            />
          </div>
          <div class="rs-actions">
            <Press
              on={at(4)}
              text={at(4) ? 'Вернуть в черновики' : 'Одобрить'}
              onPress={() => go(at(4) ? 3 : 4)}
            />
            <small role="status">
              {at(4) ? 'Одобрено' : 'Черновик ИИ'} · письмо не отправлено
            </small>
          </div>
        </>
      )}
    </Story>
  );
}

/** Letters of people on one side, everything else on the other. */
export function FocusStory() {
  const letters = [
    [CONTRACT_MAIL.from, CONTRACT_MAIL.title, true],
    ['Рассылка', 'Скидки недели', false],
    ['Север', 'Сколько стоит внедрение?', true],
    ['Магазин', 'Ваш чек', false],
    ['Анна', 'Созвон в 15:00', true],
    ['Сервис', 'Обновились условия', false],
  ] as const;
  const Side = (props: { main: boolean; at: (beat: number) => boolean }) => (
    <div>
      <p class="rs-side-title">
        <b>{props.main ? 'Важное' : 'Остальное'}</b>
        <small>{props.main ? 'пишут люди' : 'рассылки и реклама'}</small>
      </p>
      <For each={letters}>
        {([from, title, main], index) => (
          <Show when={main === props.main}>
            <Fold open={props.at(Math.floor(index() / 2) + 1)}>
              <Line icon="mail" title={from} note={title} />
            </Fold>
          </Show>
        )}
      </For>
    </div>
  );
  return (
    <Story icon="mail" title="Входящие" note="разложены сами" beats={4}>
      {(at) => (
        <div class="rs-two">
          <Side main at={at} />
          <Side main={false} at={at} />
        </div>
      )}
    </Story>
  );
}

/** A letter goes away until tomorrow and comes back, unless it is answered. */
export function LaterStory() {
  const times = ['Сегодня вечером', 'Завтра в 9:00', 'В понедельник'];
  return (
    <Story icon="mail" title="Напомнить позже" beats={4}>
      {(at) => (
        <>
          <Line icon="mail" title="Счёт за декабрь" note="Лена, 9:10" />
          <div class="rs-choices">
            <For each={times}>
              {(time, index) => (
                <span
                  data-lit={at(1) && index() === 1}
                  ref={hint(`Напомнить: ${time.toLowerCase()}`)}
                >
                  {time}
                </span>
              )}
            </For>
          </div>
          <Fold open={at(2)}>
            <Line icon="mail" title="Письмо отложено" note="до завтра, 9:00" />
          </Fold>
          <Fold open={at(3)}>
            <Say who="lena" text="Счёт уже оплатили, спасибо!" />
          </Fold>
          <Step on={at(4)} done={at(4)}>
            Лена ответила раньше, напоминание снято
          </Step>
        </>
      )}
    </Story>
  );
}

/* ---- Chats ---- */

/** Somebody calls the agent in a thread and gets what was decided. */
export function RecapStory() {
  return (
    <Story icon="chat" title="запуск" note="ветка, 24 ответа" beats={6}>
      {(at) => (
        <div class="rs-two">
          <div>
            <Say
              who="mark"
              text="Цены меняем вместе со страницей или раньше?"
            />
            <Say who="lena" text="Вместе. Снимки пришлю сегодня" />
            <Say who="oleg" text="Тогда обновлю таблицу до среды" />
            <Fold open={at(1)}>
              <Say
                who="anna"
                text={
                  <>
                    <b class="rs-mention">@Rox</b> подведи итог
                  </>
                }
              />
            </Fold>
          </div>
          <div class="rs-card-quiet">
            <p class="rs-side-title">
              <Face who="agent" doing="Подводит итог ветки" />
              <b>Решили в этой ветке</b>
            </p>
            <Step on={at(2)} done={at(3)}>
              Цены меняются вместе со страницей
            </Step>
            <Step on={at(3)} done={at(4)}>
              Снимки сегодня присылает Лена
            </Step>
            <Step on={at(4)} done={at(5)}>
              Олег обновит таблицу до среды
            </Step>
            <Fold open={at(6)}>
              <Thing icon="task" title="Обновить цены" note="Олег, до среды" />
            </Fold>
          </div>
        </div>
      )}
    </Story>
  );
}

/** Mentioning a document in a channel lets the channel open it. */
export function AccessStory() {
  const people = ['anna', 'mark', 'lena', 'oleg'] as const;
  return (
    <Story icon="chat" title="договоры" note="4 участника" beats={5}>
      {(at) => (
        <div class="rs-two">
          <div>
            <Say
              who="mark"
              text={
                <>
                  Собрал всё сюда: <b class="rs-mention">Договор, версия 3</b>
                </>
              }
            />
            <Fold open={at(1)}>
              <Say
                who="agent"
                text="Участники канала теперь откроют документ"
              />
            </Fold>
            <Fold open={at(5)}>
              <Say who="lena" text="Открыла, читаю" />
            </Fold>
          </div>
          <div class="rs-card-quiet">
            <p class="rs-side-title">
              <SiteIcon name="doc" size={14} />
              <b>Договор, версия 3</b>
            </p>
            <For each={people}>
              {(person, index) => (
                <Line
                  who={person}
                  title={PEOPLE[person].name}
                  lit={at(index() + 1)}
                >
                  <Tag
                    tone={at(index() + 1) ? 'green' : 'gray'}
                    text={
                      person === 'mark'
                        ? 'владелец'
                        : at(index() + 1)
                          ? 'может открыть'
                          : 'нет доступа'
                    }
                  />
                </Line>
              )}
            </For>
          </div>
        </div>
      )}
    </Story>
  );
}

/** A poll in a channel; the visitor's press counts, too. */
export function PollStory() {
  const [mine, setMine] = createSignal<number>();
  const options: readonly {
    title: string;
    who: readonly Person[];
    from: number;
  }[] = [
    { title: 'Четверг, 11:00', who: ['mark', 'lena', 'oleg'], from: 1 },
    { title: 'Пятница, 10:00', who: ['anna'], from: 3 },
    { title: 'Следующая неделя', who: [], from: 9 },
  ];
  return (
    <Story icon="chat" title="запуск" note="опрос" beats={5}>
      {(at) => (
        <div class="rs-poll">
          <Say who="anna" text="Когда публикуем новую страницу?" />
          <For each={options}>
            {(option, index) => {
              const votes = () =>
                option.who.filter((_, place) => at(option.from + place))
                  .length + (mine() === index() ? 1 : 0);
              return (
                <button
                  type="button"
                  aria-pressed={mine() === index()}
                  onClick={() =>
                    setMine((now) => (now === index() ? undefined : index()))
                  }
                  ref={hint(() => ({
                    title: option.title,
                    note: `Голосов: ${votes()}. Нажмите, чтобы проголосовать`,
                  }))}
                >
                  <b>{option.title}</b>
                  <span class="rs-stack">
                    <For each={option.who}>
                      {(person, place) => (
                        <Show when={at(option.from + place())}>
                          <Avatar person={person} doing="проголосовал" />
                        </Show>
                      )}
                    </For>
                  </span>
                  <small>{votes()}</small>
                  <Bar value={votes() * 20} />
                </button>
              );
            }}
          </For>
        </div>
      )}
    </Story>
  );
}

/* ---- Calls ---- */

/** A guest opens a link, writes a name and is in the call. */
export function GuestStory() {
  return (
    <Story icon="call" title="Показ для клиента" note="демо" beats={5} rest={2}>
      {(at, _beat, go) => (
        <div class="rs-two">
          <div class="rs-card-quiet">
            <p class="rs-side-title">
              <b>Войти в звонок</b>
              <small>без аккаунта</small>
            </p>
            <p class="rs-input">
              <Typed on={at(1)} text="Ирина Павлова" />
            </p>
            <Press
              on={at(4)}
              text={at(4) ? 'Выйти' : 'Войти'}
              onPress={() => go(at(4) ? 2 : 5)}
            />
            <small role="status">
              {at(4) ? 'Ирина в демо-звонке' : 'Пример звонка'} · без камеры и
              микрофона
            </small>
          </div>
          <div class="rs-guests">
            <For each={['anna', 'mark'] as const}>
              {(person) => (
                <span data-tone={PEOPLE[person].tone}>
                  <Avatar person={person} doing="в звонке" />
                  <small>{nameOf(person)}</small>
                </span>
              )}
            </For>
            <span
              data-tone="orange"
              data-on={at(4)}
              aria-hidden={!at(4)}
              ref={hint({ title: 'Ирина', note: 'Гость, вошла по ссылке' })}
            >
              <i class="rs-avatar" data-tone="orange">
                И
              </i>
              <small>Ирина</small>
            </span>
          </div>
        </div>
      )}
    </Story>
  );
}

/** One person shows the screen, the others stay beside it. */
export function ScreenStory() {
  const values = [38, 52, 47, 68, 84];
  return (
    <Story icon="call" title="Планёрка" note="Олег показывает экран" beats={5}>
      {(at) => (
        <div class="rs-screen">
          <div
            class="rs-columns"
            ref={hint({
              who: 'oleg',
              title: 'Экран Олега',
              note: 'Видят все участники звонка',
            })}
          >
            <For each={values}>
              {(value, index) => (
                <i
                  style={{
                    transform: `scaleY(${at(index() + 1) ? value / 100 : 0.06})`,
                  }}
                />
              )}
            </For>
          </div>
          <div class="rs-guests">
            <For each={['oleg', 'anna', 'lena'] as const}>
              {(person) => (
                <span data-tone={PEOPLE[person].tone} data-on>
                  <Avatar person={person} doing="в звонке" />
                  <small>{nameOf(person)}</small>
                </span>
              )}
            </For>
          </div>
        </div>
      )}
    </Story>
  );
}

/* ---- Drive ---- */

/** Everyone in a folder has a role, and a role can be changed. */
export function RolesStory() {
  return (
    <Story icon="drive" title="Договоры" note="кому открыта папка" beats={3}>
      {(at) => (
        <>
          <Line who="mark" title="Марк">
            <Tag tone="violet" text="владелец" />
          </Line>
          <Line who="anna" title="Анна">
            <Tag tone="blue" text="редактор" />
          </Line>
          <Line who="lena" title="Лена" lit={at(1)}>
            <Tag
              tone={at(1) ? 'blue' : 'gray'}
              text={at(1) ? 'комментатор' : 'читатель'}
            />
          </Line>
          <Fold open={at(2)}>
            <Line who="oleg" title="Олег" lit>
              <Tag tone="gray" text="читатель" />
            </Line>
          </Fold>
          <Step on={at(3)} done={at(3)}>
            Роли действуют на все файлы папки
          </Step>
        </>
      )}
    </Story>
  );
}

/** A file sent to a channel is in Drive already. */
export function AttachmentStory() {
  return (
    <Story icon="drive" title="Недавние" note="файлы из чатов" beats={4}>
      {(at) => (
        <>
          <Say
            who="lena"
            text={
              <>
                Готовая обложка: <b class="rs-mention">Обложка.png</b>
              </>
            }
          />
          <div class="rs-drop" data-on={at(1)} aria-hidden="true">
            <i />
          </div>
          <Line icon="drive" title="Обложка.png" note="2,1 МБ" lit={at(2)}>
            <Tick on={at(2)} />
          </Line>
          <Fold open={at(3)}>
            <Line icon="chat" title="Канал «запуск»" note="откуда файл" />
          </Fold>
          <Fold open={at(4)}>
            <Line icon="doc" title="Открыт на месте" note="без скачивания" />
          </Fold>
        </>
      )}
    </Story>
  );
}

/* ---- Calendar ---- */

/** The agent compares calendars and finds an hour that suits everyone. */
export function CommonHourStory() {
  const days: readonly (readonly [
    Person,
    readonly (readonly [number, number])[],
  ])[] = [
    [
      'anna',
      [
        [0, 28],
        [62, 20],
      ],
    ],
    [
      'mark',
      [
        [14, 24],
        [70, 30],
      ],
    ],
    [
      'lena',
      [
        [0, 18],
        [30, 12],
        [64, 16],
      ],
    ],
  ];
  return (
    <Story icon="calendar" title="Когда свободны все" beats={5}>
      {(at) => (
        <>
          <Say who="anna" mine text="Найди час для трёх человек сегодня" />
          <div class="rs-days">
            <For each={days}>
              {([person, busy], index) => (
                <div data-on={at(index() + 1)}>
                  <Avatar person={person} doing="занятость видна" />
                  <p>
                    <For each={busy}>
                      {([from, size]) => (
                        <i
                          data-tone={PEOPLE[person].tone}
                          style={{ left: `${from}%`, width: `${size}%` }}
                          ref={hint({
                            who: person,
                            title: nameOf(person),
                            note: 'В это время занят календарь',
                          })}
                        />
                      )}
                    </For>
                  </p>
                </div>
              )}
            </For>
            <b data-on={at(4)} />
          </div>
          <Fold open={at(5)}>
            <Thing
              icon="calendar"
              title="Встреча"
              note="13:00, свободны трое"
            />
          </Fold>
        </>
      )}
    </Story>
  );
}

/** A guest picks free time on an open page. */
export function BookingStory() {
  const [mine, setMine] = createSignal<string>();
  const times = ['10:00', '11:30', '13:00', '14:30', '16:00', '17:30'];
  return (
    <Story icon="calendar" title="Показ Rox" note="30 минут" beats={4}>
      {(at) => {
        const picked = () => mine() ?? (at(2) ? '14:30' : undefined);
        return (
          <>
            <p class="rs-side-title">
              <Avatar person="anna" doing="ждёт гостя" />
              <b>Выберите время</b>
              <small>четверг, 14 января</small>
            </p>
            <div class="rs-times">
              <For each={times}>
                {(time) => (
                  <button
                    type="button"
                    aria-pressed={picked() === time}
                    onClick={() => setMine(time)}
                    ref={hint(`Записаться на ${time}`)}
                  >
                    {time}
                  </button>
                )}
              </For>
            </div>
            <Fold open={at(3) || mine() !== undefined}>
              <Thing
                icon="calendar"
                title={`Ирина, ${picked() ?? '14:30'}`}
                note="уже в календаре"
              />
            </Fold>
            <Step on={at(4)} done={at(4)}>
              Ссылка на звонок внутри встречи
            </Step>
          </>
        );
      }}
    </Story>
  );
}
