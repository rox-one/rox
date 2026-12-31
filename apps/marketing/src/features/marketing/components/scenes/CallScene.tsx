import Check from '@icon/system/regular/check.svg';
import Mic from '@icon/system/regular/microphone.svg';
import MicOff from '@icon/system/regular/microphone-slash.svg';
import Hang from '@icon/system/regular/phone-disconnect.svg';
import Screen from '@icon/system/regular/screencast.svg';
import Cam from '@icon/system/regular/video-camera.svg';
import CamOff from '@icon/system/regular/video-camera-slash.svg';
import { createSignal, For, Show } from 'solid-js';
import { OPEN } from '../../core/availability';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Avatar, Fold, PEOPLE, type Person, Pills } from './parts';

const TALK: readonly { who: Person; time: string; text: string }[] = [
  { who: 'anna', time: '15:01', text: 'Договор вернули с двумя правками.' },
  { who: 'mark', time: '15:02', text: 'Сроки поправлю сегодня.' },
  { who: 'lena', time: '15:03', text: 'Тогда запуск переносим на 14 января.' },
  { who: 'oleg', time: '15:04', text: 'Цены обновлю к пятнице.' },
];

const ROLES: Record<Person, string> = {
  anna: 'Продакт · вы',
  mark: 'Юрист',
  lena: 'Дизайн',
  oleg: 'Продажи',
};

const ACTION_ITEMS: readonly {
  title: string;
  owner: string;
  due: string;
  who: Person;
}[] = [
  {
    title: 'Поправить сроки договора',
    owner: '@Марк',
    due: 'сегодня',
    who: 'mark',
  },
  {
    title: 'Обновить прайс',
    owner: '@Олег',
    due: 'пятница',
    who: 'oleg',
  },
];

const GRID = Object.keys(PEOPLE) as Person[];

/** A drawn face in the camera: shoulders and a head on a soft background. */
function Camera() {
  return (
    <svg
      class="rs-camera"
      viewBox="0 0 120 80"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <circle cx="60" cy="31" r="14" />
      <path d="M27 88c0-22 15-34 33-34s33 12 33 34" />
    </svg>
  );
}

/** A video call with live online transcription, active speaker rings, and AI summary. */
export function CallScene() {
  const scene = createScene({
    steps: TALK.length + 3,
    rest: TALK.length + 1,
    interval: 1900,
  });
  const [layout, setLayout] = createSignal<'grid' | 'speaker'>('grid');
  const [mic, setMic] = createSignal(true);
  const [cam, setCam] = createSignal(true);
  const [screen, setScreen] = createSignal(false);
  const speaker = () => TALK[Math.min(scene.step(), TALK.length - 1)]!.who;
  const elapsed = () =>
    `14:${String(23 + Math.min(scene.step(), 5)).padStart(2, '0')}`;
  const isMuted = (person: Person) => person === 'anna' && !mic();
  const isStreaming = () => scene.step() < TALK.length;
  return (
    <div class="rs-panel rs-call" ref={scene.ref}>
      <div class="rs-call-video">
        <div class="rs-call-head">
          <span
            class="rs-call-meta rs-text"
            ref={hint({
              icon: 'call',
              title: 'Звонок «Запуск»',
              note: OPEN.callNotes
                ? 'Начат сегодня в 15:00 · запись и расшифровка онлайн'
                : 'Начат сегодня в 15:00',
              rows: [
                ['Начала', 'Анна'],
                ['Участники', 'Анна, Марк, Лена, Олег'],
              ],
            })}
          >
            <i class="rs-rec" aria-hidden="true" />
            <b>Запуск</b>
            <span class="rs-call-count">4 участника</span>
            <time class="rs-call-timer" aria-label="Длительность звонка">
              {elapsed()}
            </time>
          </span>
          <Pills
            label="Раскладка звонка"
            options={[
              {
                id: 'grid',
                title: 'Сетка',
                about: 'Все участники одного размера',
              },
              { id: 'speaker', title: 'Докладчик', about: 'Говорящий крупно' },
            ]}
            value={layout()}
            onPick={setLayout}
          />
        </div>
        <div
          class="rs-call-grid"
          data-layout={screen() ? 'speaker' : layout()}
          data-screen={screen()}
          style={{ '--seats': screen() ? GRID.length : GRID.length - 1 }}
        >
          <Show when={screen()}>
            <div
              class="rs-call-screen"
              role="img"
              aria-label="Показ экрана: План запуска Q1"
              ref={hint({
                icon: 'doc',
                title: 'Показ экрана',
                note: 'Анна показывает документ «План запуска Q1»',
              })}
            >
              <div class="rs-call-screen-bar">
                <i class="rs-rec" aria-hidden="true" />
                <span>Экран · Анна — План запуска Q1</span>
              </div>
              <div class="rs-call-screen-doc" aria-hidden="true">
                <strong />
                <span />
                <span />
                <div class="rs-call-screen-grid">
                  <b />
                  <b />
                  <b />
                </div>
                <span />
              </div>
            </div>
          </Show>
          <For each={GRID}>
            {(person, place) => {
              const speaking = () => speaker() === person && !isMuted(person);
              /** The strip closes up behind whoever is in the large picture. */
              const seat = () =>
                !screen() && place() > GRID.indexOf(speaker())
                  ? place() - 1
                  : place();
              return (
                <div
                  class="rs-cam"
                  style={{ '--seat': seat() }}
                  data-tone={PEOPLE[person].tone}
                  data-speaks={speaker() === person}
                  data-active={speaking()}
                  data-off={person === 'anna' && !cam()}
                  ref={hint(() => ({
                    who: person,
                    title: PEOPLE[person].name,
                    online: true,
                    note: `${ROLES[person]} · ${speaking() ? 'говорит сейчас' : 'слушает'}`,
                    rows: [
                      ['Микрофон', !isMuted(person) ? 'включён' : 'выключен'],
                      [
                        'Камера',
                        person !== 'anna' || cam() ? 'включена' : 'выключена',
                      ],
                      ['В звонке', 'с 15:00'],
                    ],
                  }))}
                >
                  <Camera />
                  <Show when={speaking()}>
                    <span class="rs-cam-live" aria-hidden="true">
                      Говорит
                    </span>
                  </Show>
                  <div class="rs-cam-badge">
                    <div class="rs-cam-id">
                      <b>{PEOPLE[person].name}</b>
                      <small>{ROLES[person]}</small>
                    </div>
                    <Show
                      when={!isMuted(person)}
                      fallback={
                        <MicOff
                          class="rs-cam-muted"
                          width="12"
                          height="12"
                          aria-hidden="true"
                        />
                      }
                    >
                      <span
                        class="rs-wave"
                        data-active={speaking()}
                        aria-hidden="true"
                      >
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </Show>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
        <div class="rs-call-bar">
          <button
            type="button"
            aria-pressed={mic()}
            aria-label="Микрофон"
            onClick={() => setMic(!mic())}
            ref={hint(() =>
              mic() ? 'Выключить микрофон' : 'Включить микрофон'
            )}
          >
            <Show when={mic()} fallback={<MicOff width="15" height="15" />}>
              <Mic width="15" height="15" />
            </Show>
          </button>
          <button
            type="button"
            aria-pressed={cam()}
            aria-label="Камера"
            onClick={() => setCam(!cam())}
            ref={hint(() => (cam() ? 'Выключить камеру' : 'Включить камеру'))}
          >
            <Show when={cam()} fallback={<CamOff width="15" height="15" />}>
              <Cam width="15" height="15" />
            </Show>
          </button>
          <button
            type="button"
            class="rs-call-share"
            aria-pressed={screen()}
            aria-label="Показ экрана"
            onClick={() => setScreen(!screen())}
            ref={hint(() =>
              screen() ? 'Остановить показ экрана' : 'Показать экран'
            )}
          >
            <Screen width="15" height="15" />
          </button>
          <span class="rs-call-end" ref={hint('Выйти из звонка')}>
            <Hang width="15" height="15" aria-hidden="true" />
          </span>
        </div>
      </div>
      <div class="rs-call-text">
        <div class="rs-call-tx-head">
          <span>{OPEN.callNotes ? 'Онлайн-расшифровка' : 'Расшифровка'}</span>
          <Show
            when={OPEN.callNotes}
            fallback={
              OPEN.callTranscript ? (
                <small>после звонка</small>
              ) : (
                <span class="rx-soon">Скоро</span>
              )
            }
          >
            <span
              class="rs-live-pill"
              aria-label="Живая расшифровка на русском"
            >
              <i class="rs-rec" aria-hidden="true" />
              LIVE · RU
            </span>
          </Show>
        </div>
        <For each={TALK}>
          {(line, index) => (
            <Fold open={scene.step() >= index()}>
              <div
                class="rs-line rs-text"
                data-active={scene.step() === index()}
                ref={hint({
                  who: line.who,
                  title: PEOPLE[line.who].name,
                  note: `${ROLES[line.who]} · ${line.time}`,
                })}
              >
                <Avatar person={line.who} doing="в звонке" />
                <div class="rs-line-body">
                  <div class="rs-line-meta">
                    <b>{PEOPLE[line.who].name}</b>
                    <time>{line.time}</time>
                  </div>
                  <p>
                    {line.text}
                    <Show when={scene.step() === index() && isStreaming()}>
                      <i class="rs-cursor" aria-hidden="true" />
                    </Show>
                  </p>
                </div>
              </div>
            </Fold>
          )}
        </For>
        <Fold open={scene.step() >= TALK.length} class="rs-call-summary-fold">
          <div
            class="rs-call-summary"
            ref={hint({
              who: 'agent',
              title: 'Агент Rox',
              note: OPEN.callNotes
                ? 'Обновил сводку и задачи в 15:05'
                : 'Итоги звонков скоро появятся',
              rows: [
                ['Решение', 'Запуск → 14 января'],
                ['Задачи', 'сроки: Марк, цены: Олег'],
              ],
            })}
          >
            <div class="rs-summary-head">
              <AgentAvatar doing="Ведёт итоги звонка" />
              <div>
                <b>ИИ-итоги</b>
                <small>
                  {OPEN.callNotes
                    ? 'Обновляется онлайн · 15:05'
                    : 'Запуск, 15:05'}
                </small>
              </div>
              <Show when={!OPEN.callNotes}>
                <span class="rx-soon">Скоро</span>
              </Show>
            </div>
            <div class="rs-summary-decision">
              <small>Решение</small>
              <span>Запуск → 14 января</span>
            </div>
            <ul class="rs-summary-tasks">
              <For each={ACTION_ITEMS}>
                {(item) => (
                  <li>
                    <span class="rs-summary-check" aria-hidden="true">
                      <Check width="10" height="10" />
                    </span>
                    <span class="rs-summary-task-text">
                      {item.title} ·{' '}
                      <span
                        class="rs-summary-owner"
                        data-tone={PEOPLE[item.who].tone}
                      >
                        {item.owner}
                      </span>{' '}
                      · <small>{item.due}</small>
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Fold>
      </div>
    </div>
  );
}
