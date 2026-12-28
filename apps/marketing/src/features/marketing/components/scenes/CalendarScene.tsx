import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Pills } from './parts';

const SLOTS = [
  { id: '12', title: '12:00', about: 'Записаться на 12:00' },
  { id: '14', title: '14:00', about: 'Записаться на 14:00' },
  { id: '15', title: '15:00', about: 'Записаться на 15:00' },
] as const;
const HOURS = [11, 12, 13, 14, 15, 16] as const;
const FIRST_HOUR = HOURS[0];
const BUSY: readonly {
  title: string;
  at: number;
  long: number;
  tone: string;
  rows: readonly (readonly [string, string])[];
}[] = [
  {
    title: 'Планёрка',
    at: 11,
    long: 1,
    tone: 'blue',
    rows: [
      ['Участники', 'Анна, Марк, Лена'],
      ['Место', 'звонок в Rox'],
      ['Повтор', 'понедельник, четверг'],
    ],
  },
  {
    title: 'Обед',
    at: 13,
    long: 1,
    tone: 'gray',
    rows: [['Занятость', 'время закрыто для записи']],
  },
];

/** A guest picks a free time, and the meeting lands in the calendar. */
export function CalendarScene() {
  const scene = createScene({ steps: SLOTS.length, rest: 1, interval: 2300 });
  const slot = () => SLOTS[scene.step()] ?? SLOTS[1];
  const place = (hour: number, long = 1) => ({
    top: `calc(${hour - FIRST_HOUR} * var(--rs-hour))`,
    height: `calc(${long} * var(--rs-hour) - 3px)`,
  });
  return (
    <div class="rs-panel rs-calendar" ref={scene.ref}>
      <p class="rs-head">
        <span
          class="rs-title rs-text"
          ref={hint({
            icon: 'calendar',
            title: 'Четверг, 14 января',
            note: 'Две встречи и обед, для записи открыты три часа',
          })}
        >
          <SiteIcon name="calendar" size={14} />
          Четверг, 14 января
        </span>
      </p>
      <Pills
        label="Свободное время"
        options={SLOTS}
        value={slot().id}
        onPick={(id) => scene.go(SLOTS.findIndex((item) => item.id === id))}
      />
      <div class="rs-day">
        <For each={HOURS}>{(hour) => <span>{hour}:00</span>}</For>
        <div>
          <For each={BUSY}>
            {(event) => (
              <p
                data-tone={event.tone}
                style={place(event.at, event.long)}
                ref={hint({
                  icon: 'calendar',
                  title: event.title,
                  note: `${event.at}:00–${event.at + event.long}:00`,
                  rows: event.rows,
                })}
              >
                {event.title}
              </p>
            )}
          </For>
          <p
            class="rs-booked"
            data-tone="green"
            style={place(+slot().id)}
            ref={hint(() => ({
              icon: 'calendar',
              title: 'Встреча с гостем',
              note: `${slot().title}–${+slot().id + 1}:00`,
              rows: [
                ['Записался', 'гость по ссылке'],
                ['Участники', 'вы и гость'],
              ],
            }))}
          >
            Встреча с гостем
          </p>
        </div>
      </div>
    </div>
  );
}
