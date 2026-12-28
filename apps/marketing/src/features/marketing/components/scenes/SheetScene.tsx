import { createEffect, createSignal, For, on } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';

const MONTHS = [
  { title: 'Янв.', seats: 12 },
  { title: 'Фев.', seats: 18 },
  { title: 'Март', seats: 26 },
  { title: 'Апр.', seats: 31 },
] as const;
const PRICES = [20, 30, 45, 35] as const;
const TOP = 31 * 60;

/** A small budget: moving the price recalculates every row at once. */
export function SheetScene() {
  const scene = createScene({ steps: PRICES.length, rest: 1, interval: 2200 });
  const [price, setPrice] = createSignal<number>(PRICES[1]);
  createEffect(
    on(scene.step, (step) => setPrice(PRICES[step] ?? 30), { defer: true })
  );
  const total = () => MONTHS.reduce((sum, m) => sum + m.seats * price(), 0);
  return (
    <div class="rs-panel rs-sheet" ref={scene.ref}>
      <p class="rs-head">
        <SiteIcon name="table" size={14} />
        <code
          class="rs-text"
          ref={hint({
            icon: 'table',
            title: 'Сумма ячеек C2–C5',
            note: 'Пересчитывается сразу после каждой правки',
          })}
        >
          =SUM(C2:C5)
        </code>
      </p>
      <table class="rs-table">
        <thead>
          <tr>
            <th>Месяц</th>
            <th>Мест</th>
            <th>Итого</th>
          </tr>
        </thead>
        <tbody>
          <For each={MONTHS}>
            {(month, row) => (
              <tr>
                <td
                  ref={hint({
                    title: month.title,
                    note: `Ячейка A${row() + 2}`,
                  })}
                >
                  {month.title}
                </td>
                <td
                  ref={hint({
                    title: `Мест: ${month.seats}`,
                    note: `Ячейка B${row() + 2}, изменил Олег вчера`,
                  })}
                >
                  {month.seats}
                </td>
                <td
                  ref={hint(() => ({
                    title: `=B${row() + 2}*${price()}`,
                    note: `${month.seats} × ${price()} = ${month.seats * price()}`,
                  }))}
                >
                  <span
                    class="rs-bar"
                    style={{
                      transform: `scaleX(${(month.seats * price()) / TOP})`,
                    }}
                  />
                  <span>{month.seats * price()}</span>
                </td>
              </tr>
            )}
          </For>
          <tr class="rs-sheet-sum">
            <td colSpan={2}>Всего</td>
            <td
              ref={hint(() => ({
                title: '=SUM(C2:C5)',
                note: `Сумма четырёх месяцев: ${total()}`,
              }))}
            >
              {total()}
            </td>
          </tr>
        </tbody>
      </table>
      <div class="rs-chart">
        <For each={MONTHS}>
          {(month) => (
            <div
              ref={hint(() => ({
                title: `${month.title} ${month.seats * price()}`,
                note: 'Столбец диаграммы растёт вместе с ценой',
              }))}
            >
              <b>{month.seats * price()}</b>
              <i
                style={{
                  height: `calc((100% - 44px) * ${(month.seats * price()) / TOP})`,
                }}
              />
              <small>{month.title}</small>
            </div>
          )}
        </For>
      </div>
      <label class="rs-range">
        Цена места
        <input
          type="range"
          ref={hint(() => ({
            title: `Цена места: ${price()}`,
            note: 'Двигайте, и таблица пересчитается',
          }))}
          min="10"
          max="60"
          step="5"
          value={price()}
          onInput={(event) => {
            scene.take();
            setPrice(event.currentTarget.valueAsNumber);
          }}
        />
        <output>{price()}</output>
      </label>
    </div>
  );
}
