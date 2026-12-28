import { createSignal, For } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { Page, PageEnd, PageHero } from '../components/PageParts';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { SignupButton } from '../components/SignupButton';
import { OPEN } from '../core/availability';
import { formatUsd } from '../core/format-usd';
import { PLAN_PRICES } from '../core/plan-catalog';
import {
  COMPARISON_GROUPS,
  DEFAULT_COMPARISON_TOOLS,
  summarizeComparison,
} from '../core/pricing-comparison';
import {
  MAX_SEATS,
  PRICES_CHECKED,
  parseSeats,
} from '../core/savings-calculator';
import '../components/pricing/plans.css';

/** What a team pays for its programs in a year, next to the Pro plan. */
function Costs() {
  const [chosen, setChosen] = createSignal<readonly string[]>(
    DEFAULT_COMPARISON_TOOLS
  );
  const [seats, setSeats] = createSignal(5);
  const summary = () => summarizeComparison(chosen(), seats());
  return (
    <div class="rx-costs">
      <div>
        <For each={COMPARISON_GROUPS}>
          {(group) => (
            <fieldset>
              <legend>{group.name}</legend>
              <For each={group.tools}>
                {(tool) => (
                  <label class="rx-cost">
                    <input
                      type="checkbox"
                      checked={chosen().includes(tool.id)}
                      onChange={(event) => {
                        const { checked } = event.currentTarget;
                        setChosen((all) =>
                          checked
                            ? [...all, tool.id]
                            : all.filter((id) => id !== tool.id)
                        );
                      }}
                    />
                    <span>
                      {tool.name}
                      <small>{tool.plan.name}</small>
                    </span>
                    <span>{formatUsd(tool.plan.monthlyCents)}</span>
                  </label>
                )}
              </For>
            </fieldset>
          )}
        </For>
        <small>
          Цены за человека в месяц с сайтов этих программ, проверены в{' '}
          {PRICES_CHECKED}. Где есть оплата за год, взята она.
        </small>
      </div>
      <aside aria-label="Итог за год">
        <label>
          Людей в команде
          <input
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
        </label>
        <p>
          Сейчас, в год <span>{formatUsd(summary().toolsCents)}</span>
        </p>
        <p>
          Rox Pro, в год <span>{formatUsd(summary().macroCents)}</span>
        </p>
        <p class="rx-costs-result" aria-live="polite">
          {summary().differenceCents >= 0 ? 'Экономия' : 'Rox дороже на'}
          <strong>{formatUsd(Math.abs(summary().differenceCents))}</strong>
        </p>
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
      />
      <section class="rx-section" aria-label="Сравнение расходов">
        <Costs />
      </section>
      <PageEnd />
    </Page>
  );
}
