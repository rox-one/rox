import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { AgentAvatar, Avatar, Fold, Pills } from './parts';

const DAYS = ['Пн 11', 'Вт 12', 'Ср 13', 'Чт 14', 'Пт 15'] as const;
const HOURS = [10, 11, 12, 13, 14, 15] as const;
const FIRST_HOUR = HOURS[0];
const EVENTS: readonly {
  title: string;
  day: number;
  at: number;
  long: number;
  tone: string;
}[] = [
  { title: 'Планёрка', day: 0, at: 10, long: 1, tone: 'blue' },
  { title: 'Показ', day: 1, at: 13, long: 2, tone: 'violet' },
  { title: 'Интервью', day: 2, at: 11, long: 1, tone: 'orange' },
  { title: 'Планёрка', day: 3, at: 11, long: 1, tone: 'blue' },
  { title: 'Обзор', day: 4, at: 14, long: 1.5, tone: 'violet' },
];
const VIEWS = [
  { id: 'week', title: 'Встречи', about: 'Неделя команды' },
  { id: 'task', title: 'Задача', about: 'Задача занимает час в календаре' },
  {
    id: 'free',
    title: 'Общее время',
    about: 'Агент ищет час, свободный у всех',
  },
] as const;

const clock = (hour: number) => `${Math.floor(hour)}:${hour % 1 ? '30' : '00'}`;

/** A task takes an hour of the week, and an agent finds one for everybody. */
export function WeekScene() {
  const scene = createScene({ steps: 3, rest: 2, interval: 2400 });
  const view = () => VIEWS[scene.step()] ?? VIEWS[0];
  const place = (day: number, at: number, long: number) => ({
    left: `${day * 20}%`,
    top: `calc(${at - FIRST_HOUR} * var(--rs-hour))`,
    height: `calc(${long} * var(--rs-hour) - 3px)`,
  });
  return (
    <div class="rs-panel rs-week" ref={scene.ref}>
      <div class="rs-head">
        <SiteIcon name="calendar" size={14} />
        Январь
        <Pills
          label="Что показать на неделе"
          options={VIEWS}
          value={view().id}
          onPick={(id) => scene.go(VIEWS.findIndex((item) => item.id === id))}
        />
      </div>
      <p class="rs-week-days">
        <For each={DAYS}>{(day) => <span>{day}</span>}</For>
      </p>
      <div class="rs-week-grid">
        <For each={HOURS}>{(hour) => <span>{hour}:00</span>}</For>
        <div>
          <For each={EVENTS}>
            {(event) => (
              <p
                data-tone={event.tone}
                ref={hint({
                  icon: 'calendar',
                  title: event.title,
                  note: `${DAYS[event.day]} января, ${clock(event.at)}–${clock(event.at + event.long)}`,
                  rows: [['Участники', 'Анна, Марк, Лена']],
                })}
                style={place(event.day, event.at, event.long)}
              >
                {event.title}
              </p>
            )}
          </For>
          <p
            class="rs-week-task"
            ref={hint({
              icon: 'task',
              title: 'Обновить цены в таблице',
              note: 'Задача в календаре, Ср 13 января, 13:00–14:00',
              rows: [['Исполнитель', 'Олег']],
            })}
            data-tone="green"
            data-on={scene.step() > 0}
            style={place(scene.step() > 0 ? 2 : 3, 13, 1)}
          >
            Цены
          </p>
          <p
            class="rs-week-free"
            ref={hint({
              icon: 'calendar',
              title: 'Все свободны',
              note: 'Чт 14 января, 12:00–13:00',
              rows: [['Кто', 'Анна, Марк, Лена']],
            })}
            data-tone="blue"
            data-on={scene.step() === 2}
            style={place(3, 12, 1)}
          >
            Все свободны
          </p>
        </div>
      </div>
      <Fold open={scene.step() === 2}>
        <div class="rs-week-answer">
          <AgentAvatar doing="Сверил три календаря" />
          <p>Четверг, 12:00: в это время свободны все трое</p>
          <span class="rs-stack">
            <Avatar person="anna" doing="свободна в 12:00" />
            <Avatar person="mark" doing="свободен в 12:00" />
            <Avatar person="lena" doing="свободна в 12:00" />
          </span>
        </div>
      </Fold>
    </div>
  );
}
