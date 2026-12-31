import { createEffect, createSignal, For, on, untrack } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { ClosingCall } from '../components/ClosingCall';
import { Page, PageHero } from '../components/PageParts';
import { AppLogo } from '../components/pricing/AppLogo';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { SignupButton } from '../components/SignupButton';
import { OPEN } from '../core/availability';
import { formatUsd } from '../core/format-usd';
import { PLAN_PRICES } from '../core/plan-catalog';
import {
  COMPARISON_GROUPS,
  COMPARISON_TOOLS,
  DEFAULT_COMPARISON_TOOLS,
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

/** Two bars on one scale: every chosen program a piece of the first, Rox the
    second. The amounts are in the text next to them. */
function CostBars(props: { chosen: readonly string[] }) {
  let bars!: HTMLDivElement;
  const [engine, setEngine] = createSignal<SpringEngine>();
  onEngine(loadSpring, (loaded) => {
    setEngine(loaded);
    return undefined;
  });
  const cost = () => summarizeComparison(props.chosen, 1).monthlySeatCents;
  const share = (cents: number) =>
    `${(cents / Math.max(cost(), PLAN_PRICES.pro.monthlyCents)) * 100}%`;
  const pieces = COMPARISON_GROUPS.flatMap((group, index) =>
    group.tools.map((tool) => ({ tool, tone: TONES[index] }))
  );
  const width = (id: string, cents: number) =>
    share(props.chosen.includes(id) ? cents : 0);
  createEffect(
    on(
      () => props.chosen,
      () => {
        const parts = [...bars.querySelectorAll<HTMLElement>('i')];
        const to = [
          ...pieces.map(({ tool }) => width(tool.id, tool.plan.monthlyCents)),
          share(PLAN_PRICES.pro.monthlyCents),
        ];
        const loaded = engine();
        parts.forEach((part, index) => {
          if (loaded)
            loaded.animate(
              part,
              { width: to[index] },
              { type: 'spring', stiffness: 210, damping: 22 }
            );
          else part.style.width = to[index];
        });
      },
      { defer: true }
    )
  );
  // Written once: afterwards the springs own the widths.
  const first = untrack(() =>
    pieces.map(({ tool }) => width(tool.id, tool.plan.monthlyCents))
  );
  return (
    <div ref={bars} class="rx-cost-bars" aria-hidden="true">
      <span>
        <For each={pieces}>
          {({ tone }, index) => (
            <i data-tone={tone} style={{ width: first[index()] }} />
          )}
        </For>
      </span>
      <span>
        <i
          class="rox"
          style={{ width: untrack(() => share(PLAN_PRICES.pro.monthlyCents)) }}
        />
      </span>
    </div>
  );
}

/** What a team pays for its programs in a year, next to the Pro plan. */
function Costs() {
  const [chosen, setChosen] = createSignal<readonly string[]>(
    DEFAULT_COMPARISON_TOOLS
  );
  const [seats, setSeats] = createSignal(5);
  const summary = () => summarizeComparison(chosen(), seats());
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
                          {tool.plan.name}, {formatUsd(tool.plan.monthlyCents)}
                        </small>
                      </span>
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M3.6 8.5l2.9 2.9 5.9-6.1" pathLength="1" />
                      </svg>
                    </label>
                  )}
                </For>
              </div>
            </fieldset>
          )}
        </For>
        <small>
          Цены за человека в месяц с сайтов этих программ, проверены в{' '}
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
        <CostBars chosen={chosen()} />
        <p>
          Сейчас, в год <Roll value={summary().toolsCents} format={formatUsd} />
        </p>
        <p>
          Rox Pro, в год{' '}
          <Roll value={summary().macroCents} format={formatUsd} />
        </p>
        <p class="rx-costs-result">
          {summary().differenceCents >= 0 ? 'Экономия' : 'Rox дороже на'}
          <strong>
            <Roll
              value={Math.abs(summary().differenceCents)}
              format={formatUsd}
            />
          </strong>
        </p>
        {/* Said once, without the numbers in between. */}
        <span class="rx-sr-only" aria-live="polite">
          {summary().differenceCents >= 0 ? 'Экономия' : 'Rox дороже на'}{' '}
          {formatUsd(Math.abs(summary().differenceCents))}
        </span>
        <small>
          Pro стоит {PLAN_PRICES.pro.monthly} за человека в месяц.
          {OPEN.billing
            ? ''
            : ' Оплата скоро откроется, пока работает бесплатный тариф.'}
        </small>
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
        lead="Отметьте программы, за которые платит команда, и посмотрите, сколько выйдет с Rox."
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
      <ClosingCall plans />
    </Page>
  );
}
