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

const TALK: readonly { who: Person; text: string }[] = [
  { who: 'anna', text: 'Договор вернули с двумя правками.' },
  { who: 'mark', text: 'Сроки поправлю сегодня.' },
  { who: 'lena', text: 'Тогда запуск переносим на 14 января.' },
  { who: 'oleg', text: 'Цены обновлю к пятнице.' },
];
const GRID = Object.keys(PEOPLE) as Person[];

/** A drawn face in the camera: shoulders and a head on a soft background. */
function Camera(props: { person: Person }) {
  return (
    <svg
      class="rs-camera"
      viewBox="0 0 120 80"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <circle cx="60" cy="34" r="15" />
      <path d="M26 92c0-24 15-36 34-36s34 12 34 36" />
    </svg>
  );
}

/** A video call whose transcript is written while people talk. */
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
  return (
    <div class="rs-panel rs-call" ref={scene.ref}>
      <div class="rs-call-video">
        <div class="rs-call-head">
          <span
            class="rs-text"
            ref={hint({
              icon: 'call',
              title: 'Звонок «Запуск»',
              note: 'Начат сегодня в 15:00',
              rows: [
                ['Начала', 'Анна'],
                ['Участники', 'Анна, Марк, Лена, Олег'],
              ],
            })}
          >
            <i class="rs-rec" />
            Запуск, 4 участника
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
        <div class="rs-call-grid" data-layout={layout()}>
          <For each={GRID}>
            {(person) => (
              <div
                class="rs-cam"
                data-tone={PEOPLE[person].tone}
                data-speaks={speaker() === person}
                data-off={person === 'anna' && !cam()}
                ref={hint(() => ({
                  who: person,
                  title: PEOPLE[person].name,
                  online: true,
                  note: speaker() === person ? 'Говорит сейчас' : 'Слушает',
                  rows: [
                    [
                      'Микрофон',
                      person !== 'anna' || mic() ? 'включён' : 'выключен',
                    ],
                    [
                      'Камера',
                      person !== 'anna' || cam() ? 'включена' : 'выключена',
                    ],
                    ['В звонке', 'с 15:00'],
                  ],
                }))}
              >
                <Camera person={person} />
                <span>
                  {PEOPLE[person].name}
                  <Show
                    when={person !== 'anna' || mic()}
                    fallback={
                      <MicOff width="11" height="11" aria-hidden="true" />
                    }
                  >
                    <span class="rs-wave" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </Show>
                </span>
              </div>
            )}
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
        <p>
          Расшифровка идёт{' '}
          <Show when={!OPEN.callNotes}>
            <span class="rx-soon">Скоро</span>
          </Show>
        </p>
        <For each={TALK}>
          {(line, index) => (
            <Fold open={scene.step() >= index()}>
              <div
                class="rs-line rs-text"
                ref={hint({
                  who: line.who,
                  title: PEOPLE[line.who].name,
                  note: `Реплика в 15:0${index() + 1}, минута ${index() + 1}`,
                })}
              >
                <Avatar person={line.who} doing="в звонке" />
                <span>
                  <b>{PEOPLE[line.who].name}</b> {line.text}
                </span>
              </div>
            </Fold>
          )}
        </For>
        <Fold open={scene.step() >= TALK.length}>
          <div
            class="rs-line rs-line-agent"
            ref={hint({
              who: 'agent',
              title: 'Агент',
              note: 'Записал в 15:05',
              rows: [['Задачи', 'сроки: Марк, цены: Олег']],
            })}
          >
            <AgentAvatar doing="Слушает звонок" />
            <span>
              Слышу расшифровку. Записал две задачи: сроки на Марка, цены на
              Олега.
            </span>
          </div>
        </Fold>
      </div>
    </div>
  );
}
