/**
 * The one source for Rox's own plans: the pricing cards, the comparison
 * matrix, the signup comparison, the savings calculators and the prices quoted
 * in copy all read it. Competitor prices live in `savings-calculator.ts` and
 * `pricing-comparison.ts`.
 *
 * The website cannot import app modules, so check a change against the app's
 * own definitions: prices in `apps/web/src/features/paywall/plans.ts`, limits
 * in `apps/web/src/features/onboarding/core/plan-comparison.ts`, active
 * routines in `crates/ai/routines/scheduled_action/core/src/routine_limit.rs`.
 * The Free model is `FREE_MODEL` in
 * `crates/comms/ai_chat/core/src/models/model_access.rs`.
 */
import { OPEN } from './availability';
import { formatUsd } from './format-usd';

/** `business` is shown as Team. The app also has `max`, which the site does not
    sell: packs cover that much use of the models at about the same price. */
export type PlanId = 'free' | 'pro' | 'business';

export type PlanPrice =
  | { status: 'free' }
  | {
      status: 'confirmed';
      /** Per seat, billed monthly. */
      monthlyCents: number;
      /** Per seat per month when billed annually, for plans sold annually. */
      annualMonthlyCents?: number;
    }
  /** Not decided or not verified yet. Never shown as an amount, or as free. */
  | { status: 'unconfirmed' };

export type CatalogPlan<Id extends string = string> = {
  id: Id;
  name: string;
  price: PlanPrice;
  availability: 'available' | 'unavailable';
  note: string;
  service: 'Своими силами' | 'С помощью специалиста' | null;
  cta: string;
  event: string;
  features: readonly string[];
  /** Dollars a month for the other makers' models, at their makers' prices.
      Free has none: it runs on Rox's own model. */
  aiDollars?: number;
};

/** `true` is included, `false` is not, a string is shown as written. */
export type PlanValue = boolean | string;

export type CatalogRow<Id extends string = string> = {
  id: string;
  label: string;
  /** A plan with no value is shown as not confirmed, never as included. */
  values: Readonly<Partial<Record<Id, PlanValue>>>;
};

export type PlanCatalog<Id extends string = string> = {
  plans: readonly CatalogPlan<Id>[];
  groups: readonly { name: string; rows: readonly CatalogRow<Id>[] }[];
};

export const PRICE_UNCONFIRMED = 'Цена уточняется';
export const PLAN_UNAVAILABLE = 'Недоступен';

/** The amount and terms every view shows for a plan. */
export function planPriceLabel(plan: CatalogPlan): {
  amount: string;
  terms: string;
} {
  const { price } = plan;
  switch (price.status) {
    case 'free':
      return { amount: formatUsd(0), terms: 'за человека в месяц' };
    case 'unconfirmed':
      return { amount: PRICE_UNCONFIRMED, terms: '' };
    case 'confirmed':
      return price.annualMonthlyCents === undefined
        ? {
            amount: formatUsd(price.monthlyCents),
            terms: 'за человека в месяц',
          }
        : {
            amount: formatUsd(price.annualMonthlyCents),
            terms: `за человека в месяц при оплате за год, ${formatUsd(price.monthlyCents)} помесячно`,
          };
  }
}

export type BillingPeriod = 'month' | 'year';

/** The amount and terms under a chosen way of paying. A plan that is not sold
    for a year says so instead of showing a made-up price. */
export function planPriceAt(
  plan: CatalogPlan,
  period: BillingPeriod
): { cents: number | null; terms: string } {
  const { price } = plan;
  if (price.status === 'unconfirmed') return { cents: null, terms: '' };
  if (price.status === 'free')
    return { cents: 0, terms: 'за человека в месяц' };
  const { monthlyCents, annualMonthlyCents } = price;
  if (period === 'month')
    return { cents: monthlyCents, terms: 'за человека в месяц' };
  return annualMonthlyCents === undefined
    ? {
        cents: monthlyCents,
        terms: 'за человека в месяц, только помесячная оплата',
      }
    : { cents: annualMonthlyCents, terms: planPriceLabel(plan).terms };
}

/** The most a year's payment saves on any plan, in whole percent. */
export const annualSaving = (catalog: PlanCatalog) =>
  Math.max(
    0,
    ...catalog.plans.map(({ price }) =>
      price.status === 'confirmed' && price.annualMonthlyCents !== undefined
        ? Math.floor(
            ((price.monthlyCents - price.annualMonthlyCents) * 100) /
              price.monthlyCents
          )
        : 0
    )
  );

/** Only an available plan with a known price has a signup or purchase action. */
export function canPurchase(plan: CatalogPlan): boolean {
  return (
    plan.availability === 'available' && plan.price.status !== 'unconfirmed'
  );
}

export function planValueLabel(value: PlanValue | undefined): string {
  if (value === undefined) return 'Уточняется';
  if (typeof value === 'string') return value;
  return value ? 'Входит' : 'Не входит';
}

export function catalogPlan<Id extends string>(
  catalog: PlanCatalog<Id>,
  id: Id
): CatalogPlan<Id> {
  const plan = catalog.plans.find((item) => item.id === id);
  if (!plan) throw new Error(`Unknown plan: ${id}`);
  return plan;
}

export function catalogRow<Id extends string>(
  catalog: PlanCatalog<Id>,
  id: string
): CatalogRow<Id> {
  const row = catalog.groups
    .flatMap((group) => group.rows)
    .find((item) => item.id === id);
  if (!row) throw new Error(`Unknown plan row: ${id}`);
  return row;
}

/** Planned, so it is named without a promise that it works. */
const SOON = 'Скоро';

/** The same on every plan, once it works in the hosted app. */
const CALL_NOTES: PlanValue = OPEN.callNotes || SOON;
const ROUTINE_RUNS: PlanValue = OPEN.routineRuns ? '10 000' : SOON;

/** Every account gets the same quota: `PERSONAL_QUOTA_BYTES` on the server. */
const PERSONAL_STORAGE = '1 ТБ';

/** Half of the yearly price goes to the models, so a seat used in full still
    pays for the rest. The app's servers must be set to the same amounts. */
const AI_DOLLARS = { pro: 10, business: 16 } as const;
const aiMonthly = (dollars: number) => `$${dollars} в месяц`;

/** Prepaid packs of the same models. Mirrors `CREDIT_PACKS_CENTS`. */
export const AI_PACKS = [10, 25, 50, 100] as const;

/** Limits used by both a plan's card and its matrix column. */
const LIMITS = {
  free: {
    models: 'Rox R1 Max',
    usage: false,
    emailAccounts: 'До 2',
    storage: PERSONAL_STORAGE,
    routines: '10',
  },
  pro: {
    models: 'Все',
    usage: aiMonthly(AI_DOLLARS.pro),
    emailAccounts: 'Без ограничений',
    storage: PERSONAL_STORAGE,
    routines: '1 000',
  },
  business: {
    models: 'Все',
    usage: aiMonthly(AI_DOLLARS.business),
    emailAccounts: 'Без ограничений',
    storage: PERSONAL_STORAGE,
    routines: '3 000',
  },
} as const;

type Limit = keyof (typeof LIMITS)[PlanId];

const limitRow = (id: Limit, label: string): CatalogRow<PlanId> => ({
  id,
  label,
  values: {
    free: LIMITS.free[id],
    pro: LIMITS.pro[id],
    business: LIMITS.business[id],
  },
});

const row = (
  id: string,
  label: string,
  free: PlanValue,
  pro: PlanValue,
  business: PlanValue
): CatalogRow<PlanId> => ({
  id,
  label,
  values: { free, pro, business },
});

export const PRO_TRIAL_DAYS = 30;

export const PLAN_CATALOG: PlanCatalog<PlanId> = {
  plans: [
    {
      id: 'free',
      name: 'Free',
      price: { status: 'free' },
      availability: 'available',
      note: 'Вам хватает модели Rox R1 Max и двух почтовых ящиков',
      service: null,
      cta: 'Начать бесплатно',
      event: 'pricing_free_connect_google',
      features: [
        'Почта, чаты, документы, задачи и таблицы',
        `Агенты на модели ${LIMITS.free.models} без лимита`,
        `${LIMITS.free.storage} на Диске навсегда`,
        'Звонки, гости входят по ссылке',
        `${LIMITS.free.routines} включённых автоматизаций`,
      ],
    },
    {
      id: 'pro',
      name: 'Pro',
      price: {
        status: 'confirmed',
        monthlyCents: 2500,
        annualMonthlyCents: 2000,
      },
      availability: 'available',
      note: 'Вы платите за себя и хотите Claude, GPT и Gemini для сложных задач',
      service: 'Своими силами',
      cta: `${PRO_TRIAL_DAYS} дней бесплатно`,
      event: 'pricing_paid_connect_google',
      aiDollars: AI_DOLLARS.pro,
      features: [
        'Всё, что есть в Free',
        `Claude, GPT и Gemini на ${LIMITS.pro.usage}`,
        'Почтовые ящики без ограничений',
        `${LIMITS.pro.routines} включённых автоматизаций`,
      ],
    },
    {
      id: 'business',
      name: 'Team',
      price: {
        status: 'confirmed',
        monthlyCents: 4000,
        annualMonthlyCents: 3200,
      },
      availability: 'available',
      note: 'Вас двое или больше, и за всех платит компания',
      service: 'С помощью специалиста',
      cta: 'Выбрать Team',
      event: 'pricing_business_connect_google',
      aiDollars: AI_DOLLARS.business,
      features: [
        'Всё, что есть в Pro, для каждого',
        `Claude, GPT и Gemini на ${LIMITS.business.usage} каждому`,
        'Один счёт на всю команду',
        'Общие пакеты моделей с месячным пределом',
        'Специалист поможет перенести работу в\u00a0Rox',
        'Приоритетная поддержка',
      ],
    },
  ],
  groups: [
    {
      name: 'ИИ и агенты',
      rows: [
        row('ownModel', 'Rox R1 Max без лимита', true, true, true),
        limitRow('models', 'Модели ИИ'),
        limitRow('usage', 'Claude, GPT и Gemini на человека'),
        row('packs', 'Пакеты моделей сверх тарифа', false, true, 'Общие'),
        row('agents', 'Агенты, которые видят вашу работу', true, true, true),
        limitRow('routines', 'Включённые автоматизации'),
        row(
          'routineRuns',
          'Автоматизации в месяц',
          ROUTINE_RUNS,
          ROUTINE_RUNS,
          ROUTINE_RUNS
        ),
      ],
    },
    {
      name: 'Рабочее пространство',
      rows: [
        limitRow('emailAccounts', 'Почтовые ящики'),
        limitRow('storage', 'Место на Диске'),
        row('calls', 'Звонки, гости по ссылке', true, true, true),
        row(
          'callNotes',
          'Расшифровка и итоги звонков',
          CALL_NOTES,
          CALL_NOTES,
          CALL_NOTES
        ),
      ],
    },
    {
      name: 'Команда',
      rows: [
        row('teamMemory', 'Общая память агентов', true, true, true),
        row('oneBill', 'Один счёт на всю команду', false, false, true),
        row('computers', 'Агенты со своим компьютером', false, false, SOON),
        row('subteams', 'Подкоманды', false, false, SOON),
      ],
    },
    {
      name: 'Подписки',
      rows: [row('media', 'Платные разборы Rox Media', false, SOON, SOON)],
    },
    {
      name: 'Безопасность и оплата',
      rows: [
        row('sso', 'Вход через SSO/SAML', false, false, SOON),
        row(
          'billing',
          'Оплата',
          'Бесплатно',
          'За месяц или за год',
          'За месяц или за год'
        ),
        row(
          'onboarding',
          'Подключение',
          'Своими силами',
          'Своими силами',
          'С помощью специалиста'
        ),
        row('support', 'Приоритетная поддержка', false, false, true),
      ],
    },
  ],
};

function publishedPrice(id: PlanId) {
  const { price } = catalogPlan(PLAN_CATALOG, id);
  if (price.status !== 'confirmed')
    throw new Error(
      `Plan ${id} has no confirmed price, but pages quote it: remove those quotes first`
    );
  return {
    monthly: formatUsd(price.monthlyCents),
    annual: formatUsd(price.annualMonthlyCents ?? price.monthlyCents),
    monthlyCents: price.monthlyCents,
  };
}

/**
 * Prices quoted in sentences and used by the calculators. Those need an amount,
 * so making one of these plans `unconfirmed` stops the build until its quotes
 * are removed.
 */
export const PLAN_PRICES = {
  pro: publishedPrice('pro'),
  business: publishedPrice('business'),
};
