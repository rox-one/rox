import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanComparison } from '../../../setup/components/PlanComparison';
import { selectDemo } from '../../core/demoJourney';
import {
  type CatalogPlan,
  PLAN_CATALOG,
  type PlanCatalog,
  type PlanId,
  planPriceLabel,
  planValueLabel,
} from '../../core/plan-catalog';
import { PlanCards, PlanMatrix } from './PlanCatalogViews';

const open = vi.hoisted(() => ({
  billing: true,
  installers: [],
  phoneApps: [],
}));
vi.mock('../../core/availability', () => ({ OPEN: open }));

afterEach(() => {
  cleanup();
  selectDemo(undefined);
  open.billing = true;
});

const plan = (
  id: PlanId,
  overrides: Partial<CatalogPlan<PlanId>>
): CatalogPlan<PlanId> => ({
  id,
  name: `Fixture ${id}`,
  price: { status: 'confirmed', monthlyCents: 1250 },
  availability: 'available',
  note: 'Fixture note',
  service: 'С помощью специалиста',
  cta: `Get ${id}`,
  event: `fixture_${id}`,
  features: ['Fixture feature'],
  ...overrides,
});

/** Synthetic: one plan per state the real catalog may take. */
const FIXTURE: PlanCatalog<PlanId> = {
  plans: [
    plan('free', { price: { status: 'free' }, service: null }),
    plan('pro', { price: { status: 'unconfirmed' }, note: '30 days free' }),
    plan('business', { availability: 'unavailable' }),
    plan('max', {}),
  ],
  groups: [
    {
      name: 'Fixture group',
      rows: [
        ...['emailAccounts', 'models', 'routines', 'storage'],
        'calls',
      ].map((id) => ({
        id,
        label: `Fixture ${id}`,
        values: { free: `${id} free`, business: false, max: true },
      })),
    },
  ],
};

const card = (id: PlanId) =>
  within(document.querySelector<HTMLElement>(`.rx-plan[data-plan="${id}"]`)!);

describe('plan views', () => {
  it('show the same plans, in the same order, in cards and matrix', () => {
    render(() => (
      <>
        <PlanCards catalog={PLAN_CATALOG} />
        <PlanMatrix catalog={PLAN_CATALOG} />
      </>
    ));
    const ids = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].map(
        (element) => element.dataset.plan
      );
    expect(ids('.rx-plan')).toEqual(['free', 'pro', 'business', 'max']);
    expect(ids('.rx-matrix thead th[data-plan]')).toEqual(ids('.rx-plan'));
  });

  it('show the published prices with a signup action', () => {
    render(() => <PlanCards catalog={PLAN_CATALOG} />);
    const amounts = [...document.querySelectorAll('.rx-plan-price strong')].map(
      (element) => element.textContent
    );
    expect(amounts).toEqual(['$0', '$40', '$80', '$200']);
    for (const { id, cta } of PLAN_CATALOG.plans)
      expect(card(id).getByRole('link', { name: cta })).toBeTruthy();
  });

  it('offer only the free plan until the app takes payments', () => {
    open.billing = false;
    render(() => <PlanCards catalog={PLAN_CATALOG} />);
    selectDemo('contract');
    expect(card('free').getByRole('link').getAttribute('href')).toBe(
      '/app/signup?roxDemo=contract'
    );
    const preview =
      document.querySelector<HTMLDetailsElement>('.rx-preview-plans')!;
    expect(preview.open).toBe(false);
    expect(preview.querySelector('[data-plan="free"]')).toBeNull();
    expect(preview.querySelector('.rx-switch')).toBeTruthy();
    expect(preview.querySelector('.rx-button')).toBeNull();
    fireEvent.click(preview.querySelector('summary')!);
    expect(preview.open).toBe(true);
    expect(screen.getByText(/Обычные сообщения между людьми/)).toBeTruthy();
    for (const id of ['pro', 'business', 'max'] as const) {
      expect(card(id).queryByRole('link')).toBeNull();
      expect(card(id).getByText('Скоро')).toBeTruthy();
    }
    expect(card('pro').queryByText(/дней бесплатно/)).toBeNull();
  });

  it('never show an unconfirmed price as an amount or as free', () => {
    render(() => <PlanCards catalog={FIXTURE} />);
    expect(card('pro').getByText('Цена уточняется')).toBeTruthy();
    expect(card('pro').queryByText(/\$|free/i)).toBeNull();
    expect(card('pro').queryByRole('link')).toBeNull();
  });

  it('give an unavailable plan no action', () => {
    render(() => (
      <>
        <PlanCards catalog={FIXTURE} />
        <PlanMatrix catalog={FIXTURE} />
      </>
    ));
    expect(card('business').queryAllByRole('link')).toEqual([]);
    expect(card('business').getByText('Недоступен')).toBeTruthy();
    expect(
      document.querySelector('thead th[data-plan="business"]')?.textContent
    ).toContain('Недоступен');
    expect(card('max').getByRole('link', { name: 'Get max' })).toBeTruthy();
  });

  it('show a missing value as not confirmed', () => {
    render(() => <PlanMatrix catalog={FIXTURE} />);
    const cells = document.querySelectorAll('tr[data-row="storage"] td');
    expect(cells[0]?.textContent).toBe('storage free');
    expect(cells[1]?.textContent).toBe('Уточняется');
    expect(cells[2]?.querySelector('[aria-label="Не входит"]')).toBeTruthy();
    expect(cells[3]?.querySelector('[aria-label="Входит"]')).toBeTruthy();
  });
});

describe('signup comparison', () => {
  const show = (catalog?: PlanCatalog<PlanId>) =>
    render(() => (
      <PlanComparison
        catalog={catalog}
        onContinueGuest={() => {}}
        onBackToPro={() => {}}
      />
    ));

  it('agrees with the pricing matrix and price', () => {
    show();
    const pro = PLAN_CATALOG.plans.find((item) => item.id === 'pro')!;
    screen.getByText(
      `30 days free, then ${planPriceLabel(pro).amount}/user/month`
    );
    const rows = PLAN_CATALOG.groups.flatMap((group) => group.rows);
    const shown = [...document.querySelectorAll('tbody tr')];
    expect(shown).toHaveLength(5);
    for (const element of shown) {
      const label = element.querySelector('th')?.textContent?.trim();
      const row = rows.find((item) => item.label === label);
      expect(row, label).toBeDefined();
      expect(
        [...element.querySelectorAll('td')].map((cell) => cell.textContent)
      ).toEqual([
        planValueLabel(row!.values.free),
        planValueLabel(row!.values.pro),
      ]);
    }
  });

  it('has no Pro action or amount while its price is unconfirmed', () => {
    show(FIXTURE);
    expect(screen.getByText('Цена уточняется')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Continue with Pro' })
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Continue as Guest' })
    ).toBeTruthy();
  });
});
