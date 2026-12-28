import { For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { AgentAvatar, Avatar, Fold, Pills, Tick } from './parts';

const STAGES = [
  { id: 'branch', title: 'Ветка', status: 'В работе', tone: 'yellow' },
  { id: 'open', title: 'Запрос', status: 'На проверке', tone: 'violet' },
  { id: 'merged', title: 'Слияние', status: 'Завершена', tone: 'green' },
] as const;
const CHECKS = ['Сборка', 'Тесты', 'Типы'] as const;
const DIFF: readonly { kind: 'add' | 'del' | 'same'; code: string }[] = [
  { kind: 'same', code: 'export function total(items) {' },
  { kind: 'del', code: '  return items.length * price;' },
  { kind: 'add', code: '  return items.reduce(' },
  { kind: 'add', code: '    (sum, item) => sum + item.price, 0);' },
  { kind: 'same', code: '}' },
];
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
        <b>Считать сумму по ценам</b>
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
          {(line) => <code data-kind={line.kind}>{line.code}</code>}
        </For>
      </pre>
      <div class="rs-review-side">
        <div class="rs-review-task">
          <small>Задача</small>
          <p>
            <SiteIcon name="task" size={14} />
            <b>Неверный итог в счёте</b>
          </p>
          <span class="rs-tag" data-tone={stage().tone}>
            {stage().status}
          </span>
          <Avatar person="oleg" />
        </div>
        <ul>
          <For each={CHECKS}>
            {(check, place) => (
              <li data-on={checked(place())}>
                <Tick on={checked(place())} />
                {check}
              </li>
            )}
          </For>
        </ul>
        <Fold open={index() > 0}>
          <p class="rs-review-talk">
            <AgentAvatar />
            Добавил проверку для пустого счёта
          </p>
        </Fold>
      </div>
    </div>
  );
}
