import { createEffect, createSignal, For, on } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { Avatar, type Person } from './parts';

const STAGES = ['Новые', 'Переговоры', 'Договор'] as const;
const DEALS: readonly {
  id: string;
  sum: number;
  who: Person;
  tone: string;
  last: string;
  icon: 'mail' | 'call' | 'chat';
}[] = [
  {
    id: 'Север',
    sum: 240,
    who: 'mark',
    tone: 'blue',
    last: 'письмо сегодня',
    icon: 'mail',
  },
  {
    id: 'Маяк',
    sum: 120,
    who: 'lena',
    tone: 'orange',
    last: 'звонок вчера',
    icon: 'call',
  },
  {
    id: 'Линия',
    sum: 380,
    who: 'anna',
    tone: 'violet',
    last: 'звонок сегодня',
    icon: 'call',
  },
  {
    id: 'Берег',
    sum: 90,
    who: 'oleg',
    tone: 'green',
    last: 'сообщение',
    icon: 'chat',
  },
];
const FIRST: Readonly<Record<string, number>> = {
  Север: 0,
  Маяк: 0,
  Линия: 1,
  Берег: 2,
};
const CARD = 74;

/** Deals move along the pipeline; a press moves one by hand. */
export function CrmScene() {
  const scene = createScene({ steps: 4, rest: 0, interval: 2300 });
  const [stages, setStages] = createSignal<Record<string, number>>({
    ...FIRST,
  });
  createEffect(
    on(
      scene.step,
      (step) =>
        setStages({
          ...FIRST,
          Север: step >= 1 ? 1 : 0,
          Линия: step >= 2 ? 2 : 1,
          Маяк: step >= 3 ? 1 : 0,
        }),
      { defer: true }
    )
  );
  const inStage = (stage: number) =>
    DEALS.filter((deal) => stages()[deal.id] === stage);
  return (
    <div class="rs-panel rs-crm" ref={scene.ref}>
      <div class="rs-crm-heads">
        <For each={STAGES}>
          {(title, stage) => (
            <p>
              {title}
              <small>
                {inStage(stage()).reduce((sum, deal) => sum + deal.sum, 0)} тыс.
              </small>
            </p>
          )}
        </For>
      </div>
      <div class="rs-crm-board">
        <For each={DEALS}>
          {(deal) => {
            const stage = () => stages()[deal.id] ?? 0;
            return (
              <button
                type="button"
                data-tone={deal.tone}
                style={{
                  left: `calc(${(stage() * 100) / 3}% + 4px)`,
                  top: `${inStage(stage()).indexOf(deal) * CARD}px`,
                }}
                aria-label={`${deal.id}, этап «${STAGES[stage()]}». Передвинуть дальше`}
                onClick={() => {
                  scene.take();
                  setStages((all) => ({
                    ...all,
                    [deal.id]: ((all[deal.id] ?? 0) + 1) % STAGES.length,
                  }));
                }}
              >
                <span>
                  <b>{deal.id}</b>
                  <Avatar person={deal.who} />
                </span>
                <small>
                  <SiteIcon name={deal.icon} size={12} />
                  {deal.last}
                </small>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}
