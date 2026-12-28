import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Fold, Pills, Tick } from './parts';

const SIZES = [
  { id: '2', title: '1–4', about: 'Выбрать: от 1 до 4 человек' },
  { id: '7', title: '5–10', about: 'Выбрать: от 5 до 10 человек' },
  { id: '14', title: 'Больше 10', about: 'Выбрать: больше 10 человек' },
] as const;

const ANSWERS = [
  { name: 'Мария', size: '5–10', day: '12 янв.' },
  { name: 'Игорь', size: '1–4', day: '13 янв.' },
] as const;

/** For every answer: it is being picked, sent, and has become a record. */
const PHASES = 3;

/** An answer to a form turns into a row of its database. */
export function FormScene() {
  const scene = createScene({
    steps: SIZES.length * PHASES,
    rest: PHASES + 2,
    interval: 1300,
  });
  const size = () => SIZES[Math.floor(scene.step() / PHASES)] ?? SIZES[1];
  const phase = () => scene.step() % PHASES;
  const pick = (id: string, next: number) =>
    scene.go(SIZES.findIndex((item) => item.id === id) * PHASES + next);
  return (
    <div class="rs-panel rs-form" ref={scene.ref}>
      <div>
        <p class="rs-head">
          <span
            class="rs-title rs-text"
            ref={hint({
              icon: 'form',
              title: 'Заявка на показ',
              note: 'Форма открыта по ссылке',
              rows: [
                ['Вопросов', '2'],
                ['Ответы', 'в базе «Ответы»'],
              ],
            })}
          >
            <SiteIcon name="form" size={14} />
            Заявка на показ
          </span>
        </p>
        <h4>Как вас зовут?</h4>
        <p
          class="rs-field"
          ref={hint({ title: 'Короткий ответ', note: 'Обязательный вопрос' })}
        >
          Павел
        </p>
        <h4>Сколько человек в команде?</h4>
        <Pills
          label="Сколько человек в команде"
          options={SIZES}
          value={size().id}
          onPick={(id) => pick(id, 0)}
        />
        <button
          type="button"
          class="rs-send"
          onClick={() => pick(size().id, 2)}
          data-done={phase() > 0}
          ref={hint(() =>
            phase() > 0 ? 'Ответ уже в базе' : 'Отправить ответ в базу'
          )}
        >
          <Tick on={phase() > 0} />
          {phase() > 0 ? 'Отправлено' : 'Отправить'}
        </button>
      </div>
      <div class="rs-form-base">
        <p class="rs-head">
          <span
            class="rs-title rs-text"
            ref={hint({
              icon: 'database',
              title: 'База «Ответы»',
              note: 'Каждый ответ формы становится записью',
            })}
          >
            <SiteIcon name="database" size={14} />
            Ответы
          </span>
        </p>
        <p class="rs-row rs-row-head">
          <span>Имя</span>
          <span>Команда</span>
          <span>Дата</span>
        </p>
        <For each={ANSWERS}>
          {(row) => (
            <p
              class="rs-row"
              ref={hint({
                icon: 'form',
                title: row.name,
                note: `Ответ получен ${row.day}`,
                rows: [
                  ['Команда', row.size],
                  ['Источник', 'форма «Заявка на показ»'],
                ],
              })}
            >
              <b>{row.name}</b>
              <span>{row.size}</span>
              <small>{row.day}</small>
            </p>
          )}
        </For>
        <Fold open={phase() === 2}>
          <p
            class="rs-row rs-row-new"
            ref={hint(() => ({
              icon: 'form',
              title: 'Павел',
              note: 'Ответ получен только что',
              rows: [
                ['Команда', size().title],
                ['Источник', 'форма «Заявка на показ»'],
              ],
            }))}
          >
            <b>Павел</b>
            <span>{size().title}</span>
            <small>сейчас</small>
          </p>
        </Fold>
      </div>
    </div>
  );
}
