import { createMemo, createSignal, For, Show } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { Page, PageEnd, PageHero } from '../components/PageParts';
import { AppLogo } from '../components/pricing/AppLogo';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { SignupButton } from '../components/SignupButton';
import { OPEN } from '../core/availability';
import { formatUsd } from '../core/format-usd';
import { PLAN_PRICES } from '../core/plan-catalog';
import {
  annualSubscription,
  COMPARISON_GROUPS,
  COMPARISON_TOOLS,
  type ComparisonTool,
  DEFAULT_COMPARISON_TOOLS,
  type Subscription,
  type Subscriptions,
  seatCount,
  summarizeComparison,
} from '../core/pricing-comparison';
import {
  MAX_SEATS,
  PRICES_CHECKED,
  parseSeats,
} from '../core/savings-calculator';
import type { Tone } from '../core/tones';
import { loadSpring, onEngine, type SpringEngine } from '../motion/engines';
import { HeroThreads } from '../motion/HeroThreads';
import { Roll } from '../motion/Roll';
import '../components/pricing/costs.css';

/** The colours of the groups in the bars, in the order of the groups. */
const TONES: readonly Tone[] = ['mail', 'doc', 'task', 'call', 'mail'];
const HERO_APPS = ['superhuman', 'slack', 'notion', 'hubspot'];

function SubscriptionFields(props: {
  tool: ComparisonTool;
  team: number;
  subscription?: Subscription;
  update: (change: Subscription) => void;
}) {
  const seats = () => seatCount(props.team, props.subscription);
  const price = () =>
    (props.subscription?.monthlyCents ?? props.tool.plan.monthlyCents) / 100;
  return (
    <div class="rx-subscription">
      <label>
        Мест
        <input
          type="number"
          aria-label={`Мест в ${props.tool.name}`}
          inputmode="numeric"
          min="1"
          max={props.team}
          value={seats()}
          onInput={({ currentTarget }) => {
            const next = parseSeats(currentTarget.value);
            if (next !== null)
              props.update({ seats: Math.min(next, props.team) });
          }}
          onBlur={({ currentTarget }) => {
            currentTarget.value = String(seats());
          }}
        />
      </label>
      <label>
        $ за место в мес.
        <input
          type="number"
          aria-label={`Цена места в ${props.tool.name}, долларов в месяц`}
          inputmode="decimal"
          min="0"
          step="0.01"
          value={price()}
          onInput={({ currentTarget }) => {
            const cents = Math.round(currentTarget.valueAsNumber * 100);
            if (
              cents >= 0 &&
              Number.isSafeInteger(
                cents * MAX_SEATS * 12 * COMPARISON_TOOLS.length
              )
            ) {
              props.update({ monthlyCents: cents });
            }
          }}
          onBlur={({ currentTarget }) => {
            currentTarget.value = String(price());
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          aria-label={`Оставить ${props.tool.name} с Rox`}
          checked={props.subscription?.keep ?? false}
          onChange={({ currentTarget }) =>
            props.update({ keep: currentTarget.checked })
          }
        />
        Оставить с Rox
      </label>
      <small>
        {formatUsd(
          annualSubscription(props.tool, props.team, props.subscription)
        )}{' '}
        в год
      </small>
    </div>
  );
}

/** What a team pays for its programs in a year, next to the Pro plan. */
export function Costs() {
  const [chosen, setChosen] = createSignal<readonly string[]>(
    DEFAULT_COMPARISON_TOOLS
  );
  const [seats, setSeats] = createSignal(5);
  const [subscriptions, setSubscriptions] = createSignal<Subscriptions>({});
  const summary = createMemo(() =>
    summarizeComparison(chosen(), seats(), subscriptions())
  );
  const freeSavings = () => summary().toolsCents - summary().retainedCents;
  const retainedShare = () =>
    `${(summary().retainedCents / Math.max(1, summary().toolsCents)) * 100}%`;
  const update = (id: string, change: Subscription) =>
    setSubscriptions((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  const [engine, setEngine] = createSignal<SpringEngine>();
  onEngine(loadSpring, (loaded) => {
    setEngine(loaded);
    return undefined;
  });
  const toggle = (id: string, isOn: boolean, tile: HTMLElement | null) => {
    setChosen((all) => (isOn ? [...all, id] : all.filter((one) => one !== id)));
    if (tile)
      engine()?.animate(
        tile,
        { scale: [0.94, 1] },
        { type: 'spring', stiffness: 420, damping: 13 }
      );
  };
  const step = (by: number) =>
    setSeats((now) => parseSeats(String(now + by)) ?? now);
  return (
    <div class="rx-costs">
      <div>
        <For each={COMPARISON_GROUPS}>
          {(group, index) => (
            <fieldset data-tone={TONES[index()]}>
              <legend>{group.name}</legend>
              <div>
                <For each={group.tools}>
                  {(tool) => (
                    <div class="rx-cost-option">
                      <label class="rx-cost">
                        <input
                          type="checkbox"
                          class="rx-sr-only"
                          checked={chosen().includes(tool.id)}
                          onChange={(event) =>
                            toggle(
                              tool.id,
                              event.currentTarget.checked,
                              event.currentTarget.parentElement
                            )
                          }
                        />
                        <AppLogo id={tool.id} name={tool.name} />
                        <span>
                          {tool.name}
                          <small>
                            {tool.plan.name},{' '}
                            {formatUsd(
                              subscriptions()[tool.id]?.monthlyCents ??
                                tool.plan.monthlyCents
                            )}
                          </small>
                        </span>
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                          <path d="M3.6 8.5l2.9 2.9 5.9-6.1" pathLength="1" />
                        </svg>
                      </label>
                      <Show when={chosen().includes(tool.id)}>
                        <SubscriptionFields
                          tool={tool}
                          team={seats()}
                          subscription={subscriptions()[tool.id]}
                          update={(change) => update(tool.id, change)}
                        />
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </fieldset>
          )}
        </For>
        <small>
          Исходные цены за человека в месяц взяты с сайтов программ в{' '}
          {PRICES_CHECKED}. Где есть оплата за год, взята она.
        </small>
      </div>
      <aside aria-label="Итог за год">
        <div class="rx-seats">
          <label for="seats">Людей в команде</label>
          <button
            type="button"
            aria-label="Меньше людей"
            disabled={seats() <= 1}
            onClick={() => step(-1)}
          >
            −
          </button>
          <input
            id="seats"
            type="number"
            inputmode="numeric"
            min="1"
            max={MAX_SEATS}
            value={seats()}
            onInput={(event) => {
              const next = parseSeats(event.currentTarget.value);
              if (next !== null) setSeats(next);
            }}
            onBlur={(event) => {
              event.currentTarget.value = String(seats());
            }}
          />
          <button
            type="button"
            aria-label="Больше людей"
            disabled={seats() >= MAX_SEATS}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
        <p>
          Сейчас, в год <Roll value={summary().toolsCents} format={formatUsd} />
        </p>
        <div class="rx-cost-bars" aria-hidden="true">
          <span>
            <i class="rox" style={{ width: retainedShare() }} />
            <i
              data-tone="mail"
              style={{ flex: summary().toolsCents ? '1' : '0' }}
            />
          </span>
        </div>
        <p>
          С Free, в год{' '}
          <Roll value={summary().retainedCents} format={formatUsd} />
        </p>
        <small>
          Free доступен сейчас. В сумме остаются подписки с отметкой «Оставить с
          Rox».
        </small>
        <p class="rx-costs-result">
          Экономия с Free
          <strong>
            <Roll value={freeSavings()} format={formatUsd} />
          </strong>
        </p>
        <small>
          Если возможностей и лимитов Free достаточно.{' '}
          <a href="/pricing">Условия тарифа</a>
        </small>
        <div class="rx-pro-costs">
          <strong>
            {OPEN.billing ? 'Rox Pro' : 'Rox Pro · предварительно'}
          </strong>
          <p>
            С Pro, в год{' '}
            <Roll
              value={summary().macroCents + summary().retainedCents}
              format={formatUsd}
            />
          </p>
          <p>
            {summary().differenceCents >= 0 ? 'Экономия с Pro' : 'Дороже на'}
            <Roll
              value={Math.abs(summary().differenceCents)}
              format={formatUsd}
            />
          </p>
          <small>
            {PLAN_PRICES.pro.monthly} за человека в месяц плюс оставшиеся
            подписки.
          </small>
        </div>
        <span class="rx-sr-only" aria-live="polite" aria-atomic="true">
          Экономия с Free за год {formatUsd(freeSavings())}. С Pro{' '}
          {summary().differenceCents >= 0 ? 'дешевле' : 'дороже'} на{' '}
          {formatUsd(Math.abs(summary().differenceCents))}.
        </span>
        <SignupButton event="replace_apps" />
      </aside>
    </div>
  );
}

export default function ReplaceAppsPage() {
  setPageSeo({
    title: 'Что заменяет Rox: одно приложение вместо многих',
    description:
      'Почта, чат, документы, задачи, CRM, звонки и файлы в одном приложении. Отметьте программы, за которые платит команда, и сравните расходы за год.',
    path: '/replace-apps',
    lang: 'ru',
  });
  return (
    <Page>
      <PageHero
        icon={<RoxAppIcon size={64} />}
        heading="Одно приложение вместо многих"
        lead="Выберите сервисы, укажите цену и число мест. Отметьте подписки, которые останутся с Rox. Сравните расходы за год."
        behind={
          <HeroThreads
            ends={COMPARISON_TOOLS.filter((tool) =>
              HERO_APPS.includes(tool.id)
            ).map((tool, index) => ({
              art: () => <AppLogo id={tool.id} name={tool.name} />,
              tone: TONES[index],
            }))}
          />
        }
      />
      <section class="rx-section" aria-label="Сравнение расходов">
        <Costs />
      </section>
      <PageEnd />
    </Page>
  );
}
