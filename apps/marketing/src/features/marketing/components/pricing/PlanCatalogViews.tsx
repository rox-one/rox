import Check from '@icon/system/regular/check.svg';
import Minus from '@icon/system/regular/minus.svg';
import Plus from '@icon/system/regular/plus.svg';
import { createSignal, For, Show } from 'solid-js';
import { ctaHref, handleCtaClick } from '../../../../app/utils/utilCta';
import { OPEN } from '../../core/availability';
import { formatUsd } from '../../core/format-usd';
import {
  annualSaving,
  type BillingPeriod,
  type CatalogPlan,
  canPurchase,
  FREE_AI,
  PLAN_UNAVAILABLE,
  type PlanCatalog,
  type PlanValue,
  PRICE_UNCONFIRMED,
  planPriceAt,
  planValueLabel,
} from '../../core/plan-catalog';
import type { Tone } from '../../core/tones';
import { slideMark } from '../../motion/behaviours';
import { loadAnime, loadSpring, onEngine } from '../../motion/engines';
import { Roll } from '../../motion/Roll';
import './plans.css';

const TONES: Record<string, Tone> = {
  pro: 'mail',
  business: 'task',
  max: 'doc',
};

/** Ten bars, as many of them full as the plan has AI next to Pro. */
function AiShare(props: { share: number | undefined }) {
  return (
    <span class="rx-plan-ai" aria-hidden="true">
      <For each={Array.from({ length: 10 }, (_, index) => index)}>
        {(index) => (
          <i
            classList={{
              full: index < (props.share ?? 0),
            }}
          />
        )}
      </For>
    </span>
  );
}

function PlanCard(props: { plan: CatalogPlan; period: BillingPeriod }) {
  let card!: HTMLElement;
  // The bars fill and the marks are drawn when the card comes into view.
  onEngine(loadAnime, ({ createTimeline, stagger, svg }) => {
    let time: ReturnType<typeof createTimeline> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        time = createTimeline({ defaults: { ease: 'outQuint' } }).add(
          svg.createDrawable(card.querySelectorAll('li path')),
          { draw: ['0 0', '0 1'], duration: 420, delay: stagger(80) },
          160
        );
        const bars = card.querySelectorAll('.rx-plan-ai .full');
        if (bars.length)
          time.add(
            bars,
            {
              scaleY: [0.15, 1],
              duration: 700,
              ease: 'outBack(2)',
              delay: stagger(55),
            },
            0
          );
      },
      { threshold: 0.3 }
    );
    observer.observe(card);
    return () => {
      observer.disconnect();
      time?.revert();
    };
  });
  const price = () => planPriceAt(props.plan, props.period);
  /** A paid plan cannot be chosen until the app takes payments. */
  const buyable = () =>
    canPurchase(props.plan) &&
    (OPEN.billing || props.plan.price.status === 'free');
  const available = () => props.plan.availability === 'available';
  // A note may name an offer, such as free days, so it needs a known price.
  const note = () => {
    if (!available()) return PLAN_UNAVAILABLE;
    if (buyable()) return props.plan.note;
    return undefined;
  };
  return (
    <article
      ref={card}
      class="rx-plan rx-card"
      data-plan={props.plan.id}
      data-tone={TONES[props.plan.id]}
      aria-labelledby={`plan-${props.plan.id}`}
    >
      <div>
        <h2 id={`plan-${props.plan.id}`}>{props.plan.name}</h2>
        <Show when={note()}>{(text) => <p>{text()}</p>}</Show>
      </div>
      <p class="rx-plan-price" data-price-status={props.plan.price.status}>
        <strong>
          <Show when={price().cents !== null} fallback={PRICE_UNCONFIRMED}>
            <Roll value={price().cents ?? 0} format={formatUsd} />
          </Show>
        </strong>
        <Show when={price().terms}>
          <small>{price().terms}</small>
        </Show>
      </p>
      <Show when={canPurchase(props.plan) && !buyable()}>
        <span class="rx-plan-soon">Скоро</span>
      </Show>
      <Show when={buyable()}>
        <a
          class="rx-button"
          classList={{ 'rx-button-line': props.plan.id !== 'pro' }}
          href={ctaHref()}
          onClick={(event) => handleCtaClick(event, props.plan.event)}
        >
          {props.plan.cta}
        </a>
      </Show>
      <Show when={props.plan.aiShare !== undefined}>
        <AiShare share={props.plan.aiShare} />
      </Show>
      <ul>
        <For each={props.plan.features}>
          {(feature) => (
            <li>
              <svg
                viewBox="0 0 16 16"
                width="15"
                height="15"
                aria-hidden="true"
              >
                <path d="M3 8.6l3.3 3.3L13.2 5" />
              </svg>
              {feature}
            </li>
          )}
        </For>
      </ul>
    </article>
  );
}

function Periods(props: {
  period: BillingPeriod;
  saving: number;
  onChoose: (period: BillingPeriod) => void;
}) {
  let row!: HTMLFieldSetElement;
  onEngine(loadSpring, (engine) => slideMark(row, engine));
  return (
    <fieldset ref={row} class="rx-switch">
      <legend class="rx-sr-only">Как платить</legend>
      <span class="rx-slide" aria-hidden="true" />
      <button
        type="button"
        aria-pressed={props.period === 'month'}
        onClick={() => props.onChoose('month')}
      >
        Помесячно
      </button>
      <button
        type="button"
        aria-pressed={props.period === 'year'}
        onClick={() => props.onChoose('year')}
      >
        За год <small>до −{props.saving}%</small>
      </button>
    </fieldset>
  );
}

export function PlanCards(props: { catalog: PlanCatalog }) {
  const [period, setPeriod] = createSignal<BillingPeriod>('year');
  const saving = () => annualSaving(props.catalog);
  const plans = () => (
    <>
      <Show when={saving()}>
        <Periods period={period()} saving={saving()} onChoose={setPeriod} />
      </Show>
      <div class="rx-plans">
        <For
          each={props.catalog.plans.filter(
            (plan) => OPEN.billing || plan.id !== 'free'
          )}
        >
          {(plan) => <PlanCard plan={plan} period={period()} />}
        </For>
      </div>
    </>
  );
  return (
    <Show when={!OPEN.billing} fallback={plans()}>
      <div class="rx-current-plan">
        <Show when={props.catalog.plans.find((plan) => plan.id === 'free')}>
          {(free) => <PlanCard plan={free()} period="month" />}
        </Show>
        <div class="rx-free-usage">
          <h3>Как расходуется лимит ИИ</h3>
          <p>{FREE_AI.usage}</p>
          <p>{FREE_AI.exhausted}</p>
          <p>{FREE_AI.api}</p>
        </div>
      </div>
      <details class="rx-matrix rx-preview-plans">
        <summary>
          <span>Предварительные условия Pro, Business и Max</span>
          <Plus width="16" height="16" aria-hidden="true" />
        </summary>
        {plans()}
      </details>
    </Show>
  );
}

function MatrixValue(props: { value: PlanValue | undefined }) {
  return (
    <Show
      when={typeof props.value === 'boolean'}
      fallback={planValueLabel(props.value)}
    >
      <Show
        when={props.value}
        fallback={
          <Minus
            width="14"
            height="14"
            role="img"
            aria-label={planValueLabel(false)}
          />
        }
      >
        <Check
          width="16"
          height="16"
          role="img"
          aria-label={planValueLabel(true)}
        />
      </Show>
    </Show>
  );
}

export function PlanMatrix(props: { catalog: PlanCatalog }) {
  return (
    <details class="rx-matrix">
      <summary>
        <span>
          {OPEN.billing
            ? 'Сравнить тарифы подробно'
            : 'Сравнить Free с будущими тарифами'}
        </span>
        <Plus width="16" height="16" aria-hidden="true" />
      </summary>
      {/* Scrolls sideways on phones; focusable so the keyboard can scroll it. */}
      <section
        class="rx-matrix-scroll"
        aria-label="Таблица тарифов"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span class="rx-sr-only">Что входит</span>
              </th>
              <For each={props.catalog.plans}>
                {(plan) => (
                  <th scope="col" data-plan={plan.id}>
                    {plan.name}
                    <Show when={plan.availability === 'unavailable'}>
                      <small>{PLAN_UNAVAILABLE}</small>
                    </Show>
                  </th>
                )}
              </For>
            </tr>
          </thead>
          <For each={props.catalog.groups}>
            {(group) => (
              <tbody>
                <tr class="rx-matrix-group">
                  <th colSpan={props.catalog.plans.length + 1} scope="colgroup">
                    {group.name}
                  </th>
                </tr>
                <For each={group.rows}>
                  {(row) => (
                    <tr data-row={row.id}>
                      <th scope="row">{row.label}</th>
                      <For each={props.catalog.plans}>
                        {(plan) => (
                          <td>
                            <MatrixValue value={row.values[plan.id]} />
                          </td>
                        )}
                      </For>
                    </tr>
                  )}
                </For>
              </tbody>
            )}
          </For>
        </table>
      </section>
    </details>
  );
}
