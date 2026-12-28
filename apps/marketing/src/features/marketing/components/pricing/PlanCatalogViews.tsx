import Check from '@icon/system/regular/check.svg';
import Minus from '@icon/system/regular/minus.svg';
import Plus from '@icon/system/regular/plus.svg';
import { For, Show } from 'solid-js';
import { ctaHref, handleCtaClick } from '../../../../app/utils/utilCta';
import { OPEN } from '../../core/availability';
import {
  type CatalogPlan,
  canPurchase,
  PLAN_UNAVAILABLE,
  type PlanCatalog,
  type PlanValue,
  planPriceLabel,
  planValueLabel,
} from '../../core/plan-catalog';
import './plans.css';

function PlanCard(props: { plan: CatalogPlan }) {
  const price = () => planPriceLabel(props.plan);
  /** A paid plan cannot be chosen until the app takes payments. */
  const buyable = () =>
    canPurchase(props.plan) &&
    (OPEN.billing || props.plan.price.status === 'free');
  const available = () => props.plan.availability === 'available';
  // A note may name an offer, such as free days, so it needs a known price.
  const note = () => {
    if (!available()) return PLAN_UNAVAILABLE;
    if (buyable()) return props.plan.note;
    return canPurchase(props.plan) ? 'Оплата скоро откроется' : undefined;
  };
  return (
    <article
      class="rx-plan rx-tile"
      data-plan={props.plan.id}
      aria-labelledby={`plan-${props.plan.id}`}
    >
      <div>
        <h2 id={`plan-${props.plan.id}`}>{props.plan.name}</h2>
        <Show when={note()}>{(text) => <p>{text()}</p>}</Show>
      </div>
      <p class="rx-plan-price" data-price-status={props.plan.price.status}>
        <strong>{price().amount}</strong>
        <Show when={price().terms}>
          <small>{price().terms}</small>
        </Show>
      </p>
      <Show when={canPurchase(props.plan) && !buyable()}>
        <span class="rx-button rx-button-line rx-plan-soon">Скоро</span>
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
      <ul>
        <For each={props.plan.features}>
          {(feature) => (
            <li>
              <Check width="14" height="14" aria-hidden="true" />
              {feature}
            </li>
          )}
        </For>
      </ul>
    </article>
  );
}

export function PlanCards(props: { catalog: PlanCatalog }) {
  return (
    <div class="rx-plans">
      <For each={props.catalog.plans}>{(plan) => <PlanCard plan={plan} />}</For>
    </div>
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
        <span>Сравнить тарифы подробно</span>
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
