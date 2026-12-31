import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Avatar, Fold, Pills, Tick } from './parts';

const STAGES = [
  {
    id: 'branch',
    title: 'Ветка',
    about: 'Запроса ещё нет, статус ставит человек',
    status: 'В работе',
    tone: 'yellow',
  },
  {
    id: 'open',
    title: 'Запрос',
    about: 'Изменения ждут проверки',
    status: 'На проверке',
    tone: 'violet',
  },
  {
    id: 'merged',
    title: 'Слияние',
    about: 'Изменения приняты, задача закрыта',
    status: 'Завершена',
    tone: 'green',
  },
] as const;
const CHECKS = ['Сборка', 'Тесты', 'Типы'] as const;
const DIFF: readonly { kind: 'add' | 'del' | 'same'; code: string }[] = [
  { kind: 'same', code: 'export function total(items) {' },
  { kind: 'del', code: '  return items.length * price;' },
  { kind: 'add', code: '  return items.reduce(' },
  { kind: 'add', code: '    (sum, item) => sum + item.price, 0);' },
  { kind: 'same', code: '}' },
];
const LINE = {
  same: 'Без изменений',
  add: 'Добавлена строка',
  del: 'Удалена строка',
};
const PHASES = 3;

/** A pull request moves on, and the status of its task follows. */
export function ReviewScene() {
  const scene = createScene({
    steps: STAGES.length * PHASES,
    rest: PHASES * 2 - 1,
    interval: 1200,
  });
  const index = () => Math.floor(scene.step() / PHASES);
  const stage = () => STAGES[index()] ?? STAGES[1];
  const checked = (place: number) =>
    index() > 1 || (index() === 1 && scene.step() % PHASES >= place);
  return (
    <div class="rs-panel rs-review" ref={scene.ref}>
      <div class="rs-head">
        <SiteIcon name="review" size={14} />
        <b
          class="rs-text"
          ref={hint(() => ({
            icon: 'review',
            title: 'Считать сумму по ценам',
            note: `Этап: ${stage().title.toLowerCase()}`,
            rows: [
              ['Автор', 'Олег'],
              ['Строк', '+2 и −1'],
              ['Обновлён', 'сегодня в 10:43'],
            ],
          }))}
        >
          Считать сумму по ценам
        </b>
        <Pills
          label="Этап запроса на слияние"
          options={STAGES}
          value={stage().id}
          onPick={(id) =>
            scene.go(
              STAGES.findIndex((item) => item.id === id) * PHASES + PHASES - 1
            )
          }
        />
      </div>
      <pre class="rs-diff">
        <For each={DIFF}>
          {(line, row) => (
            <code
              data-kind={line.kind}
              ref={hint({
                title: LINE[line.kind],
                note: `Строка ${row() + 1}, Олег, сегодня в 10:31`,
              })}
            >
              {line.code}
            </code>
          )}
        </For>
      </pre>
      <div class="rs-review-side">
        <div
          class="rs-review-task"
          ref={hint(() => ({
            icon: 'task',
            title: 'Неверный итог в счёте',
            note: `Статус: ${stage().status.toLowerCase()}`,
            rows: [
              ['Исполнитель', 'Олег'],
              [
                'Статус',
                index() ? 'сменился вслед за запросом' : 'ставит человек',
              ],
            ],
          }))}
        >
          <small>Задача</small>
          <p>
            <SiteIcon name="task" size={14} />
            <b>Неверный итог в счёте</b>
          </p>
          <span class="rs-tag" data-tone={stage().tone}>
            {stage().status}
          </span>
          <Avatar person="oleg" doing="ведёт эту задачу" />
        </div>
        <ul>
          <For each={CHECKS}>
            {(check, place) => (
              <li
                class="rs-text"
                data-on={checked(place())}
                ref={hint(() => ({
                  title: check,
                  note: checked(place())
                    ? `Пройдено за ${[48, 72, 21][place()]} с`
                    : 'Ждёт запуска',
                }))}
              >
                <Tick on={checked(place())} />
                {check}
              </li>
            )}
          </For>
        </ul>
        <Fold open={index() > 0}>
          <p
            class="rs-review-talk rs-text"
            ref={hint({
              who: 'oleg',
              title: 'Олег',
              note: 'Комментарий к запросу, сегодня в 10:43',
            })}
          >
            <Avatar person="oleg" doing="ответил на GitHub" />
            Добавил проверку для пустого счёта
          </p>
        </Fold>
      </div>
    </div>
  );
}
