import { expect, it } from 'vitest';
import {
  annualSaving,
  type CatalogPlan,
  PLAN_CATALOG,
  planPriceAt,
} from './plan-catalog';

const priced = (price: CatalogPlan['price']): CatalogPlan => ({
  ...PLAN_CATALOG.plans[0],
  price,
});
const both = priced({
  status: 'confirmed',
  monthlyCents: 9000,
  annualMonthlyCents: 8000,
});

it('shows the price of the chosen period', () => {
  expect(planPriceAt(both, 'month').cents).toBe(9000);
  expect(planPriceAt(both, 'year').cents).toBe(8000);
});

it('says so when a plan is only paid by the month', () => {
  const { cents, terms } = planPriceAt(
    priced({ status: 'confirmed', monthlyCents: 4000 }),
    'year'
  );
  expect(cents).toBe(4000);
  expect(terms).toContain('только помесячная оплата');
});

it('never shows a price that is not confirmed as free', () => {
  expect(
    planPriceAt(priced({ status: 'unconfirmed' }), 'year').cents
  ).toBeNull();
});

it('rounds the promised saving down', () => {
  expect(annualSaving({ ...PLAN_CATALOG, plans: [both] })).toBe(11);
  const fifth = priced({
    status: 'confirmed',
    monthlyCents: 4000,
    annualMonthlyCents: 3200,
  });
  expect(annualSaving({ ...PLAN_CATALOG, plans: [fifth] })).toBe(20);
  expect(
    annualSaving({ ...PLAN_CATALOG, plans: [priced({ status: 'free' })] })
  ).toBe(0);
});
